// Run against the sibling Scala `sbt host/stage` build. Only a fresh local DB.
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright')
const { spawn, execFileSync } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const assert = require('node:assert/strict')
const path = require('node:path')
const db = `stage_reference_${process.pid}`
const host = path.resolve(__dirname, '../../billding-software/target/out/jvm/scala-3.9.0/host/universal/stage/bin/host')
const site = 'http://dance.localhost:8186'
const stage = { half_width: 7, half_depth: 5, wing: 2 }
const teams = { B: [12], A: [7, 2] }
const spots = { 2: [-9, 0], 7: [0, 1.5], 12: [2, -3] }
const end = { ...spots, 7: [2, 0] }
const upload = { stage, teams, formations: [{ name: 'Upload', hold: 3, transition: 0, dancers: spots, note: 'Keep' }] }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [
  { id: 'last', at: 8, name: 'Finish' }, { id: 'first', at: 0, name: 'Start' }
] }
const blocking = { stage, teams, names: { 7: 'Sky' }, sections: {
  first: { spots, subs: [{ at: 4, spots: end }, { at: 16, spots }] },
  last: { spots, counts: 8 }
} }

module.exports = { upload, sheet, blocking }

async function reference() {
  const local = ['-h', '127.0.0.1', '-p', '5432', db]
  execFileSync('createdb', local)
  const server = spawn(host, [], { cwd: '/', env: {
    PATH: process.env.PATH, HOME: process.env.HOME, JAVA_HOME: process.env.JAVA_HOME ?? '',
    PORT: '8186', DB_NAME: db, DB_USER: process.env.USER, AUTH_DEV_LOGIN: 'true',
    AUTH_ADMIN_EMAILS: 'admin@example.com', AUTH_SIGNING_KEY: randomBytes(32).toString('base64')
  } })
  let log = '', browser
  for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { log = (log + data).slice(-2000) })
  try {
    browser = await chromium.launch()
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(8000)
    const deadline = Date.now() + 45000
    while (!await fetch('http://127.0.0.1:8186/__health').then(r => r.ok, () => false)) {
      if (server.exitCode !== null || Date.now() > deadline) throw Error('Scala host unavailable')
      await new Promise(resolve => setTimeout(resolve, 300))
    }
    await page.goto(site + '/auth/signin')
    await page.fill('form[action="/dev-login"] input[name=email]', 'admin@example.com')
    await page.click('form[action="/dev-login"] button')
    await page.waitForURL(site + '/**')
    const endpoint = site + '/api/stage/uprising'
    const read = async () => {
      const res = await page.request.get(endpoint)
      assert.equal(res.status(), 200)
      return res.json()
    }
    const seed = (table, data) => execFileSync('psql', [...local, '-X', '-v', 'ON_ERROR_STOP=1', '-c',
      `INSERT INTO dance.${table}(piece,body,updated_by) VALUES ('uprising','${JSON.stringify(data)}','admin@example.com')`])
    seed('stage_plans', upload)
    seed('stage_blocking', blocking)
    assert.equal((await read()).plan.formations[0].note, 'Keep')
    seed('cue_sheets', sheet)
    const result = await read()
    assert.equal(result.canEdit, true)
    assert.deepEqual(result.plan.formations.map(f => [f.name, f.hold, f.transition]),
      [['Start', 2, 1], ['Start', 5, 4], ['Finish', 0, 0]])
    assert.equal(result.plan.names['7'], 'Sky')
    assert.equal(result.blocking.sections.first.subs.length, 2)
    const dancer = await browser.newPage()
    assert.notEqual((await dancer.request.get(endpoint)).status(), 200)
    await dancer.goto(site + '/auth/signin')
    await dancer.fill('form[action="/dev-login"] input[name=email]', 'viewer@example.com')
    await dancer.click('form[action="/dev-login"] button')
    await dancer.waitForURL(site + '/**')
    assert.equal((await (await dancer.request.get(endpoint)).json()).canEdit, false)
    const write = { data: { spots: end, counts: 4 }, headers: { Origin: site } }
    assert.equal((await dancer.request.put(endpoint + '/sections/last', write)).status(), 403)
    assert.equal((await page.request.put(endpoint + '/sections/last', write)).status(), 200)
    const changed = await read()
    assert.deepEqual(changed.blocking.sections.first, result.blocking.sections.first)
    assert.deepEqual(changed.blocking.sections.last.spots, end)
    console.log('Scala: upload fallback, cue precedence, timing, names and retained out-of-range sub verified')
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'scala-home.png') })
  } catch (e) {
    console.error(log)
    throw e
  } finally {
    await browser?.close()
    server.kill()
    execFileSync('dropdb', ['--force', ...local])
  }
}
if (require.main === module) reference().catch(e => { console.error(e); process.exitCode = 1 })
