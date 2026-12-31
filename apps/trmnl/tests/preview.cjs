// The blood-web TRMNL page (BLOOD_WEB_PLAN.md, TRMNL), served by the real server beside the canvas page, on a database of its own, with a
// pretend display: the same promises as e2e/trmnl.cjs, read from the page itself, then the keyboard, the device keeping the settings,
// changes made with the server gone waiting and then sent, who may see it, signing out, and that it never touches the canvas page's files.
//   node apps/trmnl/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/trmnl/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, SWITCHED, words, has, press, moved } = require('../../../e2e/next.cjs')('trmnl')
const { run, up, down, sql, check, until, shot, ready, tap, tree, serverErrors, PORT } = require('../../../e2e/harness.cjs')
const path = require('path')

const AT = `http://trmnl.localhost:${PORT}`, MAC = 'AA:BB:CC:00:11:22'
const lineup = () => JSON.parse(sql('SELECT config FROM trmnl.settings') || '{}')
const wake = async (key, more = {}) => (await fetch(`${AT}/api/display`, { headers: { 'Access-Token': key, ID: MAC, 'FW-Version': '1.5.0', 'Battery-Voltage': '3.9', RSSI: '-65', Width: '800', Height: '480', ...more } })).json()
// A 1-bit PNG and its size.
const picture = async url => {
  const r = await fetch(url.replace(/^https?:\/\/[^/]+/, AT)), b = Buffer.from(await r.arrayBuffer())
  return { ok: r.status === 200 && b.subarray(1, 4).toString() === 'PNG', wide: b.readUInt32BE(16), high: b.readUInt32BE(20), bits: b[24] }
}
// The sheet or form that's open over the page, and what's chosen from it.
const sheet = p => p.getByRole('dialog')
const pick = (p, name) => sheet(p).getByRole('button', { name, exact: true }).click()
const open = p => p.locator('.sheet').count().then(n => n > 0)

