// How fast Vault uploads and saves over a real connection (VAULT_UPLOAD_PLAN.md, U2 and U6): the real Vault page in Chromium, a local
// server, and a Tigris test bucket of your own, never the production vault. Each run adds a synthetic video (the colour bars, then
// random bytes) of SIZES GB, reads where its time went from vault.upload_stats, then keeps it with Keep in this browser and times that.
// CHECK_ONLY sizes only time "Checking file…" (the hash before anything is sent) and cancel, so a big file costs no upload; THROTTLED
// sizes do the same with the CPU slowed 4×, for a phone's check. Prints one JSON line per run, then a table.
//   . <private file with the test bucket's AWS_* and BUCKET_NAME>
//   node apps/vault/build.mjs && PLAYWRIGHT=… SIZES=1,1,1 CHECK_ONLY=3,5 THROTTLED=1 node tools/vault_bench.cjs
// The bucket's CORS rule has http://vault.localhost:8090 (tools/bucket-cors.mjs), so the server takes port 8090 unless PORT says.
process.env.PORT ??= '8090'
if (!process.env.BUCKET_NAME || /billding-blood|vault/.test(process.env.BUCKET_NAME) && !process.env.BENCH_BUCKET_OK)
  throw Error('Set a test bucket (AWS_* and BUCKET_NAME), never the production one.')
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const { HOME, has, press } = require('../e2e/next.cjs')('vault')
const { run, sql, check, until } = require('../e2e/harness.cjs')
const { fingerprint } = require('../apps/vault/tests/lib/passkey.cjs')
const { choice, kept, removeCopy } = require('../apps/vault/tests/lib/keeping.cjs')

const GB = 1e9, HOUR = 3_600_000
const sizes = name => (process.env[name] ?? '').split(',').filter(Boolean).map(Number)
const BARS = fs.readFileSync(path.join(__dirname, '../e2e/colour-bars.webm'))
// Where the synthetic videos are made, one at a time: BENCH_DIR, or a folder of its own that goes at the end.
const DIR = process.env.BENCH_DIR ?? fs.mkdtempSync(path.join(require('os').tmpdir(), 'vault-bench-'))
fs.mkdirSync(DIR, { recursive: true })

// A synthetic video of `gb` GB on disk, streamed from there by the page: the colour bars, then random bytes, so nothing squeezes it.
function video(gb, n) {
  const file = path.join(DIR, `bench-${gb}gb-${n}.webm`), bytes = Math.round(gb * GB)
  const out = fs.openSync(file, 'w'), chunk = 64 * 2 ** 20
  fs.writeSync(out, BARS)
  for (let at = BARS.length; at < bytes; at += chunk) fs.writeSync(out, crypto.randomBytes(Math.min(chunk, bytes - at)))
  fs.closeSync(out)
  return file
}
const seconds = since => (Date.now() - since) / 1000
const rate = (bytes, s) => +(bytes / 1e6 / s).toFixed(2)
const results = []
const report = r => { results.push(r); console.log('BENCH ' + JSON.stringify(r)) }

