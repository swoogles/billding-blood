// The transfer (web/media-transfer.js) into the copy store (web/local-media.js), against the stand-in bucket and its counters
// (e2e/bucket_transfer.cjs). Each scene is a fresh browser context, so nothing carries over. Links come from the real
// /s/ route, and renewal calls the same route, so revocation and expiry are the server's own answers. Chromium runs
// everything. WebKit has no Origin Private File System (OPFS), so there only the unsupported path and the offset
// arithmetic run; the copy scenes are skipped, as e2e/local_media.cjs skips them.
const { createHash, randomBytes, randomUUID } = require('node:crypto')
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const { bucketStats, resetBucketStats, check, held, hold, keeper, LONG, nap, run, sql, until } = require('./harness.cjs')

const MIME = 'video/mp4', ACCOUNT = 'acct-e2e-media', PART = 8 * 1024 * 1024, SIZE = 2 * PART + 17
const EMPTY = { requests: 0, ranges: [], bytes: 0, interrupted: 0, expired: 0 }
const rangeOf = n => `bytes=${n * PART}-${Math.min((n + 1) * PART, SIZE) - 1}`
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const hashOf = bytes => sha(bytes)
const MODULES = { '/local-media.js': 'local-media.js', '/media-transfer.js': 'media-transfer.js' }
const PAGE = '<!doctype html><meta charset="utf-8"><title>media transfer</title><script type="module" src="/page.js"></script>'

// Page code: the modules, the describe() that renews a link, and a fake sink and fetch for what the bucket can't make.
const PAGE_JS = `import * as LM from '/local-media.js'
import * as MT from '/media-transfer.js'
const PART = ${PART}, BIG = 2 ** 32 + 2 * PART + 17
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
Object.assign(window, { LM, MT, ready: true, fakeLog: [] })
window.hashOf = async blob => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())))
// describe(): a refusal carries the status it came with, which is what the transfer reads.
window.renew = async () => { const r = await window.linkNow(); if (!r.ok) throw Object.assign(new Error('refused'), { status: r.status }); return r.d }
window.picked = async () => (await navigator.storage.getDirectory()).getFileHandle('picked.mp4', { create: true })
window.resetPicked = async () => { await (await navigator.storage.getDirectory()).removeEntry('picked.mp4').catch(() => {}) }
window.pickedFile = async () => (await (await window.picked()).getFile())
window.copies = async () => {
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('local-media'), names = []
    for await (const name of dir.keys()) names.push(name)
    return names
  } catch { return [] }
}
window.opfsOk = () => navigator.storage.getDirectory().then(() => true, () => false)
window.resolved = async () => { const s = await LM.resolve(window.d); return { state: s.state, done: s.done, size: s.file?.size ?? null, sha: s.file ? await window.hashOf(s.file) : null } }
// A sink that keeps nothing, recording what the transfer tells it: for offsets no bucket here could hold.
const fakePrepare = async () => ({
  async checkpoint() { return { done: 2 ** 32, digests: Array.from({ length: 512 }, () => '0'.repeat(64)) } },
  async write(offset, bytes) { window.fakeLog.push(['write', offset, bytes.length]) },
  async commit(done, digests) { window.fakeLog.push(['commit', done, digests.length]) },
  async finish() { window.fakeLog.push(['finish']); return { state: 'ready' } },
  async abort() { window.fakeLog.push(['abort']) },
})
// A fake 206 for any range, of an object of BIG bytes (or \`total\`), with the start moved by \`shift\` when asked.
function fakeRanges({ total, shift = 0 }) {
  window.fetch = async (url, init) => {
    const [, first, last] = /^bytes=(\\d+)-(\\d+)$/.exec(init.headers.Range)
    const s = Number(first) + shift, e = Number(last) + shift
    window.fakeLog.push(['range', init.headers.Range])
    return new Response(new Uint8Array(Number(last) - Number(first) + 1), { status: 206, headers: { 'Content-Range': \`bytes \${s}-\${e}/\${total ?? BIG}\` } })
  }
}
// Range reads by slice number, in this page only: \`late[n]\` holds slice n's read back that many ms, then \`cut[n]\` (if set) fails
// it once, and \`peak\` is the most reads in flight at once. A held read is sent after the wait, so a hook that runs meanwhile
// reaches it. The bucket sees each read as it's sent.
window.late = {}, window.cut = {}, window.peak = 0
let reading = 0
const sendRead = window.fetch
window.fetch = async (url, init) => {
  const m = /^bytes=(\\d+)-/.exec(init?.headers?.Range ?? '')
  if (!m) return sendRead(url, init)
  const n = Math.round(Number(m[1]) / PART)
  reading++
  window.peak = Math.max(window.peak, reading)
  try {
    if (window.late[n]) await new Promise(r => setTimeout(r, window.late[n]))
    if (window.cut[n]) { delete window.cut[n]; throw new TypeError('interrupted') }
    return await sendRead(url, init)
  } finally { reading-- }
}
// Starts a save and returns its result. \`cancelFirst\` cancels before the first slice; \`fake\` runs against the fake sink.
window.start = async ({ target = 'opfs', retries, fake, cancelFirst = false } = {}) => {
  const d = fake ? { account: 'acct-big', item: 'big-1', version: 'v1:big-1', bytes: BIG, url: 'https://fake.invalid/big', seconds: 300 } : await window.renew()
  window.d = d
  const options = {}
  if (retries !== undefined) options.retries = retries
  if (fake) { options.prepare = fakePrepare; fakeRanges(fake) }
  // A fake original has nothing to renew against here: its own descriptor is its renewal.
  const renew = fake ? async () => d : window.renew
  const t = MT.transfer(d, target === 'picked' ? await window.picked() : 'opfs', renew, async done => { await window.tick(done) }, options)
  window.current = t
  if (cancelFirst) t.cancel()
  return t.result
}
`

