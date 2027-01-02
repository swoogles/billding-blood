// What every app's browser test shares: a server on the local database, and people signed in. Needs Playwright, at PLAYWRIGHT if it isn't installed here;
// BROWSER=webkit runs it as Safari would, CHROME=1 in the Chrome installed here, which has the graphics chip, and SHOTS=<folder> keeps screenshots.
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), path = require('path')
const net = require('net'), http = require('http'), crypto = require('crypto')
const { spawn, execFileSync } = require('child_process')

// all.cjs gives each test its own of both, so several run at once. A test run by itself makes its own too, and
// drops the database after: other agents test on the same Postgres, and the local database is for trying things by hand.
const copies = require('./copies.cjs')
const DB = process.env.DB ?? copies.copy(copies.named(path.basename(require.main?.filename ?? 'solo', '.cjs')))
const PORT = process.env.PORT ?? copies.port()
if (!process.env.DB) {
  process.on('exit', () => { server?.kill('SIGKILL'); copies.drop(DB) })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))
}
// How long anything may take, in ms. Nine waits in ten are over in 200 and the longest take 3000, so what isn't there by
// then isn't coming. SLOW=3 gives a slower computer three times as long.
const SLOW = Number(process.env.SLOW ?? 1), WAIT = 3000 * SLOW, LONG = 6000 * SLOW, STUCK = 10_000 * SLOW, SUITE = 40_000 * SLOW
const nap = ms => new Promise(r => setTimeout(r, ms))
const sql = q => execFileSync('psql', ['-Atqc', q, DB], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim()
let server, log = '', bad = 0
// For tests alone: the bytes 0 to 31.
const HELP_DATA_KEY = Buffer.from([...Array(32).keys()]).toString('base64')

// A mail server that keeps what it's sent, as { to, text }.
const mail = []
const post = net.createServer(s => {
  let got = '', to = '', data = false
  s.write('220 test\r\n')
  s.on('error', () => {})
  s.on('data', d => {
    got += d
    for (let end; (end = got.indexOf(data ? '\r\n.\r\n' : '\r\n')) >= 0;) {
      const line = got.slice(0, end)
      got = got.slice(end + (data ? 5 : 2))
      if (data) {
        const [head, ...body] = line.split('\r\n\r\n')
        mail.push({ to, head, text: Buffer.from(body.join('').replace(/\s/g, ''), 'base64').toString() })
        data = false
        s.write('250 kept\r\n')
      } else if (/^EHLO/.test(line)) s.write('250-test\r\n250 AUTH PLAIN\r\n')
      else if (/^AUTH/.test(line)) s.write(line === 'AUTH PLAIN ' + Buffer.from('\0post@example.com\0secret').toString('base64') ? '235 in\r\n' : '535 no\r\n')
      else if (/^MAIL FROM:<post@example.com>$/.test(line)) s.write('250 ok\r\n')
      else if (/^RCPT/.test(line)) { to = line.slice(9, -1); s.write('250 ok\r\n') }
      else if (line === 'DATA') { data = true; s.write('354 go on\r\n') }
      else if (line === 'QUIT') s.end('221 bye\r\n')
      else s.write('500 what\r\n')
    }
  })
})

// A push service that keeps who sent what: whether their proof holds for the key they name.
const pushes = []
const pusher = http.createServer((q, r) => {
  const [, jwt, key] = /^vapid t=(\S+), k=(\S+)$/.exec(q.headers.authorization ?? '') ?? [], raw = Buffer.from(key ?? '', 'base64url')
  const [head, claims, signature] = (jwt ?? '').split('.'), number = b => b.toString('base64url')
  const genuine = raw.length === 65 && crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { dsaEncoding: 'ieee-p1363',
    key: crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: number(raw.subarray(1, 33)), y: number(raw.subarray(33)) } }) }, Buffer.from(signature, 'base64url'))
  let body = ''
  q.on('data', d => { body += d }).on('end', () => {
    pushes.push({ path: q.url, method: q.method, key, genuine, body, ttl: q.headers.ttl, claims: JSON.parse(Buffer.from(claims ?? '', 'base64url').toString() || '{}') })
    r.writeHead(q.url === '/gone' ? 410 : 201).end()
  })
})
const pushAt = path => `http://127.0.0.1:${pusher.address().port}${path}`

