// A video's parts go PARALLEL at a time (web/files.js), on the Vault page, against the stand-in bucket in e2e/harness.cjs: several are in
// the bucket at once; a part held back finishes after the ones sent behind it, and the object is still whole; and a pause with parts
// held in flight resumes sending only the parts still missing. Chromium and WebKit.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/parallel.cjs     (BROWSER=webkit)
const crypto = require('crypto'), fs = require('fs'), path = require('path')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, hold, held, partTraffic, serverErrors, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')

const MiB = 1024 * 1024, PART = 8 * MiB
const bars = fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm'))
// The bars, then `size` random bytes: several parts, the last one short, and no two alike.
const video = (name, size) => ({ name, mimeType: 'video/webm', buffer: Buffer.concat([bars, crypto.randomBytes(size)]) })

run(async person => {
  sql('DELETE FROM vault.uploads; DELETE FROM vault.links; DELETE FROM vault.clips; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  const p = await person('vault', 'ana@example.com', HOME)
  await fingerprint(p)
  await until('locked, it offers to set up a fingerprint first', has(p, 'Locked', 'Set up fingerprint'))
  await press(p, 'Set up fingerprint')
  await until('the vault opens', has(p, 'Nothing here yet'))
  const PARALLEL = await p.evaluate(async () => (await import('/next/files.js')).PARALLEL)
  const items = async () => (await (await p.api('GET', '/api/vault')).json()).items
  const add = async file => {
    await press(p, 'Add')
    await until('the form has the keyboard', () => p.evaluate(() => document.activeElement?.closest('dialog.sheet') != null))
    // The file is 40 MiB or so, and passing it to the page takes longer than an action usually may.
    await p.setInputFiles('dialog.sheet input[type=file]', file, { timeout: LONG })
    await p.click('dialog.sheet [type=submit]')
  }
  // Link requests the page makes (POST …/parts is a batch, …/parts/<n> a single part): a batch asks for up to 64 parts at once.
  const asks = { batches: 0, singles: 0 }
  p.context().on('request', r => {
    if (r.method() !== 'POST') return
    const path = new URL(r.url()).pathname
    if (/^\/api\/vault\/uploads\/[^/]+\/parts$/.test(path)) asks.batches++
    else if (/^\/api\/vault\/uploads\/[^/]+\/parts\/\d+$/.test(path)) asks.singles++
  })
  const reset = () => { partTraffic.peak = 0; partTraffic.finished = []; hold.lag.clear(); asks.batches = 0; asks.singles = 0 }
  // The object in the bucket is the file, whole. Its parts were answered once each and listed in order at the finish.
  const whole = async (file, parts) => {
    const item = (await items()).find(i => i.name === file.name)
    check(`${file.name} is kept whole, each of its ${parts} parts answered once`, held.get(`local/vault/originals/${item?.id}`)?.bytes.equals(file.buffer) &&
      partTraffic.finished.length === parts && new Set(partTraffic.finished).size === parts, { finished: partTraffic.finished })
  }

  // Part 1 is held back for 2.5 s: parts 2 to 4 go in the meantime, and the rest follow as they answer.
  const ordered = video('ordered.webm', 40 * MiB), orderedParts = Math.ceil(ordered.buffer.length / PART)
  reset()
  hold.lag.set(1, 2500)
  await add(ordered)
  await until('sent, and listed', async () => (await items()).some(i => i.name === 'ordered.webm'), LONG)
  check('parts go several at a time, and no more than PARALLEL', partTraffic.peak > 1 && partTraffic.peak <= PARALLEL, { peak: partTraffic.peak, PARALLEL })
  check('part 1, held back, is not the first answered', partTraffic.finished.indexOf(1) > 0, partTraffic.finished)
  await whole(ordered, orderedParts)
  check(`its ${orderedParts} parts share one batch of links, and no part asks alone`, asks.batches === 1 && asks.singles === 0, asks)

  // Parts 2 to 4 are held open in the bucket. A pause aborts all three; after resuming, only those, and the rest already there are skipped.
  const paused = video('paused.webm', 40 * MiB), pausedParts = Math.ceil(paused.buffer.length / PART)
  reset()
  let block = true
  hold.part = n => block && n >= 2 && n <= 4
  await add(paused)
  await until('three parts are in the bucket at once, held open', async () => partTraffic.open >= 3, LONG)
  await press(p, 'Pause')
  await until('paused, and the bucket has no part open', async () => partTraffic.open === 0 && await has(p, 'Paused')(), LONG)
  block = false
  hold.part = null
  await press(p, 'Resume')
  await until('resumed, and it is listed', async () => (await items()).some(i => i.name === 'paused.webm'), LONG)
  check('the held parts were in flight together', partTraffic.peak >= 3, { peak: partTraffic.peak })
  await whole(paused, pausedParts)
  check('the links signed before the pause serve the resume too: still one batch', asks.batches === 1 && asks.singles === 0, asks)
  hold.lag.clear()

  // A link with under a minute left is asked for again. The page's clock moves on 560 s with four parts in flight, so the
  // fifth part's link, asked for 600 s before, is due: a batch of its own asks for it. (The bucket still takes the old links;
  // the page is what decides they're due.)
  const aging = video('aging.webm', 40 * MiB), agingParts = Math.ceil(aging.buffer.length / PART)
  reset()
  for (let n = 1; n <= 4; n++) hold.lag.set(n, 3000)
  await add(aging)
  await until('four parts are in the bucket', async () => partTraffic.open >= 4, LONG)
  await p.clock.setSystemTime(Date.now() + 560_000)
  await until('the part still to send asks for a link of its own', async () => asks.batches === 2, LONG)
  await until('aging.webm is listed', async () => (await items()).some(i => i.name === 'aging.webm'), LONG)
  check('a link with under a minute left is asked for again, in a second batch for the parts still to send', asks.batches === 2 && asks.singles === 0, asks)
  await whole(aging, agingParts)
  hold.lag.clear()
  await p.clock.setSystemTime(Date.now())

  // The bucket refuses part 2's PUT once, with 403, as it does a link it takes to be out of date. That part's link is asked for again,
  // once, and the upload completes.
  const refused = video('refused.webm', 40 * MiB), refusedParts = Math.ceil(refused.buffer.length / PART)
  reset()
  let refusedOnce = false
  await p.route(/partNumber=2&/, route => {
    if (refusedOnce || route.request().method() !== 'PUT') return route.continue()
    refusedOnce = true
    return route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, body: 'Request has expired' })
  })
  await add(refused)
  await until('refused.webm is listed', async () => (await items()).some(i => i.name === 'refused.webm'), LONG)
  await p.unroute(/partNumber=2&/)
  check('part 2 was refused once, and asked for again in a batch of its own', refusedOnce && asks.batches === 2 && asks.singles === 0, { refusedOnce, asks })
  await whole(refused, refusedParts)

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 240_000)