run(async person => {
  sql('DELETE FROM vault.upload_stats; DELETE FROM vault.uploads; DELETE FROM vault.video_grants; DELETE FROM vault.clips; DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  const p = await person('vault', 'ana@example.com', HOME)
  // A test's browser keeps about 4 GB for a site (a person's keeps hundreds), and a save first asks for twice its size free: the page is
  // told there's room, and the browser's own limit still stands, so saves up to about 3 GB run.
  await p.context().addInitScript(() => { navigator.storage.estimate = async () => ({ quota: 1e12, usage: 0 }) })
  await fingerprint(p)
  await until('locked, it offers to set up a fingerprint first', has(p, 'Locked', 'Set up fingerprint'))
  await press(p, 'Set up fingerprint')
  await until('the vault opens', has(p, 'Nothing here yet'))
  const unlocked = async () => {
    if (await has(p, 'Unlock with fingerprint')()) await press(p, 'Unlock with fingerprint')
    return !(await has(p, 'Locked')())
  }
  const text = () => p.evaluate(() => document.body.innerText)
  const add = async file => {
    await until('unlocked', unlocked)
    await press(p, 'Add')
    await p.setInputFiles('dialog.sheet input[type=file][multiple]', file)
    await p.click('dialog.sheet [type=submit]')
  }
  const cdp = await p.context().newCDPSession(p)

  // The check alone: from pressing Add until it stops saying "Checking file…", then cancelled.
  async function checkOnly(gb, throttle) {
    const file = video(gb, 'check'), bytes = fs.statSync(file).size
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
    const began = Date.now()
    await add(file)
    await until(`${gb} GB: checking`, async () => (await text()).includes('Checking file'), 60_000)
    await until(`${gb} GB: checked`, async () => !(await text()).includes('Checking file'), HOUR)
    const s = seconds(began)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await press(p, 'Cancel').catch(() => {})
    await until(`${gb} GB: cancelled`, async () => !/% saved|Checking file/.test(await text()), 60_000)
    fs.rmSync(file)
    report({ what: 'check', gb, throttle, bytes, check_s: s, check_mb_s: rate(bytes, s) })
  }

  // A whole upload, then a save of the same video into this browser.
  async function upAndSave(gb, n) {
    const file = video(gb, n), bytes = fs.statSync(file).size, name = path.basename(file)
    const began = Date.now()
    await add(file)
    await until(`${gb} GB #${n}: added`, async () => (await text()).includes('Added 1.'), 4 * HOUR)
    const wall = seconds(began)
    fs.rmSync(file)
    // The stats hold no name: this one is the last upload of its size to finish.
    const [checked, ticket, put, parts, sessions] = sql(`SELECT checked_ms, ticket_ms, put_ms, parts, sessions FROM vault.upload_stats
      WHERE bytes = ${bytes} AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`).split('|').map(Number)
    const sending = wall - checked / 1000
    report({ what: 'upload', gb, n, bytes, wall_s: wall, check_s: checked / 1000, ticket_s: ticket / 1000, put_s: put / 1000,
      ticket_share: +(ticket / (ticket + put)).toFixed(3), parts, sessions, mb_s: rate(bytes, wall), sending_mb_s: rate(bytes, sending) })

    // Keep in this browser: from pressing it until the copy is whole and plays, then the copy is removed so the next has room.
    // A video's tile has no name on it, so the earlier ones are put in the trash and this is the only tile.
    sql(`UPDATE vault.items SET deleted_at = now() WHERE name <> '${name}' AND deleted_at IS NULL`)
    await p.reload()
    await until('unlocked', unlocked, 60_000)
    await until(`${gb} GB #${n}: alone on the timeline`, async () => await p.locator('button.tile').count() === 1, 60_000)
    await p.locator('button.tile').click()
    await until(`${gb} GB #${n}: offers to keep it`, () => choice(p, 'Keep in this browser').isVisible(), 60_000)
    const saving = Date.now()
    await choice(p, 'Keep in this browser').click()
    const ended = await until(`${gb} GB #${n}: kept, or no room`, async () => (await text()).includes('isn’t room') ? 'room'
      : (await kept(p)).files === 1 && await p.evaluate(() => document.querySelector('#film video')?.src.startsWith('blob:')) && 'kept', 4 * HOUR)
    const saved = seconds(saving)
    if (ended === 'room') {
      report({ what: 'save', gb, n, bytes, outcome: 'no room in this browser' })
      await p.keyboard.press('Escape')
      return
    }
    report({ what: 'save', gb, n, bytes, save_s: saved, save_mb_s: rate(bytes, saved) })
    await removeCopy(p)
    await p.keyboard.press('Escape')
  }

  for (const gb of sizes('THROTTLED')) await checkOnly(gb, 4)
  for (const gb of sizes('CHECK_ONLY')) await checkOnly(gb, 1)
  let n = 0
  for (const gb of sizes('SIZES')) await upAndSave(gb, ++n)
  check('every run measured', results.length > 0)
  console.table(results)
  if (!process.env.BENCH_DIR) fs.rmSync(DIR, { recursive: true, force: true })
}, 24 * HOUR)