// A bucket that takes and gives only by a link signed as S3 would have it, for what the link says. `held` is what's in it, by key;
// `slow` holds each upload up for a while, and `refuse` is how many to break off. While `halfway` is part of a key, that file is given
// only half at a time, the rest once `halfway` changes (a ranged read gets its 206 the same way). A link past its X-Amz-Expires is
// refused, and so is any signed before
// `signedAfter` (ms), which is how a test makes every link out so far run out at once. `ranges` counts 206 responses started.
const held = new Map(), KEEPER = { key: 'test', secret: 'test-secret' }
const uploads = new Map()
// One part per page forces even a short upload through ListParts pagination.
function multipart(q, r, key, given, say) {
  if (q.method === 'POST' && given.has('uploads')) {
    const id = `test+/${crypto.randomUUID()}=`
    uploads.set(id, { key, type: q.headers['content-type'], parts: new Map() })
    return say(200, `<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`)
  }
  const id = given.get('uploadId'), upload = uploads.get(id)
  if (!upload || upload.key !== key) return say(404)
  const { parts, type } = upload
  if (q.method === 'PUT') {
    // Open from arrival until the reply (or the client leaves), so `partTraffic` says how many are in flight at once.
    partTraffic.open++
    partTraffic.peak = Math.max(partTraffic.peak, partTraffic.open)
    r.once('close', () => partTraffic.open--)
  }
  if (q.method === 'PUT' && hold.part?.(Number(given.get('partNumber')))) {
    // Leave the reply unsent until the client interrupts it. The body is read, so the client leaving closes the response (a paused body doesn't see that).
    q.resume()
    return
  }
  if (q.method === 'DELETE') { uploads.delete(id); return say(204) }
  if (q.method === 'GET') {
    const marker = Number(given.get('part-number-marker') ?? 0)
    const numbers = [...parts.keys()].filter(n => n > marker).sort((a, b) => a - b)
    const n = numbers[0], part = parts.get(n)
    const entry = part ? `<Part><PartNumber>${n}</PartNumber><ETag>&quot;${part.tag}&quot;</ETag><Size>${part.bytes.length}</Size></Part>` : ''
    return say(200, `<?xml version="1.0"?><ListPartsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><UploadId>${id}</UploadId><IsTruncated>${numbers.length > 1}</IsTruncated><NextPartNumberMarker>${n ?? 0}</NextPartNumberMarker>${entry}</ListPartsResult>`)
  }
  const chunks = []
  q.on('data', chunk => chunks.push(chunk)).on('end', () => {
    const bytes = Buffer.concat(chunks)
    if (q.method === 'PUT') {
      const n = Number(given.get('partNumber'))
      if (!Number.isInteger(n) || n < 1 || n > 10000) return say(400)
      const tag = crypto.createHash('md5').update(bytes).digest('hex')
      parts.set(n, { bytes, tag })
      // Storage committed the bytes but a gateway lost its upstream response.
      if (hold.loseReply === n) { hold.loseReply = 0; return say(502) }
      // `lag` answers a part late, so parts can finish out of order. `finished` is the order they were answered in.
      setTimeout(() => {
        partTraffic.finished.push(n)
        r.setHeader('ETag', `"${tag}"`)
        r.setHeader('access-control-expose-headers', 'ETag')
        say(200)
      }, hold.lag.get(n) ?? 0)
      return
    }
    const manifest = bytes.toString().replaceAll('&quot;', '"')
    const entries = [...manifest.matchAll(/<Part><PartNumber>(\d+)<\/PartNumber><ETag>"([^"]+)"<\/ETag><\/Part>/g)]
    // Completion answers late, as a big object does: the object is made at once, the reply comes after `completeDelay`.
    const late = (status, body) => setTimeout(() => say(status, body), hold.completeDelay)
    if (!entries.length || entries.some(([, n, tag], i) => Number(n) !== i + 1 || parts.get(i + 1)?.tag !== tag ||
        (i < entries.length - 1 && parts.get(i + 1).bytes.length < 5242880))) {
      return late(200, '<Error><Code>InvalidPart</Code></Error>')
    }
    held.set(key, { type, bytes: Buffer.concat(entries.map((_, i) => parts.get(i + 1).bytes)) })
    uploads.delete(id)
    late(200, '<CompleteMultipartUploadResult><ETag>"done"</ETag></CompleteMultipartUploadResult>')
  })
}
// Multipart part PUTs in the stand-in bucket: how many are open now, the most at once (`peak`), and the order they were answered in (`finished`).
const partTraffic = { open: 0, peak: 0, finished: [] }
const hold = {
  slow: 0, refuse: 0, halfway: '', signedAfter: 0, ranges: 0,
  // How long a multipart completion waits before answering, once the object is made (ms).
  completeDelay: 0,
  // How long a part's PUT waits before it's answered, by part number (ms), so that parts can finish out of order.
  lag: new Map(),
  // Exact object keys: cut the next suitable GET after this many bytes, or leave Content-Range hidden from browser JS.
  interruptAfter: new Map(),
  interruptOn: new Map(),
  hideContentRange: new Set(),
}
const transfers = new Map()
const emptyTransfer = () => ({ requests: 0, ranges: [], bytes: 0, interrupted: 0, expired: 0 })
// Requests include refusals, not CORS preflights. Ranges are GET attempts in arrival order, even when refused.
// Bytes are object body bytes written to the socket, not acknowledged client bytes. Reset between requests.
function bucketStats(key) {
  const count = transfers.get(key) ?? emptyTransfer()
  return { ...count, ranges: [...count.ranges] }
}
const resetBucketStats = key => key === undefined ? transfers.clear() : transfers.delete(key)

