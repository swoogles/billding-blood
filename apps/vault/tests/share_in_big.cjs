// What a share of near 20 GB costs the share worker (web/parts/share-in.js), in Chromium. A generated file of each size in SIZES (GB, as
// 10^9 bytes; default 0.2) is set on a share sheet's input and posted beside the app as the share sheet does (share_in.cjs), so Chromium
// streams it from disk. For each: the seconds to the redirect, the peak memory of the browser's processes (sampled every 500 ms), and what
// became of it: kept, refused `big` or `room`, `failed`, or what stopped it (the page crashed, the worker's navigation failed, or no answer).
// A share refused for room is run again with the device's room stood in for, so the worker still reads it and keeps it (not yet run: no
// size was refused for room here). A share that got no answer is checked to be reported as share-in-died once its marker is old enough.
// The run stops at 24 GB of memory, and that is the outcome.
// This is a probe, not one of the suites: it is slow at the big sizes.
//   SIZES=1,5,10,19 OUT=<folder> PLAYWRIGHT=… node apps/vault/tests/share_in_big.cjs     (Chromium only)
const fs = require('fs'), os = require('os'), path = require('path'), { execFile } = require('child_process')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')

const GB = 1e9, CAP = 24 * 1024 * 1024 // KB: the most the browser's processes may take before the run is stopped
const LIMIT = Number(process.env.LIMIT_MIN ?? 30) * 60_000 // what a share may take before it's said to have no answer
const LOST = 125_000 // past the page's READ_LOST (web/photos.js), so a lost share's marker is let go and reported
const OUT = process.env.OUT ?? path.join(os.tmpdir(), 'share-in-big')
const SIZES = (process.env.SIZES ?? '0.2').split(',').map(Number)
const WEBKIT = process.env.BROWSER === 'webkit'

// The share worker, where a test can reach it.
const worker = async p => (await p.context().serviceWorkers()).find(w => w.url().endsWith('sw.js')) ?? null