run(async person => {
  sql('TRUNCATE trmnl.devices, trmnl.settings')

  // Nobody signed in: the page says so, links to signing in and back, and the API tells nobody anything.
  const out = await person('trmnl', '', HOME)
  await until('signed out', has(out, 'Sign in to pick what the display shows.'))
  check('sign in comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  check('nothing for the signed out', (await fetch(`${AT}/api/state`)).status === 401)

  // Someone who isn't family is sent to ask, as on every page (web/bar.js), and the server tells them nothing.
  // (Following that redirect mid-load is a page error in Playwright's WebKit, so this reads what drives it.)
  const cy = await person('trmnl', `cy${Date.now()}@example.com`, '/api/me')
  check("someone who isn't family is sent to ask", (await (await cy.request.get(`${AT}/api/apps`)).json()).ask.endsWith('/ask?app=trmnl'))
  check('and the settings are only for the family', (await cy.request.get(`${AT}/api/state`)).status() === 403)

  const p = await person('trmnl', 'admin@example.com', HOME)
  const fetched = []
  p.on('request', q => fetched.push(new URL(q.url()).pathname))
  await until('no display yet', has(p, 'The display', 'No display has checked in yet', 'Family glance', 'Any time'))
  check('a heading, then one for each part', await p.getByRole('heading', { level: 1 }).textContent() === 'The display' &&
    JSON.stringify(await p.getByRole('heading', { level: 2 }).allTextContents()) === '["Rotation","Settings","Family glance","Screens"]')
  await until('every screen as it draws it', () => p.evaluate(() => { const all = [...document.querySelectorAll('figure img')]; return all.length === 6 && all.every(i => i.complete && i.naturalWidth === 800 && i.naturalHeight === 480) }))
  check('each said to a screen reader', await p.getByRole('img', { name: 'Next bus: The next few buses from your stop, each way' }).isVisible())
  const gaps = await p.evaluate(() => [...document.querySelectorAll('figure')].map(f => f.querySelector('button').getBoundingClientRect().top - f.querySelector('img').getBoundingClientRect().bottom))
  check('each sits above its own button', gaps.length === 6 && gaps.every(g => g > 0 && g < 40), gaps)
  await shot(p, 'trmnl-preview-empty')

  const setup = await (await fetch(`${AT}/api/setup`, { headers: { ID: MAC, 'FW-Version': '1.5.0', Model: 'og' } })).json()
  check('a display gets a key and a code', setup.status === 200 && setup.api_key && /^\w{6}$/.test(setup.friendly_id), setup)
  const shown = await picture(setup.image_url)
  check('and a picture it can draw', shown.ok && shown.wide === 800 && shown.high === 480 && shown.bits === 1, shown)
  const first = await wake(setup.api_key)
  check('until it is claimed it shows its code', first.status === 0 && (await picture(first.image_url)).ok && sql('SELECT showing FROM trmnl.devices') === 'claim', first)
  check('a key nobody has starts it over', (await wake('nonsense')).reset_firmware === true)
  check('a page still has its own settings there', (await p.api('GET', '/api/display')).status() === 200)

  // Claiming it, from the bar: a wrong code is said in the form, and the right one however it's typed.
  await p.reload()
  await until('the page has it', has(p, `New display with code ${setup.friendly_id}`))
  await press(p, 'Claim a display')
  await until('a form for the code', () => open(p))
  check('the keyboard is in it', await p.evaluate(() => document.activeElement?.closest('.sheet') !== null && document.activeElement.name === 'code'))
  check('and the page behind is out of reach', await p.evaluate(() => document.querySelector('main').inert))
  await p.getByLabel('Code on the display').fill('nope99'); await pick(p, 'Claim')
  await until('a wrong code says so', has(p, 'No display is showing that code'))
  check('and the form stays to try again', await open(p))
  await p.getByLabel('Code on the display').fill(` ${setup.friendly_id.toLowerCase()} `); await p.keyboard.press('Enter')
  await until('claimed, however the code is typed', has(p, `TRMNL ${setup.friendly_id}`, 'good Wi-Fi', 'firmware 1.5.0', 'Claimed. It shows your screens when it next wakes'))
  check('and the form is gone', !(await open(p)))
  check('said where a screen reader hears it', await p.getByRole('status').filter({ hasText: 'Claimed.' }).count() === 1)
  await until('said for a moment', async () => !(await words(p)).includes('Claimed. It shows'), 8000)

  const next = await wake(setup.api_key)
  check('then the rotation', next.filename !== first.filename && next.refresh_rate === 900, next)
  const seen = sql('SELECT showing FROM trmnl.devices')
  await wake(setup.api_key)
  check('one after another', sql('SELECT showing FROM trmnl.devices') !== seen, seen)
  await p.reload()
  await until('it says what it shows', has(p, `TRMNL ${setup.friendly_id}`, 'Showing'))
  await shot(p, 'trmnl-preview')

  // The rotation.
  await p.getByRole('checkbox', { name: 'Next bus' }).click()
  await until('a screen left out', async () => lineup().playlist?.find(s => s.screen === 'bus').on === false)
  check('and ticked off on the page', !(await p.getByRole('checkbox', { name: 'Next bus' }).isChecked()))
  await press(p, 'Change Groceries'); await pick(p, 'Move it up')
  await until('canvas up', () => lineup().playlist[1].screen === 'groceries')
  await press(p, 'Change Groceries'); await pick(p, 'Change when it shows')
  await until('asks when', () => sheet(p).getByRole('group', { name: 'Days' }).isVisible())
  await p.getByLabel('From').selectOption('6 AM'); await p.getByLabel('Until').selectOption('10 PM')
  await p.getByRole('checkbox', { name: 'Sat' }).uncheck(); await p.getByRole('checkbox', { name: 'Sun' }).uncheck()
  await shot(p, 'trmnl-preview-when')
  await pick(p, 'Save')
  await until('its hours and days', async () => { const s = lineup().playlist[1]; return s.from === 6 && s.until === 22 && s.days.join('') === '12345' && await has(p, 'Weekdays, 6 AM to 10 PM')() })
  await press(p, 'Change Family glance')
  check('the first has nowhere to go up', JSON.stringify(await sheet(p).getByRole('button').allTextContents()) === '["Change when it shows","Move it down","Cancel"]')
  await p.keyboard.press('Escape')
  await until('Escape shuts it', async () => !(await open(p)))

  // The settings.
  await p.getByRole('button', { name: /^Every 15 minutes/ }).click()
  check('the one it is now is marked', await sheet(p).locator('[aria-current=true]').textContent() === 'Every 15 minutes')
  await pick(p, 'Every hour')
  await until('wakes hourly', () => lineup().refreshMinutes === 60)
  check('and the display hears', (await wake(setup.api_key)).refresh_rate === 3600)
  await p.getByRole('button', { name: /^Buses from/ }).click()
  await p.getByLabel('And to, usually the other way').selectOption('Nowhere else'); await pick(p, 'Save')
  await until('one way only', () => (lineup().busAlsoTo ?? '') === '')
  await p.getByRole('button', { name: /^Pressing|^Go back a screen/ }).click(); await pick(p, 'Nothing')
  await until('the button does nothing twice', () => lineup().button === 'none')

  // Showing one now, and letting it go.
  await press(p, 'Show Family glance now'); await pick(p, 'Until I change it')
  await until('pinned', has(p, 'Showing Family glance until you change it', 'It shows when the display next wakes'))
  await wake(setup.api_key); await wake(setup.api_key)
  check('stays on it', sql('SELECT showing FROM trmnl.devices') === 'glance')
  await press(p, 'Back to the rotation')
  await until('let go', async () => !lineup().pin && !(await words(p)).includes('until you change it'))
  check('Hali can be pinned too', (await p.api('POST', '/api/show', { screen: 'hali', mode: 'pin' })).status() === 200)
  const hali = await wake(setup.api_key)
  check("and shows Hali's code", sql('SELECT showing FROM trmnl.devices') === 'hali' && (await picture(hali.image_url)).ok)
  const pair = await fetch(`${AT}/pair`, { redirect: 'manual' })
  check("whose code goes on to Hali, for anyone", pair.status >= 301 && pair.status <= 308 && /^http:\/\/hali\./.test(pair.headers.get('location')), pair.headers.get('location'))
  check('until it is let go', (await p.api('DELETE', '/api/show')).status() === 200 && !lineup().pin)

  // The glance's quarters.
  await p.getByRole('button', { name: /^Lunch/ }).click(); await pick(p, 'A saying')
  await until('a quarter of the glance can show a saying instead of lunch', () => lineup().corners?.[0] === 'saying')
  check('and the others stay as they were', JSON.stringify(lineup().corners.slice(1)) === '["dance","buses","hali"]')
  check('which the display draws', (await p.api('GET', '/api/preview/glance.png')).status() === 200)
  check('but nothing it cannot show', (await p.api('PUT', '/api/config', { ...lineup(), corners: ['saying:nope!', 'dance', 'buses', 'groceries'] })).status() === 400)
  await until('the pictures are drawn again from the new settings', () => p.evaluate(() => [...document.querySelectorAll('figure img')].every(i => !i.src.endsWith('v=1') && i.complete && i.naturalWidth === 800)))

  // A message, with a photo made small on the page.
  await press(p, 'Send a message')
  await sheet(p).getByRole('button', { name: 'Send' }).click()
  await until('it needs words or a photo', has(p, 'Write something or pick a photo.'))
  await p.getByLabel('Message', { exact: true }).fill('Back at six'); await p.getByLabel('Photo', { exact: true }).setInputFiles(path.join(__dirname, '../../../web/apps/dance/icon-512.png')); await pick(p, 'Send')
  await until('a message with a photo', has(p, '“Back at six” with a photo', 'From Admin', 'Showing Message until you change it'))
  check('its photo is ready to draw', Number(sql('SELECT count(*) FROM trmnl.settings WHERE message_photo IS NOT NULL')) === 1)
  const said = await wake(setup.api_key)
  check('and it is up', sql('SELECT showing FROM trmnl.devices') === 'message' && (await picture(said.image_url)).ok)
  await shot(p, 'trmnl-preview-message')
  await press(p, 'Take it down')
  await until('down again', () => !lineup().message && !lineup().pin)

  // The calendar: its address is checked by the server, and never shown or logged.
  await p.getByRole('button', { name: /^Connect a calendar/ }).click(); await p.getByLabel('Secret iCal address').fill('http://example.com/x.ics'); await pick(p, 'Connect')
  await until('only a private address will do', has(p, 'It starts with https://'))
  await p.getByLabel('Secret iCal address').fill('https://127.0.0.1:1/secret-part.ics'); await pick(p, 'Connect')
  await until('one without a calendar says so', has(p, "didn't answer with a calendar"))
  check('its address is not in the log', !serverErrors().join().includes('secret-part'))
  await pick(p, 'Cancel')
  check('nor on the page', !(await words(p)).includes('secret-part'))

  // Kept on the device: with the server gone, it opens with the settings it last saw.
  await ready(p)
  await p.reload()
  await until('again, through the worker', has(p, `TRMNL ${setup.friendly_id}`))
  await until('the worker kept the settings', () => p.evaluate(async () => !!(await (await caches.open('trmnl-next-data')).match('/api/state'))))
  check('the canvas page and this one keep their own caches', (await p.evaluate(() => caches.keys())).every(k => k.startsWith('trmnl-next-') || k.startsWith('release-')))
  await down()
  await p.reload()
  await until('opens with the server gone', has(p, `TRMNL ${setup.friendly_id}`, 'Weekdays, 6 AM to 10 PM', 'No connection'))
  await shot(p, 'trmnl-preview-offline')

  // A change made with the server gone waits on the device, as made, through a reload, and is sent when the server is back.
  const groceries = () => lineup().playlist.find(s => s.screen === 'groceries').on
  await p.getByRole('checkbox', { name: 'Groceries' }).click()
  await until('a change with the server gone waits', has(p, 'Offline · 1 waiting to save'))
  check('and stays as made', !(await p.getByRole('checkbox', { name: 'Groceries' }).isChecked()) && groceries())

  // Show now needs a connection. Check the pin after the queue drains, before a message could replace it.
  await press(p, 'Show Fun now'); await pick(p, 'For an hour')
  await until('showing one now says it needs a connection', has(p, "No connection, so that wasn't changed"))
  await shot(p, 'trmnl-preview-show-offline')
  await pick(p, 'Cancel')
  await p.reload()
  await until('it survives a reload', async () => (await has(p, '1 waiting to save')()) && !(await p.getByRole('checkbox', { name: 'Groceries' }).isChecked()))
  await shot(p, 'trmnl-preview-waiting')
  await up()
  await until('sent when the server is back', () => !groceries(), 8000)
  await until('and nothing waits', async () => !(await words(p)).includes('waiting to save') && !(await words(p)).includes('No connection'), 8000)
  check('the server has it once, as made', !(await p.getByRole('checkbox', { name: 'Groceries' }).isChecked()))
  check('Show now was not replayed on reconnect', !lineup().pin)

  // A text message waits on the device through a reload, then goes up on the display.
  await down()
  await press(p, 'Send a message')
  await p.getByLabel('Message', { exact: true }).fill('Back by nine')
  await pick(p, 'Send')
  await until('a message with the server gone waits', has(p, 'Offline · 1 waiting to save', '“Back by nine”'))
  check('the server has no message yet', !lineup().message)
  await p.reload()
  await until('it survives a reload too', has(p, '1 waiting to save', '“Back by nine”'))
  await shot(p, 'trmnl-preview-message-waiting')
  await up()
  await until('the message is sent when the server is back', () => lineup().message?.text === 'Back by nine', 8000)
  await until('and nothing waits', async () => !(await words(p)).includes('waiting to save') && !(await words(p)).includes('No connection'), 8000)
  await until('the page shows the sender', has(p, '“Back by nine”', 'From Admin', 'Showing Message until you change it'))
  await press(p, 'Take it down')
  await until('down once more', () => !lineup().message && !lineup().pin)

  // Coming across from the canvas page (BLOOD_WEB_TASKS.md, C6): on a device where this page has kept nothing yet, a change made in the
  // canvas page with the server gone shows here as made, still with no server, and waits; the worker sends it once the server is back,
  // and only once; the canvas page's copy and outbox are gone, and the rest of its keys stay.
  const canvas = await person('trmnl', 'admin@example.com', HOME)
  await until('on another device', has(canvas, `TRMNL ${setup.friendly_id}`))
  await ready(canvas)
  await canvas.evaluate(() => caches.delete('trmnl-next-data'))
  await canvas.goto(canvas.site + (SWITCHED ? '/old/' : ''))
  await ready(canvas)
  const canvasKeys = () => canvas.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('trmnl.')).sort())
  await until('the canvas page kept the settings', async () => (await canvasKeys()).includes('trmnl.kept.state'))
  await down()
  await tap(canvas, 'Groceries')
  const outbox = () => canvas.evaluate(() => JSON.parse(localStorage.getItem('trmnl.outbox') ?? '[]'))
  await until('a change in the canvas page waits there', async () => (await outbox()).some(w => w.method === 'PUT' && w.path === '/api/config'))
  const before = await canvasKeys(), [made] = await outbox()
  check('the server has it not yet', !groceries())
  await canvas.goto(`${canvas.site}${HOME}`)
  await until('opened here with no server, the change is there, and waiting', async () =>
    (await has(canvas, `TRMNL ${setup.friendly_id}`, '1 waiting to save')()) && await canvas.getByRole('checkbox', { name: 'Groceries' }).isChecked())
  await shot(canvas, 'trmnl-preview-carried')
  const after = await canvasKeys()
  check("the canvas page's copy and outbox are gone, and only those", after.join() === before.filter(k => k !== 'trmnl.kept.state' && k !== 'trmnl.outbox').join(), { before, after })
  const queue = await canvas.evaluate(() => new Promise(ok => {
    const r = indexedDB.open('trmnl-next-outbox')
    r.onsuccess = () => { const all = r.result.transaction('queue').objectStore('queue').getAll(); all.onsuccess = () => { r.result.close(); ok(all.result) } }
  }))
  check("the worker holds it, under the canvas page's id", queue.length === 1 && queue[0].op === made.id && queue[0].body === made.body && queue[0].at === made.at, queue)
  await up()
  await until('sent when the server is back', () => groceries(), 8000)
  await until('and nothing waits here', async () => !(await words(canvas)).includes('waiting to save'), 8000)
  const saved = sql('SELECT updated_at FROM trmnl.settings')
  // The canvas page, online again, has nothing left to send, nor has a reload here.
  await canvas.goto(canvas.site + (SWITCHED ? '/old/' : ''))
  await until('the canvas page opens again', () => tree(canvas).then(t => t.includes('Groceries')))
  await new Promise(r => setTimeout(r, 2500))
  await canvas.goto(`${canvas.site}${HOME}`)
  await until('and so does this one', async () => (await has(canvas, `TRMNL ${setup.friendly_id}`)()) && await canvas.getByRole('checkbox', { name: 'Groceries' }).isChecked())
  await new Promise(r => setTimeout(r, 2500))
  check('the server had it exactly once', sql('SELECT updated_at FROM trmnl.settings') === saved && groceries())
  await canvas.close()

  // A change still waiting when someone signs out is dropped with everything else kept, so it's never sent as them.
  await down()
  const fun = () => lineup().playlist.find(s => s.screen === 'fun').on
  await p.getByRole('checkbox', { name: 'Fun' }).click()
  await until('another waits', has(p, '1 waiting to save'))
  const warned = new Promise(r => p.once('dialog', async d => { r(d.message()); await d.accept() }))
  await p.getByRole('button', { name: 'Account' }).click()
  await p.click('#account >> text=Sign out')
  check('warns before losing the change, and goes on when told to', (await warned).includes("1 change hasn't been saved"))
  // Signing out needs the server, which is gone; what the page kept is dropped first, then it goes to sign out, and can't. (Chromium
  // leaves for its error page; WebKit stays where it was.)
  await until('it drops what waited, and tries to sign out', async () => !p.url().endsWith(HOME) ||
    await p.evaluate(async () => !(await indexedDB.databases()).some(d => d.name === 'trmnl-next-outbox')).catch(() => false), 8000)
  await up()
  await p.goto(`${p.site}${HOME}`)
  await until('back, still signed in, as signing out never reached the server', has(p, `TRMNL ${setup.friendly_id}`))
  await new Promise(r => setTimeout(r, 2500))
  check('and the dropped change was never sent', fun() && await p.getByRole('checkbox', { name: 'Fun' }).isChecked() && !(await words(p)).includes('waiting to save'))

  // Forgetting it, after asking.
  await press(p, `Forget TRMNL ${setup.friendly_id}`)
  await until('asks first', has(p, `Forget TRMNL ${setup.friendly_id}?`))
  await pick(p, 'Forget it')
  await until('forgotten', has(p, 'No display has checked in yet', 'Forgotten'))
  check('and it starts over', (await wake(setup.api_key)).reset_firmware === true)
  check('nothing of the canvas page was fetched', !fetched.some(f => /(client|surface)\.wasm$|\/page\.js$/.test(f)), fetched.filter(f => /wasm|page\.js/.test(f)))
  if (SWITCHED) await moved(p)

  // The menu every app shares, and signing out forgets what the worker kept, so the next person on this device sees nothing of it.
  await p.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => p.isVisible('#account >> text=Sign out'))
  check('all apps are a step away', await p.isVisible('#account >> text=All apps'))
  await p.click('#account >> text=Sign out')
  await until('signed out', () => p.evaluate(() => location.hostname.startsWith('auth.') || location.pathname === '/'))
  await p.goto(`${p.site}${HOME}`)
  await until('asks to sign in', has(p, 'Sign in to pick what the display shows.'))
  const left = await p.evaluate(() => caches.keys())
  check('nothing kept from before signing out', !left.includes('trmnl-next-data'), left)
  await down()
  await p.reload()
  await until("offline, still nothing", has(p, "No connection, and the display's settings aren't on this device yet."))
  check('no server errors', serverErrors().length === 0, serverErrors())
  // The refusals above are answers, which the browser also logs, as is the connection going (the shared menu says so twice, and the
  // canvas page signing out lands on says so as the server stops).
  const odd = p.log.filter(l => !/status of 40[04]|Failed to load resource|ERR_CONNECTION_REFUSED|Could not connect|bar-apps|"stage":"fetch-|sw\.js load failed|network/i.test(l))
  check('nothing else went wrong on the page', odd.length === 0, odd)
})