function giveHalfway(r, bytes, part, write, end, status = 200) {
  r.setHeader('content-length', bytes.length)
  r.writeHead(status)
  const half = Math.floor(bytes.length / 2)
  write(bytes.subarray(0, half))
  const rest = setInterval(() => { if (hold.halfway !== part) { clearInterval(rest); end(bytes.subarray(half)) } }, 50)
  r.on('close', () => clearInterval(rest))
}
const keeper = http.createServer((q, r) => {
  const url = new URL(q.url, 'http://x'), key = decodeURIComponent(url.pathname.slice(1)), say = (status, body = '') => r.writeHead(status).end(q.method === 'HEAD' ? undefined : body)
  r.setHeader('access-control-allow-origin', q.headers.origin ?? '*')
  if (q.method === 'OPTIONS') { r.setHeader('access-control-allow-methods', 'GET, PUT, HEAD'); r.setHeader('access-control-allow-headers', 'content-type, range'); return say(200) }
  if (!hold.hideContentRange.has(key)) r.setHeader('access-control-expose-headers', 'Content-Range')
  if (!transfers.has(key)) transfers.set(key, emptyTransfer())
  const count = transfers.get(key)
  count.requests++
  const range = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '')
  if (q.method === 'GET' && q.headers.range !== undefined) count.ranges.push(range?.[0] ?? 'unsupported')
  const [query, signature] = url.search.slice(1).split('&X-Amz-Signature='), given = url.searchParams, [, day, zone] = (given.get('X-Amz-Credential') ?? '').split('/')
  const heads = (given.get('X-Amz-SignedHeaders') ?? '').split(';'), mac = (k, v) => crypto.createHmac('sha256', k).update(v).digest(), scope = `${day}/${zone}/s3/aws4_request`
  const asked = [q.method, url.pathname, query, ...heads.map(h => `${h}:${q.headers[h]}`), '', heads.join(';'), 'UNSIGNED-PAYLOAD'].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', given.get('X-Amz-Date'), scope, crypto.createHash('sha256').update(asked).digest('hex')].join('\n')
  if ([day, zone, 's3', 'aws4_request', toSign].reduce(mac, 'AWS4' + KEEPER.secret).toString('hex') !== signature) { q.resume(); return say(403) }
  const signedAt = Date.parse((given.get('X-Amz-Date') ?? '').replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))
  if (!(signedAt + Number(given.get('X-Amz-Expires')) * 1000 >= Date.now()) || signedAt < hold.signedAfter) {
    count.expired++
    q.resume()
    return say(403)
  }
  if (given.has('uploads') || given.has('uploadId')) {
    if (query !== query.split('&').sort().join('&')) return say(403)
    return multipart(q, r, key, given, say)
  }
  if (q.method === 'PUT') {
    if (hold.refuse > 0) { hold.refuse--; return q.socket.destroy() }
    const parts = []
    q.on('data', d => parts.push(d)).on('end', () => setTimeout(() => { held.set(key, { type: q.headers['content-type'], bytes: Buffer.concat(parts) }); say(200) }, hold.slow))
  } else if (q.method === 'DELETE') { held.delete(key); say(204) }
  else if (!held.has(key)) say(404)
  else {
    const { type, bytes } = held.get(key)
    r.setHeader('content-type', type)
    // As S3 does: a link's response-content-disposition is the header the file comes with (a download, as its name).
    if (given.has('response-content-disposition')) r.setHeader('content-disposition', given.get('response-content-disposition'))
    if (q.method === 'HEAD') { r.setHeader('accept-ranges', 'bytes'); return say(200) }
    const written = (chunk, done) => err => {
      if (err) return
      count.bytes += chunk.length
      done?.()
    }
    const write = (chunk, done) => r.write(chunk, written(chunk, done))
    const end = chunk => r.end(chunk, written(chunk))
    if (q.method === 'GET' && !range && hold.halfway && key.includes(hold.halfway)) return giveHalfway(r, bytes, hold.halfway, write, end)
    r.setHeader('accept-ranges', 'bytes')
    let body = bytes, status = 200
    if (q.method === 'GET' && range) {
      const from = Number(range[1]), to = Math.min(bytes.length - 1, range[2] ? Number(range[2]) : bytes.length - 1)
      if (from >= bytes.length || to < from) { r.setHeader('content-range', `bytes */${bytes.length}`); return say(416) }
      hold.ranges++
      status = 206
      body = bytes.subarray(from, to + 1)
      r.setHeader('content-range', `bytes ${from}-${to}/${bytes.length}`)
    }
    // A ranged read can be held half way as a whole file is (above): its 206 and Content-Range go out first.
    if (q.method === 'GET' && range && hold.halfway && key.includes(hold.halfway)) return giveHalfway(r, body, hold.halfway, write, end, status)
    // `interruptOn` (optional) says which ranged GET is cut: a number is the nth ranged GET since the last reset (2 is the second
    // slice of a save), and a Range header, as `bytes=0-99`, is that read whichever arrives first.
    const cut = hold.interruptAfter.get(key), on = hold.interruptOn.get(key)
    if (q.method === 'GET' && Number.isSafeInteger(cut) && cut > 0 && cut < body.length && (on === undefined || on === q.headers.range || count.ranges.length === on)) {
      hold.interruptAfter.delete(key)
      hold.interruptOn.delete(key)
      r.setHeader('content-length', body.length)
      r.writeHead(status)
      return write(body.subarray(0, cut), () => { count.interrupted++; r.destroy() })
    }
    r.writeHead(status)
    end(body)
  }
})
// Named so that the bucket's name and host together are 127.0.0.1.
const keeping = () => process.env.BUCKET_NAME ? {} : { AWS_ACCESS_KEY_ID: KEEPER.key, AWS_SECRET_ACCESS_KEY: KEEPER.secret, AWS_ENDPOINT_URL_S3: `http://1:${keeper.address().port}`, AWS_REGION: 'auto', BUCKET_NAME: '127.0.0' }

