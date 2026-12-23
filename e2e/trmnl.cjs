// TRMNL in a browser, and a pretend display: setting one up, claiming it, what it's given each time it wakes, and what the page changes.
const { run, sql, nap, check, until, tree, tap, reach, top, status, shot, serverErrors, PORT } = require('./harness.cjs')
const path = require('path')

const AT = `http://trmnl.localhost:${PORT}`, MAC = 'AA:BB:CC:00:11:22'
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const lineup = () => JSON.parse(sql('SELECT config FROM trmnl.settings') || '{}')
const ok = p => p.click('dialog [value=ok]')
const pick = (p, what) => p.click(`#form.sheet button:has-text("${what}")`)
const wake = async (key, more = {}) => (await fetch(`${AT}/api/display`, { headers: { 'Access-Token': key, ID: MAC, 'FW-Version': '1.5.0', 'Battery-Voltage': '3.9', RSSI: '-65', Width: '800', Height: '480', ...more } })).json()
// A 1-bit PNG and its size.
const picture = async url => {
  const r = await fetch(url.replace(/^https?:\/\/[^/]+/, AT)), b = Buffer.from(await r.arrayBuffer())
  return { ok: r.status === 200 && b.subarray(1, 4).toString() === 'PNG', wide: b.readUInt32BE(16), high: b.readUInt32BE(20), bits: b[24] }
}