// The bytes of the file the worker has kept for the page, or null for none.
const keptBytes = p => p.evaluate(() => new Promise(done => {
  const open = indexedDB.open('shared-in', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('files')
  open.onsuccess = () => {
    const db = open.result, get = db.transaction('files').objectStore('files').get('in')
    get.onsuccess = () => { db.close(); done(get.result?.[0]?.size ?? null) }
    get.onerror = () => { db.close(); done('error') }
  }
}))
// Forgets what was kept, so the next share starts clean.
const clearKept = p => p.evaluate(() => new Promise(done => {
  const open = indexedDB.open('shared-in', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('files')
  open.onsuccess = () => {
    const db = open.result, t = db.transaction('files', 'readwrite')
    t.objectStore('files').delete('in')
    t.oncomplete = () => { db.close(); done() }
  }
}))

// The browser's processes (Chromium's, among this run's children; the server isn't one), as { pid, rss (KB), cmd }.
const ps = () => new Promise((done, failed) => execFile('ps', ['-A', '-o', 'pid=,ppid=,rss=,command='], { maxBuffer: 1 << 24 }, (err, out) => err ? failed(err) : done(out)))
async function browserProcesses() {
  const kids = new Map()
  for (const line of (await ps()).split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line)
    if (m) kids.set(+m[2], [...(kids.get(+m[2]) ?? []), { pid: +m[1], rss: +m[3], cmd: m[4] }])
  }
  const found = [], stack = [process.pid]
  while (stack.length) for (const k of kids.get(stack.pop()) ?? []) { stack.push(k.pid); if (/ms-playwright|Chromium|Google Chrome/.test(k.cmd)) found.push(k) }
  return found
}
// Samples the browser's memory every 500 ms, and when asked: the peak so far, and the browser is killed once past CAP (`over`).
function sampler() {
  const s = { peak: 0, over: false, busy: false }
  s.sample = async () => {
    if (s.busy) return
    s.busy = true
    try {
      const found = await browserProcesses(), kb = found.reduce((n, k) => n + k.rss, 0)
      s.peak = Math.max(s.peak, kb)
      if (kb > CAP && !s.over) { s.over = true; for (const k of found) { try { process.kill(k.pid, 'SIGKILL') } catch {} } }
    } catch {} finally { s.busy = false }
  }
  s.timer = setInterval(s.sample, 500)
  s.stop = () => clearInterval(s.timer)
  return s
}

// One share of `gb` GB through the worker, from the page at HOME. `stub` stands in a device with room for it (as share_in.cjs does).
async function share(p, gb, stub) {
  const bytes = Math.round(gb * GB), file = path.join(OUT, `probe-${gb}gb.mp4`)
  const fd = fs.openSync(file, 'w'); fs.ftruncateSync(fd, bytes); fs.closeSync(fd) // sparse: nothing is written here, but all of it is read
  const row = { gb, bytes, stub, secs: null, peakMB: null, outcome: '', kept: null, log: [] }
  let mem, browser, cleanup = () => {}
  try {
    await p.goto(p.site + HOME)
    const w = await worker(p)
    if (stub) await w.evaluate(() => { navigator.storage.estimate = async () => ({ quota: 2 ** 53, usage: 0 }) })
    await p.evaluate(() => {
      const form = Object.assign(document.createElement('form'), { method: 'POST', enctype: 'multipart/form-data', action: '/share-in' })
      form.append(Object.assign(document.createElement('input'), { type: 'file', name: 'media' }))
      document.body.append(form)
    })
    await p.setInputFiles('form[action="/share-in"] input[name=media]', file, { timeout: LONG })

    let failure = '', lost = ''
    const events = [], seen = (what, u) => events.push(`${((Date.now() - began) / 1000).toFixed(1)}s ${what} ${new URL(u).pathname}${new URL(u).search}`)
    const failed = r => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/share-in') failure = r.failure()?.errorText ?? 'failed'; seen(`requestfailed ${r.method()}`, r.url()) }
    const crashed = () => { lost = 'the page crashed' }
    const gone = () => { lost = 'the browser went away' }
    const response = r => { if (new URL(r.url()).pathname !== '/share-in') return; seen(`response ${r.status()}`, r.url()) }
    // The page cleans its address once it has said why, so the answer is taken from the navigation, not from the address bar later.
    let redirected = null
    const moved = f => {
      if (f !== p.mainFrame()) return
      seen('navigated', f.url())
      const u = new URL(f.url())
      if (u.searchParams.has('shared')) redirected = u
    }
    const asked = r => { if (new URL(r.url()).pathname === '/share-in') seen(`request ${r.method()}`, r.url()) }
    browser = p.context().browser()
    p.on('requestfailed', failed); p.on('crash', crashed); browser.on('disconnected', gone); p.on('response', response); p.on('framenavigated', moved); p.on('request', asked)
    cleanup = () => { p.off('requestfailed', failed); p.off('crash', crashed); browser.off('disconnected', gone); p.off('response', response); p.off('framenavigated', moved); p.off('request', asked) }

    mem = sampler()
    const began = Date.now()
    let took = null
    // Empty while the share is on its way; then what became of it, as the page's address or a failure says.
    const answer = () => {
      let out = ''
      if (mem.over) out = 'memory'
      else if (redirected) out = redirected.searchParams.get('shared') === '1' ? 'kept' : redirected.searchParams.get('why')
      else if (lost) out = lost
      else if (failure) out = `navigation failed (${failure})`
      else if (Date.now() - began > LIMIT) out = 'no answer'
      if (out && took === null) took = Date.now() - began
      return out
    }
    p.evaluate(() => document.querySelector('form[action="/share-in"]').submit()).catch(() => {})
    row.outcome = await until(`the share of ${gb} GB has an answer`, answer, LIMIT + 30_000)
    row.secs = +(took / 1000).toFixed(1)
    await mem.sample()
    row.peakMB = Math.round(mem.peak / 1024)
    row.log = p.log.slice(-4)
    row.events = events
    if (row.outcome === 'kept') {
      row.kept = await keptBytes(p)
      check(`${gb} GB is kept in full`, row.kept === bytes, row.kept)
      await clearKept(p)
    }
  } finally {
    mem?.stop()
    cleanup()
    if (stub) await (await worker(p))?.evaluate(() => { delete navigator.storage.estimate }).catch(() => {})
    fs.rmSync(file, { force: true })
  }
  return row
}

// A share that got no answer: its marker is let go once it's old, and the page reports it as share-in-died. A page the share crashed
// is replaced by another in the same browser, signed in as before.
async function lostShare(p, row) {
  const since = Date.now()
  await until('its marker is old enough to be let go', () => Date.now() - since >= LOST, LOST + 30_000)
  const q = await p.context().newPage()
  Object.assign(q, { site: p.site, who: p.who, log: [] })
  await q.goto(q.site + HOME)
  const detail = `SELECT detail FROM auth.breakages WHERE app = 'vault' AND stage = 'share-in-died'`
  await until(`the lost ${row.gb} GB share is reported as share-in-died`, () => sql(detail) !== '', 30000)
  // The worker's length comes from Content-Length, which Chromium doesn't send for a share: so the size is unknown here, not 0 bytes.
  check(`with its size unknown (${sql(detail)})`, sql(detail) === 'size unknown', sql(detail))
  await q.close()
}

const label = (gb, stub) => `${gb}`.padEnd(8) + ` ${stub ? 'stubbed' : 'real'}`.padEnd(10)

run(async person => {
  if (WEBKIT) {
    console.log('WebKit: the share worker is out of reach from a test: this probe is Chromium only.')
    return
  }
  fs.mkdirSync(OUT, { recursive: true })
  const p = await person('vault', 'ana@example.com', HOME)
  await fingerprint(p)
  await until('locked, it offers to set up a fingerprint first', has(p, 'Locked', 'Set up fingerprint'))
  await press(p, 'Set up fingerprint')
  await until('the vault opens', has(p, 'Nothing here yet'))
  await until('its worker looks after the page', () => p.evaluate(() => !!navigator.serviceWorker.controller))

  console.log('\nsize GB  estimate  seconds  peak MB  outcome')
  const table = []
  const report = row => {
    table.push(row)
    console.log(`${label(row.gb, row.stub)} ${String(row.secs ?? '-').padStart(8)} ${String(row.peakMB ?? '-').padStart(8)}  ${row.outcome}${row.kept !== null ? ` (${row.kept} bytes)` : ''}`)
    if (row.outcome !== 'kept' && row.log.length) console.log(`  its console: ${row.log.join(' | ')}`)
    if (row.outcome !== 'kept' && row.events) console.log(`  its events: ${row.events.join(' | ') || 'none'}`)
  }
  for (const gb of SIZES) {
    const real = await share(p, gb, false)
    report(real)
    if (real.outcome === 'memory') break
    if (real.outcome === 'room') {
      const stubbed = await share(p, gb, true)
      report(stubbed)
      if (stubbed.outcome === 'memory') break
    }
    if (!['kept', 'big', 'room', 'carry', 'failed', 'memory'].includes(real.outcome)) await lostShare(p, real)
  }
  const memory = table.find(r => r.outcome === 'memory')
  if (memory) console.log(`\nstopped at ${memory.gb} GB: the browser passed ${CAP / 1024 / 1024} GB of memory`)
  const unrun = SIZES.filter(gb => !table.some(r => r.gb === gb))
  if (unrun.length) console.log(`not run, after the memory stop: ${unrun.join(', ')} GB`)
  fs.writeFileSync(path.join(OUT, 'table.json'), JSON.stringify(table, null, 2))
}, Math.max(600_000, SIZES.length * (LIMIT + LOST + 120_000) * 2 + 600_000))