let more = {}
// `env` adds to the server's settings, from now on.
async function up(env = {}) {
  more = { ...more, ...env }
  if (!pusher.listening) await new Promise(r => pusher.listen(0, '127.0.0.1', r))
  if (!keeper.listening) await new Promise(r => keeper.listen(0, '127.0.0.1', r))
  if (!post.listening) await new Promise(r => post.listen(0, '127.0.0.1', r))
  log = ''
  server = spawn('./out/billding', {
    cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATABASE_URL: copies.url(DB), AUTH_DEV_LOGIN: 'true', PORT, AUTH_ADMIN_EMAILS: 'admin@example.com,ana@example.com',
      AUTH_SMTP_HOST: '127.0.0.1', AUTH_SMTP_PORT: String(post.address().port), AUTH_SMTP_USER: 'post@example.com', AUTH_SMTP_PASSWORD: 'secret', HELP_DATA_KEY, ...keeping(), ...more },
  })
  for (const s of [server.stdout, server.stderr]) s.on('data', d => { log += d })
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null) break
    try { if ((await fetch(`http://127.0.0.1:${PORT}/__health`)).ok) return } catch {}
    await nap(100)
  }
  throw Error('server not up: ' + log)
}
const down = () => new Promise(r => { server.once('exit', r); server.kill('SIGKILL') })
// As Fly stops it. Its exit code.
const stop = () => new Promise(r => { server.once('exit', r); server.kill('SIGTERM'); setTimeout(() => r('still running'), LONG).unref() })