run(async person => {
  sql('TRUNCATE trmnl.devices, trmnl.settings')
  const stranger = await person('trmnl', `cy${Date.now()}@example.com`)
  await until("someone who isn't family is turned away", () => stranger.url() === `http://auth.localhost:${PORT}/ask?app=trmnl`)

  const p = await person('trmnl', 'admin@example.com')
  await until('no display yet', has(p, 'The display', 'No display has checked in yet', 'Family glance', 'Any time'))
  await until('every screen as it draws it', () => p.evaluate(() => { const all = [...document.querySelectorAll('#native img')]; return all.length === 5 && all.every(i => i.naturalWidth === 800 && i.naturalHeight === 480) }))
  await reach(p, 'Show now', true, false)
  await until('each sits above its own button as the page scrolls', () => p.evaluate(() => {
    const button = [...document.querySelectorAll('#access *')].find(e => (e.getAttribute('aria-label') ?? e.textContent) === 'Show now').getBoundingClientRect()
    return [...document.querySelectorAll('#native img')].some(i => { const gap = button.top - i.getBoundingClientRect().bottom; return gap > 0 && gap < 40 })
  }))
  await shot(p, 'trmnl-screens')
  await top(p)

  const setup = await (await fetch(`${AT}/api/setup`, { headers: { ID: MAC, 'FW-Version': '1.5.0', Model: 'og' } })).json()
  check('a display gets a key and a code', setup.status === 200 && setup.api_key && /^\w{6}$/.test(setup.friendly_id), setup)
  const shown = await picture(setup.image_url)
  check('and a picture it can draw', shown.ok && shown.wide === 800 && shown.high === 480 && shown.bits === 1, shown)
  const first = await wake(setup.api_key)
  check('until it is claimed it shows its code', first.status === 0 && (await picture(first.image_url)).ok && sql('SELECT showing FROM trmnl.devices') === 'claim', first)
  check('the same picture has the same name', (await wake(setup.api_key)).filename === first.filename)
  check('a key nobody has starts it over', (await wake('nonsense')).reset_firmware === true)
  check('nor may just anyone write in the log', (await fetch(`${AT}/api/log`, { method: 'POST', body: '{}' })).status === 401)
  check('a page still has its own settings there', (await p.api('GET', '/api/display')).status() === 200)
  check('nothing for the signed out', (await fetch(`${AT}/api/state`)).status === 401)

  await p.reload()
  await until('the page has it', has(p, `New display with code ${setup.friendly_id}`))
  await p.locator('#actions button', { hasText: 'Claim a display' }).click()
  await p.fill('dialog input', 'nope99'); await ok(p)
  await until('a wrong code says so', has(p, 'No display is showing that code'))
  await p.locator('#actions button', { hasText: 'Claim a display' }).click()
  await p.fill('dialog input', ` ${setup.friendly_id.toLowerCase()} `); await ok(p)
  await until('claimed, however the code is typed', has(p, `TRMNL ${setup.friendly_id}`, 'good Wi-Fi', 'firmware 1.5.0'))

  const next = await wake(setup.api_key)
  check('then the rotation', next.filename !== first.filename && next.refresh_rate === 900, next)
  const seen = sql('SELECT showing FROM trmnl.devices')
  await wake(setup.api_key)
  check('one after another', sql('SELECT showing FROM trmnl.devices') !== seen, seen)
  await shot(p, 'trmnl')

  await tap(p, 'Next bus')
  await until('a screen left out', async () => lineup().playlist?.find(s => s.screen === 'bus').on === false)
  const change = i => p.evaluate(n => [...document.querySelectorAll('#access *')].filter(e => !e.children.length && (e.getAttribute('aria-label') ?? '') + e.textContent === 'Change')[n].click(), i)
  await change(2); await pick(p, 'Move it up')
  await until('moved up', () => lineup().playlist[1].screen === 'groceries')
  await change(1); await pick(p, 'Change when it shows')
  await until('asks when', () => p.isVisible('dialog .some'))
  await p.selectOption('dialog select >> nth=0', '6 AM'); await p.selectOption('dialog select >> nth=1', '10 PM')
  await p.uncheck('dialog input[value=Sat]'); await p.uncheck('dialog input[value=Sun]')
  await shot(p, 'trmnl-when')
  await ok(p)
  await until('its hours and days', async () => { const s = lineup().playlist[1]; return s.from === 6 && s.until === 22 && s.days.join('') === '12345' && await has(p, 'Weekdays, 6 AM to 10 PM')() })
  await reach(p, 'Every ')
  await pick(p, 'Every hour')
  await until('wakes hourly', () => lineup().refreshMinutes === 60)
  check('and the display hears', (await wake(setup.api_key)).refresh_rate === 3600)
  await reach(p, 'Buses from'); await p.selectOption('dialog select >> nth=2', 'Nowhere else'); await ok(p)
  await until('one way only', () => (lineup().busAlsoTo ?? '') === '')

  await reach(p, 'Show now'); await pick(p, 'Until I change it')
  await until('pinned', has(p, 'Showing Family glance until you change it'))
  await wake(setup.api_key); await wake(setup.api_key)
  check('stays on it', sql('SELECT showing FROM trmnl.devices') === 'glance')
  await top(p); await tap(p, 'Back to the rotation')
  await until('let go', async () => !lineup().pin && !(await tree(p)).includes('until you change it'))

  await p.locator('#actions button', { hasText: 'Send a message' }).click()
  await p.fill('dialog textarea', 'Back at six'); await p.setInputFiles('dialog input[type=file]', path.join(__dirname, '../web/apps/dance/icon-512.png')); await ok(p)
  await until('a message with a photo', has(p, '“Back at six” with a photo', 'From Admin', 'Showing Message until you change it'))
  check('its photo is ready to draw', Number(sql("SELECT count(*) FROM trmnl.settings WHERE message_photo IS NOT NULL")) === 1)
  const said = await wake(setup.api_key)
  check('and it is up', sql('SELECT showing FROM trmnl.devices') === 'message' && (await picture(said.image_url)).ok)
  await nap(500); await shot(p, 'trmnl-message')
  await tap(p, 'Take it down')
  await until('down again', () => !lineup().message && !lineup().pin)

  await reach(p, 'Connect a calendar'); await p.fill('dialog input', 'http://example.com/x.ics'); await ok(p)
  await until('only a private address will do', has(p, 'It starts with https://'))
  await reach(p, 'Connect a calendar'); await p.fill('dialog input', 'https://127.0.0.1:1/secret-part.ics'); await ok(p)
  await until('one without a calendar says so', has(p, "didn't answer with a calendar"))
  check('its address is not in the log', !serverErrors().join().includes('secret-part') && !(await tree(p)).includes('secret-part'))

  await top(p); await tap(p, 'Forget'); await ok(p)
  await until('forgotten', has(p, 'No display has checked in yet'))
  check('and it starts over', (await wake(setup.api_key)).reset_firmware === true)
  await until('all sent', async () => await status(p) === '')
  // The refusals above are answers, which the browser also logs.
  check('nothing went wrong', serverErrors().length === 0 && p.log.every(l => /status of 40[04]/.test(l)), [serverErrors(), p.log])
})