// What the bucket is asked, by whom: the page, and the keeper (the bucket) only.
const strays = []
let current = null, hook = null
const ticks = []

function expireNow() {
  // A link signed before the next second is refused, and a new one waits for that second: so an expiry can't be raced.
  hold.signedAfter = (Math.floor(Date.now() / 1000) + 1) * 1000
}
function revoke(f) { sql(`UPDATE vault.links SET revoked_at = now() WHERE token_hash = '${f.hash}'`) }

// describe(): a fresh link for the current item, or the status that refused it.
let linkCalls = 0
async function linkNow() {
  const f = current
  linkCalls++
  if (hold.signedAfter > Date.now()) await nap(hold.signedAfter - Date.now())
  // A shared video's file route answers a descriptor with a signed range GET for `save` (server/vault_shares.blood); only its link is used here.
  const res = await fetch(`${f.site}/s/${f.token}/file?use=save`)
  if (res.status !== 200) return { ok: false, status: res.status }
  const { url } = await res.json()
  return { ok: true, d: { account: ACCOUNT, item: f.id, version: f.version, bytes: f.size, mime: MIME, name: 'test.mp4', seconds: f.seconds ?? 300, url } }
}

// An original in the bucket, with a link that the site signs. The bytes are random, so nothing real is in the test.
async function item(site, size = SIZE) {
  const id = randomUUID(), key = `local/vault/originals/${id}`
  const token = randomBytes(32).toString('base64url'), hash = createHash('sha256').update(token).digest('hex')
  const bytes = randomBytes(size)
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, multipart_complete)
       VALUES ('${id}', 'video', '${MIME}', ${size}, 'test.mp4', 'tester@example.com', true);
       INSERT INTO vault.links (token_hash, item_id, made_by, expires_at)
       VALUES ('${hash}', '${id}', 'tester@example.com', now() + interval '1 hour');`)
  held.set(key, { type: MIME, bytes })
  current = { id, key, token, hash, site, size, version: `v1:${id}`, bytes }
  return current
}

// A page of this test's own, on its own origin, with the describe() and tick() it calls exposed.
async function open(person, local, keeperOrigin) {
  const p = await person('vault', undefined, '/__health')
  await p.goto(`${local}/`)
  await p.waitForFunction(() => window.ready === true)
  await wire(p, keeperOrigin, local)
  return p
}
async function wire(p, keeperOrigin, local) {
  await p.exposeFunction('linkNow', linkNow)
  await p.exposeFunction('tick', async done => { ticks.push(done); if (hook) await hook(done, p) })
  p.on('request', r => {
    const origin = new URL(r.url()).origin
    if (![local, keeperOrigin].includes(origin) && !/favicon/.test(r.url())) strays.push(origin)
  })
}
const st = p => p.evaluate(() => window.resolved())
const copies = p => p.evaluate(() => window.copies())

function reset() {
  hold.signedAfter = 0
  hold.halfway = ''
  hold.hideContentRange.clear()
  hold.interruptAfter.clear()
  hold.interruptOn.clear()
  hook = null
  ticks.length = 0
  strays.length = 0
}
const quiet = (what, p) => check(`${what}: nothing went over the network but the signed link`, strays.length === 0, strays.slice(0, 3))
// The bucket's count for one object, as the scene reads it. Ranges are sorted by their start: reads in flight arrive in any order.
const byStart = (a, b) => Number(/=(\d+)/.exec(a)?.[1]) - Number(/=(\d+)/.exec(b)?.[1])
const counted = key => { const s = bucketStats(key); return { ...s, ranges: [...s.ranges].sort(byStart) } }

// Modules the tests load, kept as files: media-transfer.js must name only its one fetch of the signed link.
function staticChecks() {
  const text = fs.readFileSync(path.join(__dirname, '..', 'web', 'media-transfer.js'), 'utf8')
  check('web/media-transfer.js makes one request, the signed link, and uses no other network API',
    (text.match(/\bfetch\(/g) ?? []).length === 1 && !/XMLHttpRequest|sendBeacon|WebSocket|EventSource|new Worker/.test(text))
  check('web/media-transfer.js keeps no link or address in logs', !/console\.|localStorage|sessionStorage/.test(text))
}

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  staticChecks()
  const name = process.env.BROWSER ?? 'chromium'
  const server = http.createServer((req, res) => {
    if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE)
    if (req.url === '/page.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(PAGE_JS)
    const file = MODULES[req.url]
    if (!file) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': 'text/javascript' }).end(fs.readFileSync(path.join(__dirname, '..', 'web', file)))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const local = `http://127.0.0.1:${server.address().port}`
  const vaultSite = (await person('vault', undefined, '/__health')).site
  const keeperOrigin = `http://127.0.0.1:${keeper.address().port}`
  const fresh = async () => { reset(); return open(person, local, keeperOrigin) }

  // WebKit doesn't have OPFS. Chromium does, and everything below needs it.
  const probe = await fresh()
  const opfs = await probe.evaluate(() => window.opfsOk())
  await probe.context().close()
  console.log(`${opfs ? 'copy store' : 'no copy store'} in ${name}`)

  // ---- Offsets above 4 GiB, and the range arithmetic, on a simulated object: no bytes are moved. Both browsers.
  {
    reset()
    const p = await fresh()
    const big = 2n ** 32n, P = BigInt(PART), S = big + 2n * P + 17n
    // Reads run in parallel, so their order is not the slices'; the writes and commits are, and each read is asked for once.
    const want = [
      ['write', Number(big), PART], ['commit', Number(big + P), 513],
      ['write', Number(big + P), PART], ['commit', Number(big + 2n * P), 514],
      ['write', Number(big + 2n * P), 17], ['commit', Number(S), 515], ['finish'],
    ]
    const wanted = [`bytes=${big}-${big + P - 1n}`, `bytes=${big + P}-${big + 2n * P - 1n}`, `bytes=${big + 2n * P}-${S - 1n}`]
    const math = await p.evaluate(P => {
      const G4 = 2 ** 32, S = G4 + 2 * P + 17
      return {
        span: MT.span(512, S), slices: MT.slices(S),
        ok: MT.matchesRange(`bytes ${G4}-${G4 + P - 1}/${S}`, G4, G4 + P - 1, S),
        off: MT.matchesRange(`bytes ${G4}-${G4 + P - 1}/${S + 1}`, G4, G4 + P - 1, S),
        unsafe: MT.matchesRange('bytes 4294967296-4294967303/99999999999999999999', G4, G4 + 7, G4 + 8),
      }
    }, PART)
    check('the slices of a 4 GiB-plus object are 515, and slice 512 starts at 2^32', math.slices === 515 && math.span.start === 2 ** 32 && math.span.end === 2 ** 32 + PART - 1, math)
    check('Content-Range above 4 GiB matches exactly, and a total one off or unsafe does not', math.ok && !math.off && !math.unsafe, math)
    const result = await p.evaluate(() => window.start({ fake: { total: null, shift: 0 } }))
    const log = await p.evaluate(() => window.fakeLog)
    const reads = log.filter(e => e[0] === 'range').map(e => e[1]).sort()
    const kept = log.filter(e => e[0] !== 'range')
    check('a save above 4 GiB asks for exact ranges, each once, and writes and commits exact offsets in order',
      result === 'ready' && JSON.stringify(reads) === JSON.stringify([...wanted].sort()) && JSON.stringify(kept) === JSON.stringify(want), { result, reads, kept: kept.slice(0, 4) })
    await p.evaluate(() => { window.fakeLog.length = 0 })
    const wrongTotal = await p.evaluate(total => window.start({ fake: { total, shift: 0 } }), 2 ** 32 + 2 * PART + 22)
    const afterTotal = await p.evaluate(() => window.fakeLog.map(e => e[0]))
    check('a 206 whose total is one off is refused as changed, with nothing written and the sink discarded',
      wrongTotal === 'changed' && !afterTotal.includes('write') && afterTotal.at(-1) === 'abort', { wrongTotal, afterTotal })
    await p.evaluate(() => { window.fakeLog.length = 0 })
    const shifted = await p.evaluate(() => window.start({ fake: { total: null, shift: 1 } }))
    const afterShift = await p.evaluate(() => window.fakeLog.map(e => e[0]))
    check('a 206 that starts one byte late is refused as changed', shifted === 'changed' && afterShift.includes('abort') && !afterShift.includes('write'), { shifted, afterShift })
    quiet('offset arithmetic', p)
    await p.context().close()
  }

  if (!opfs) {
    // No copy store: a save says so before it asks anyone for a byte.
    reset()
    const item1 = await item(vaultSite)
    const p = await fresh()
    resetBucketStats(item1.key)
    const result = await p.evaluate(() => window.start())
    check('without a copy store a save says unsupported, and asks the bucket for nothing', result === 'unsupported' && counted(item1.key).requests === 0, { result, stats: counted(item1.key) })
    quiet('no copy store', p)
    await p.context().close()
    server.close()
    return
  }

  // ---- A whole save, verified against the original.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    resetBucketStats(f.key)
    const result = await p.evaluate(() => window.start())
    check('a whole save is ready', result === 'ready', result)
    check('progress reports each durable slice, the last at the full size', JSON.stringify(ticks) === JSON.stringify([PART, 2 * PART, SIZE]), ticks)
    check('a whole save asks for each slice once', JSON.stringify(counted(f.key)) === JSON.stringify({ ...EMPTY, requests: 3, ranges: [rangeOf(0), rangeOf(1), rangeOf(2)], bytes: SIZE }), counted(f.key))
    const got = await st(p)
    check('the kept copy is whole and matches the original byte for byte', got.state === 'ready' && got.size === SIZE && got.sha === sha(f.bytes), { state: got.state, size: got.size })
    quiet('a whole save', p)
    await p.context().close()
  }

  // ---- Interruption, then a reload: only the slices still missing are asked for.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    // The bucket cuts slice 1's body short. Slice 1 is sent a little late, so slice 0 is written and kept before it fails.
    hold.interruptAfter.set(f.key, 1000)
    hold.interruptOn.set(f.key, rangeOf(1))
    await p.evaluate(() => { window.late[1] = 400 })
    const first = await p.evaluate(() => window.start({ retries: 0 }))
    const partial = await st(p)
    check('an interrupted slice stops the save as failed, keeping the slice that was durable', first === 'failed' && partial.state === 'partial' && partial.done === PART, { first, partial })
    hook = null
    await p.reload()
    await p.waitForFunction(() => window.ready === true)
    resetBucketStats(f.key)
    const second = await p.evaluate(() => window.start())
    check('after a reload a save is ready', second === 'ready', second)
    check('after a reload it asks only for the two slices still missing', JSON.stringify(counted(f.key)) === JSON.stringify({ ...EMPTY, requests: 2, ranges: [rangeOf(1), rangeOf(2)], bytes: PART + 17 }), counted(f.key))
    const got = await st(p)
    check('the copy finished after the reload matches the original', got.state === 'ready' && got.sha === sha(f.bytes), got)
    quiet('an interrupted save', p)
    await p.context().close()
  }

  // ---- Several reads in flight: the first slice is held back, so the later two complete first. The copy still commits in order,
  // and each slice is asked for once.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => { window.late[0] = 1500 })
    resetBucketStats(f.key)
    const result = await p.evaluate(() => window.start())
    const arrivals = bucketStats(f.key).ranges
    check('the first slice reached the bucket last', arrivals.at(-1) === rangeOf(0), arrivals)
    check('a save with its first slice held back is ready', result === 'ready', result)
    check('progress advances as a prefix, in slice order, even though later slices arrived first',
      JSON.stringify(ticks) === JSON.stringify([PART, 2 * PART, SIZE]) && arrivals.at(-1) === rangeOf(0), { ticks, arrivals })
    check('several reads were in flight at once, and never more than PARALLEL', (await p.evaluate(() => window.peak)) >= 2 && (await p.evaluate(() => window.peak)) <= await p.evaluate(() => MT.PARALLEL))
    check('each slice was asked for once, and the copy is whole', JSON.stringify(counted(f.key)) === JSON.stringify({ ...EMPTY, requests: 3, ranges: [rangeOf(0), rangeOf(1), rangeOf(2)], bytes: SIZE }) &&
      (await st(p)).sha === sha(f.bytes), counted(f.key))
    quiet('out of order', p)
    await p.context().close()
  }

  // ---- An interruption with several reads in flight: the slice before it is kept, the later ones are not, and a resume
  // after a reload asks only for the slices still missing.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    // Slice 1 fails a little after slice 0 has been written; the later slice in flight is stopped, and is not kept.
    await p.evaluate(() => { window.late[1] = 400; window.cut[1] = true })
    const first = await p.evaluate(() => window.start({ retries: 0 }))
    const partial = await st(p)
    check('a read that fails with others in flight stops the save as failed, keeping the slices before it', first === 'failed' && partial.state === 'partial' && partial.done === PART, { first, partial })
    await p.reload()
    await p.waitForFunction(() => window.ready === true)
    resetBucketStats(f.key)
    const second = await p.evaluate(() => window.start())
    check('after a reload the save asks only for the two slices not kept', second === 'ready' && JSON.stringify(counted(f.key)) === JSON.stringify({ ...EMPTY, requests: 2, ranges: [rangeOf(1), rangeOf(2)], bytes: PART + 17 }), { second, stats: counted(f.key) })
    check('the copy finished after the reload matches the original', (await st(p)).sha === sha(f.bytes))
    quiet('an interruption with reads in flight', p)
    await p.context().close()
  }

  // ---- Expiry mid-save: the link runs out, the bucket refuses it once, and the save renews and goes on.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    // The reads in flight after slice 0 were sent on the old link, and arrive once it has run out: each is refused once.
    await p.evaluate(() => { window.late[1] = 400; window.late[2] = 400 })
    hook = done => { if (done === PART) expireNow() }
    resetBucketStats(f.key)
    const result = await p.evaluate(() => window.start())
    check('a link that expires mid-save renews and the save is ready', result === 'ready', result)
    check('each refused read counts as expired, then its renewed one carries on',
      JSON.stringify(counted(f.key)) === JSON.stringify({ requests: 5, ranges: [rangeOf(0), rangeOf(1), rangeOf(1), rangeOf(2), rangeOf(2)], bytes: SIZE, interrupted: 0, expired: 2 }), counted(f.key))
    const got = await st(p)
    check('the copy after renewal matches the original', got.state === 'ready' && got.sha === sha(f.bytes), got)
    quiet('an expired link', p)
    await p.context().close()
  }

  // ---- Renewal before expiry: a link that lasts 5 s is renewed ahead of each slice, so the bucket never refuses one.
  {
    reset()
    const f = await item(vaultSite)
    f.seconds = 5
    const p = await fresh()
    resetBucketStats(f.key)
    linkCalls = 0
    const result = await p.evaluate(() => window.start())
    check('a link that lasts 5 s is renewed before its reads, and the save is ready', result === 'ready', result)
    check('no read is refused, and one renewal serves all the reads started together, then one more confirms the copy before it is kept',
      JSON.stringify(counted(f.key)) === JSON.stringify({ ...EMPTY, requests: 3, ranges: [rangeOf(0), rangeOf(1), rangeOf(2)], bytes: SIZE }) && linkCalls === 3, { stats: counted(f.key), linkCalls })
    quiet('a short link', p)
    await p.context().close()
  }

  // ---- Revocation: the renewal is refused, the save stops, and nothing partial is kept.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => { window.late[1] = 400; window.late[2] = 400 })
    hook = done => { if (done === PART) { revoke(f); expireNow() } }
    resetBucketStats(f.key)
    const result = await p.evaluate(() => window.start())
    check('a revoked share stops the save as denied', result === 'denied', result)
    check('the reads in flight are refused once each, and none is asked for again after the refused renewal',
      counted(f.key).requests === 3 && counted(f.key).expired === 2, counted(f.key))
    check('and keeps nothing: no copy and no record', (await st(p)).state === 'missing' && (await copies(p)).length === 0, { st: await st(p), copies: await copies(p) })
    quiet('a revoked share', p)
    await p.context().close()
  }

  // ---- Revoked once every read is already in flight: the reads were sent on a link that was still good, so each finishes. The
  // save still stops as denied and keeps nothing, because the link is checked again before the copy is kept.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    hold.halfway = f.key
    resetBucketStats(f.key)
    const running = p.evaluate(() => window.start())
    await until('every read is sent, and held half way', () => counted(f.key).requests === 3, LONG)
    revoke(f)
    expireNow()
    hold.halfway = ''
    const result = await running
    check('a share revoked with every read in flight stops the save as denied, and keeps nothing', result === 'denied' &&
      (await st(p)).state === 'missing' && (await copies(p)).length === 0, { result, st: await st(p) })
    quiet('a revoked share with reads in flight', p)
    await p.context().close()
  }

  // ---- Refusals: a 200, a 416, a changed total and a changed version are each stopped, and nothing is kept.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => { window.fetch = async () => new Response(new Uint8Array(16), { status: 200 }) })
    const result = await p.evaluate(() => window.start())
    check('a whole-object 200 is refused as changed, and nothing is kept', result === 'changed' && (await copies(p)).length === 0 && counted(f.key).requests === 0, { result })
    await p.context().close()
  }
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => { window.late[1] = 400; window.late[2] = 400 })
    hook = done => { if (done === PART) held.set(f.key, { type: MIME, bytes: f.bytes.subarray(0, PART) }) }
    resetBucketStats(f.key)
    const result = await p.evaluate(() => window.start())
    check('a range past the end of a shrunken original (416) is refused as changed, and discarded', result === 'changed' && (await copies(p)).length === 0 && (await st(p)).state === 'missing', { result })
    check('the reads after the first slice were answered 416, and nothing was asked for twice', JSON.stringify(counted(f.key).ranges) === JSON.stringify([rangeOf(0), rangeOf(1), rangeOf(2)]), counted(f.key))
    quiet('a shrunken original', p)
    await p.context().close()
  }
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => { window.late[1] = 400; window.late[2] = 400 })
    hook = done => { if (done === PART) held.set(f.key, { type: MIME, bytes: randomBytes(SIZE + 1) }) }
    const result = await p.evaluate(() => window.start())
    check('a changed total (one byte more) is refused as changed, and discarded', result === 'changed' && (await copies(p)).length === 0, { result })
    quiet('a changed total', p)
    await p.context().close()
  }
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => { window.late[1] = 400; window.late[2] = 400 })
    hook = done => { if (done === PART) { f.version = 'v1:other'; expireNow() } }
    const result = await p.evaluate(() => window.start())
    check('a changed version on renewal is refused as changed, and discarded', result === 'changed' && (await copies(p)).length === 0, { result })
    quiet('a changed version', p)
    await p.context().close()
  }

  // ---- Two tabs: one saves, the other is refused as busy, and neither writes the other's copy.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    const other = await p.context().newPage()
    await other.goto(`${local}/`)
    await other.waitForFunction(() => window.ready === true)
    await wire(other, keeperOrigin, local)
    let busy = null
    hook = async done => { if (done === PART) busy = await other.evaluate(() => window.start()) }
    const result = await p.evaluate(() => window.start())
    check('the second tab is busy while the first holds the copy', busy === 'busy', busy)
    check('the first tab still finishes, and the copy is whole', result === 'ready' && (await st(p)).sha === sha(f.bytes), { result })
    quiet('two tabs', p)
    await other.close()
    await p.context().close()
  }

  // ---- Pause keeps what's durable; cancel discards it.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    hook = async (done, page) => { if (done === PART) await page.evaluate(() => window.current.pause()) }
    const paused = await p.evaluate(() => window.start())
    const kept = await st(p)
    check('pause stops the save as paused, keeping the durable slice', paused === 'paused' && kept.state === 'partial' && kept.done === PART, { paused, kept })
    hook = null
    expireNow()
    resetBucketStats(f.key)
    const resumed = await p.evaluate(() => window.start())
    check('a save resumed after its link ran out asks only for what is missing, on a fresh link', resumed === 'ready' && JSON.stringify(counted(f.key)) === JSON.stringify({ ...EMPTY, requests: 2, ranges: [rangeOf(1), rangeOf(2)], bytes: PART + 17 }), { resumed, stats: counted(f.key) })
    quiet('pause', p)
    await p.context().close()
  }
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    hook = async (done, page) => { if (done === PART) await page.evaluate(() => window.current.cancel()) }
    const result = await p.evaluate(() => window.start())
    check('cancel stops the save as cancelled, and discards the copy', result === 'cancelled' && (await st(p)).state === 'missing' && (await copies(p)).length === 0, { result })
    quiet('cancel', p)
    await p.context().close()
  }

  // ---- Quota: refused before a byte is asked for, and during a write it keeps what's durable.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => { navigator.storage.estimate = async () => ({ quota: 1000, usage: 990 }) })
    const result = await p.evaluate(() => window.start())
    check('a full store is quota before any slice is asked for', result === 'quota' && counted(f.key).requests === 0, { result })
    await p.context().close()
  }
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => {
      window.realCreate = FileSystemFileHandle.prototype.createWritable
      let calls = 0
      FileSystemFileHandle.prototype.createWritable = function (...args) {
        return ++calls === 2 ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : window.realCreate.apply(this, args)
      }
    })
    const result = await p.evaluate(() => window.start())
    check('the browser refusing a write is quota, and the slice before it is kept', result === 'quota' && (await st(p)).done === PART, { result, st: await st(p) })
    await p.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.realCreate })
    resetBucketStats(f.key)
    const resumed = await p.evaluate(() => window.start())
    check('with room again the save resumes for the missing slices only', resumed === 'ready' && JSON.stringify(counted(f.key).ranges) === JSON.stringify([rangeOf(1), rangeOf(2)]), { resumed, ranges: counted(f.key).ranges })
    quiet('quota', p)
    await p.context().close()
  }

  // ---- A hidden Content-Range is a storage response problem, independent of browser support.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    hold.hideContentRange.add(f.key)
    const result = await p.evaluate(() => window.start())
    check('without a readable Content-Range a save identifies the missing header and keeps no bytes', result === 'range-hidden' && (await copies(p)).length === 0 && counted(f.key).requests >= 1 && counted(f.key).requests <= 3, { result, stats: counted(f.key) })
    hold.hideContentRange.delete(f.key)
    await p.evaluate(() => { window.late[1] = 400; window.late[2] = 400 })
    hook = async done => { if (done === PART) hold.hideContentRange.add(f.key) }
    const interrupted = await p.evaluate(() => window.start())
    check('a hidden header later leaves the first verified slice intact', interrupted === 'range-hidden' && (await st(p)).done === PART)
    hook = null
    hold.hideContentRange.delete(f.key)
    await p.evaluate(() => { window.late = {} })
    resetBucketStats(f.key)
    const retried = await p.evaluate(() => window.start())
    check('after the server fix the same browser downloads only the missing slices', retried === 'ready' &&
      JSON.stringify(counted(f.key).ranges) === JSON.stringify([rangeOf(1), rangeOf(2)]))
    quiet('hidden Content-Range', p)
    await p.context().close()
  }

  // ---- A file the person picked: it can't resume, so it runs to the end, and a stop leaves it as it was.
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => window.resetPicked())
    const result = await p.evaluate(() => window.start({ target: 'picked' }))
    const got = await p.evaluate(async () => ({ size: (await window.pickedFile()).size, sha: await window.hashOf(await window.pickedFile()) }))
    check('a picked file gets the whole original', result === 'ready' && got.size === SIZE && got.sha === sha(f.bytes), { result, size: got.size })
    quiet('a picked file', p)
    await p.context().close()
  }
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    // The file has 100 bytes of the person's own. The second slice fails in the page, after the first is written.
    await p.evaluate(async () => {
      await window.resetPicked()
      const w = await (await window.picked()).createWritable()
      await w.write(new Uint8Array(100).fill(0x55))
      await w.close()
      const real = window.fetch
      let calls = 0
      window.fetch = async (url, init) => {
        if (++calls === 2) {
          window.midSize = (await window.pickedFile()).size
          window.midSha = await window.hashOf(await window.pickedFile())
          throw new TypeError('interrupted')
        }
        return real(url, init)
      }
    })
    const result = await p.evaluate(() => window.start({ target: 'picked', retries: 0 }))
    const after = await p.evaluate(async () => ({ mid: window.midSize, midSha: window.midSha, size: (await window.pickedFile()).size, sha: await window.hashOf(await window.pickedFile()) }))
    check('while a save is under way the picked file still has its own 100 bytes', after.mid === 100 && after.midSha === hashOf(Buffer.alloc(100, 0x55)), after)
    check('an interrupted save to a picked file fails and leaves the file as it was', result === 'failed' && after.size === 100 && after.sha === hashOf(Buffer.alloc(100, 0x55)), { result, size: after.size })
    quiet('an interrupted picked file', p)
    await p.context().close()
  }
  {
    reset()
    const f = await item(vaultSite)
    const p = await fresh()
    await p.evaluate(() => window.resetPicked())
    const result = await p.evaluate(() => window.start({ target: 'picked', cancelFirst: true }))
    const size = await p.evaluate(async () => (await window.pickedFile()).size)
    check('a cancelled save to a picked file leaves it as it was', result === 'cancelled' && size === 0, { result, size })
    quiet('a cancelled picked file', p)
    await p.context().close()
  }

  server.close()
}, 150_000)