let past = 'nothing', alarm
const safeLog = text => String(text).replace(/\?[^\s"'<>]*X-Amz-[^\s"'<>]*/gi, '?[signed query removed]')
// Ends the test if nothing more is checked for a while, whatever it hangs on.
const soon = (ms = STUCK) => { clearTimeout(alarm); alarm = setTimeout(() => giveUp(`nothing for ${ms / 1000}s`), ms).unref() }
const giveUp = why => { console.log(`FAIL ${why}, last past: ${past}`); server?.kill('SIGKILL'); process.exit(1) }
function check(what, ok, got) {
  soon()
  if (ok) past = safeLog(what); else bad++
  console.log(ok ? 'ok  ' : 'FAIL', safeLog(what), ok || got === undefined ? '' : safeLog(JSON.stringify(got)))
}
// Waits for `f`. What comes after needs it, so a wait that runs out ends the test.
async function until(what, f, ms = WAIT) {
  const began = Date.now()
  soon(ms + STUCK)
  let v
  while (Date.now() - began < ms) {
    try { v = await f(); if (v) { check(`${what} (${Date.now() - began}ms)`, true); return v } } catch (e) { if (e instanceof Stopped) { check(what, false, e.message); throw e }; v = String(e).slice(0, 200) }
    await nap(60)
  }
  check(what, false, v)
  throw new Stopped(`waited ${ms}ms`)
}
class Stopped extends Error {}

// What each page still open says, to see why something never came.
const pages = []
const describe = async () => {
  for (const p of pages) {
    if (p.isClosed()) continue
    const words = await Promise.race([p.evaluate(() => document.body.innerText), nap(1000)]).catch(() => '')
    console.log(`  ${p.who ?? 'nobody'} at ${safeLog(p.url())}\n    it says: ${safeLog(words ?? '').replace(/\s*\n\s*/g, ' | ').slice(0, 600)}\n    its console: ${p.log.slice(-4).join(' | ')}`)
  }
}

// Runs `test(person)`, where `person(app host, email, path)` is a page signed in as them.
async function run(test, most = SUITE) {
  // However it hangs, it ends.
  setTimeout(() => giveUp(`still going after ${most / 1000}s`), most).unref()
  soon()
  try {
    await up()
    const b = await pw[process.env.BROWSER ?? 'chromium'].launch({ timeout: LONG, ...(process.env.CHROME && !process.env.BROWSER ? { channel: 'chrome' } : {}), ...(process.env.BROWSER ? {} : { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }) })
    await test(async (host, email, at = '/') => {
      const site = `http://${host}.localhost:${PORT}`
      const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 })
      ctx.setDefaultTimeout(WAIT)
      ctx.setDefaultNavigationTimeout(LONG)
      const p = await ctx.newPage()
      pages.push(p)
      p.who = email
      p.log = []
      // Playwright waits for ever on a page that has frozen.
      const ask = p.evaluate.bind(p)
      p.evaluate = (...a) => {
        let timer
        const frozen = new Promise((_, no) => { timer = setTimeout(() => no(new Stopped(`the page didn't answer in ${LONG}ms`)), LONG) })
        return Promise.race([ask(...a), frozen]).finally(() => clearTimeout(timer))
      }
      p.on('console', m => { if (m.type() === 'error' || process.env.CHATTY) p.log.push(safeLog(m.text()).slice(0, 220)) })
      // What WebKit says of a request to our own site that leaving the page cut short.
      const cut = e => /due to access control checks/.test(e) && String(e).includes('localhost')
      // The stack says where it came from (WebKit's "Load failed" has none of its own).
      p.on('pageerror', e => { if (cut(e)) return; p.log.push('PAGEERROR ' + safeLog(e)); check('no page errors', false, `${safeLog(e)}, after "${past}"${e.stack ? `\n${safeLog(e.stack)}` : ''}`) })
      if (email) {
        await p.goto(`${site}/auth/signin?return=${encodeURIComponent(at)}`)
        await shot(p, 'sign-in')
        await p.fill('form[action^="/dev-login"] input', email)
        await p.click('form[action^="/dev-login"] button')
        await p.waitForURL(u => u.host.startsWith(host))
      } else await p.goto(site + at)
      p.site = site
      // A `timeout` (ms) gives up on the answer, as a device does; the server keeps going.
      p.api = (method, path, data, timeout) => ctx.request.fetch(site + path, { method, data, ...timeout ? { timeout } : {} })
      return p
    })
    // A browser can hang on closing when the machine is busy, after every check is done; leaving takes it down anyway.
    await Promise.race([b.close(), nap(3000)])
  } catch (e) {
    bad++
    console.log(`stopped after "${past}":`, safeLog(e.stack ?? e), safeLog(log.split('\n').filter(l => !/"level":"info"/.test(l)).slice(-5).join('\n')))
    await describe()
  }
  server?.kill('SIGKILL')
  console.log(bad ? `${bad} FAILED` : 'all good')
  process.exit(bad ? 1 : 0)
}

// Through the bar's account menu.
const signOut = async p => {
  if (!await p.isVisible('#account')) await p.click('#apps button')
  await p.click('#account >> text=Sign out')
}
const shot = async (p, name) => {
  if (!process.env.SHOTS) return
  const before = p.log?.length ?? 0
  // Both browsers run at once into one folder, so WebKit's are named apart.
  await p.screenshot({ path: `${process.env.SHOTS}/${name}${process.env.BROWSER === 'webkit' ? '@webkit' : ''}.png` })
  // Playwright adds a stylesheet of its own to take one, which WebKit says our rules turn away.
  if (p.log) p.log = p.log.filter((l, i) => i < before || !l.startsWith('Refused to apply a stylesheet'))
}
const ready = p => until('service worker ready', () => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active))
const serverErrors = () => log.split('\n').filter(l => /"level":"error"/.test(l))


// Sayings' old address, sayings.family.<domain>, must lead to sayings.<domain> and nowhere else, and say nothing about anyone.
async function oldSayings(domain, expect = true) {
  const ask = (host, path, method = 'GET') => new Promise((done, no) => {
    const headers = { Host: `${host}:${PORT}`, Cookie: 'bb_session=a-session-that-must-not-matter; __Host-bb_session=x', Authorization: 'Bearer secret' }
    http.request({ host: '127.0.0.1', port: PORT, path, method, headers }, r => { r.resume(); done({ status: r.statusCode, location: r.headers.location ?? '', cookies: r.headers['set-cookie'] ?? [] }) }).on('error', no).end()
  })
  const old = `sayings.family.${domain}`, now = `http://sayings.${domain}:${PORT}`
  if (!expect) { check(`nothing at ${old}`, (await ask(old, '/')).status === 404); return }
  const r = await ask(old, '/invite/abc?join=1&x=%20')
  check(`${old} leads to the new address, path and query kept`, r.status === 308 && r.location === `${now}/invite/abc?join=1&x=%20`, r)
  check('and says nothing about who is asking', r.cookies.length === 0, r)
  const root = await ask(old, '/')
  check('its page too', root.status === 308 && root.location === `${now}/`, root)
  const post = await ask(old, '/api/families', 'POST')
  check('a write is sent on whole, not answered', post.status === 308 && post.location === `${now}/api/families` && post.cookies.length === 0, post)
  const mcp = await ask(old, '/mcp', 'POST')
  check('MCP too', mcp.status === 308 && mcp.location === `${now}/mcp`, mcp)
  for (const path of ['//evil.test/x', '/\\evil.test', '/%5Cevil.test', 'http://evil.test/', '*']) {
    const odd = await ask(old, path)
    check(`${JSON.stringify(path)} can't lead anywhere else`, !odd.location || odd.location.startsWith(`${now}/`), odd)
  }
  const query = await ask(old, '/x?a=b%0d%0aSet-Cookie:x=y')
  check('an encoded line break stays encoded', query.location === `${now}/x?a=b%0d%0aSet-Cookie:x=y` && query.cookies.length === 0, query)
  for (const host of [`x${old}`, `a.${old}`, `${old}.evil.test`, `sayings.family.evil.test`, `sayings.family.family.${domain}`, `sayings-family.${domain}`, `sayings.familyx.${domain}`]) {
    check(`nothing at ${host}`, (await ask(host, '/')).status === 404)
  }
}

module.exports = { oldSayings, held, hold, keeper, bucketStats, resetBucketStats, uploads, partTraffic, mail, pushes, pushAt, run, up, down, stop, sql, nap, check, until, signOut, shot, ready, serverErrors, serverLog: () => log, HELP_DATA_KEY, DB, PORT, LONG }
