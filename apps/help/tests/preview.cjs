// The blood-web Help (BLOOD_WEB_PLAN.md, Help), served by the real server beside the canvas page, on a database of its own: the page's
// promises from e2e/help.cjs (checking in, cards, friends, a PDF, the daily check-in, an old copy refused, nobody else's), then signing in
// and out, who may see it, that nothing is kept on the device, and the shared menu. What the server alone promises (sending reminders,
// records it can't read) stays in e2e/help.cjs, which this doesn't change.
//   node apps/help/build.mjs && PLAYWRIGHT=… node apps/help/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const crypto = require('crypto')
const { HOME, BUILT, words, has, press, moved } = require('../../../e2e/next.cjs')('help')
const { run, up, down, sql, check, until, shot, serverErrors, pushAt, HELP_DATA_KEY, PORT } = require('../../../e2e/harness.cjs')

const ME = 'ana@example.com', KEY = Buffer.from(HELP_DATA_KEY, 'base64'), DAY = 86_400_000
const open = (label, hex) => {
  const b = Buffer.from(hex, 'hex'), d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12))
  d.setAAD(Buffer.from(label)); d.setAuthTag(b.subarray(-16))
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()])
}
const seal = (label, text) => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv)
  c.setAAD(Buffer.from(label))
  return Buffer.concat([iv, c.update(text), c.final(), c.getAuthTag()]).toString('hex')
}
const kept = (who = ME) => JSON.parse(open(`profile:${who}`, sql(`SELECT encode(content, 'hex') FROM help.people WHERE owner = '${who}'`)))
const endpointOf = (who = ME) => { const hex = sql(`SELECT encode(endpoint, 'hex') FROM help.people WHERE owner = '${who}'`); return hex && open(`push:${who}`, hex).toString() }
const dueIn = (who = ME) => Number(sql(`SELECT extract(epoch FROM next_prompt) * 1000 FROM help.people WHERE owner = '${who}'`)) - Date.now()

const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), jwk = pair.publicKey.export({ format: 'jwk' })
const HELP_KEY = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')])
const PHONE = '/help-phone'
// A browser that can be notified: subscribing gives the test push service's address, and keeps what it was asked and through which
// worker.
const notifiable = endpoint => {
  window.PushManager ??= class {}
  navigator.serviceWorker.getRegistration = async scope => (window.askedOf = scope, { pushManager: {
    subscribe: async o => { window.subscribedWith = o; return { endpoint } },
    getSubscription: async () => null,
  } })
}

// A real PDF of one page, a paragraph to a line, written here: a second browser to print one takes longer to start and stop than a
// step may when the machine is busy.
const paper = paragraphs => {
  const text = paragraphs.map((l, i) => `BT /F1 ${i ? 11 : 24} Tf 72 ${760 - 60 * i} Td (${l.replace(/[\\()]/g, '\\$&')}) Tj ET`).join('\n')
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`]
  let out = '%PDF-1.4\n'
  const at = objects.map((o, i) => { const here = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return here })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`
  return Buffer.from(`${out}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
}

const ok = p => p.click('dialog [type=submit]')
const go = (p, label) => p.locator('nav.actions button', { hasText: label }).click()
const tile = (p, n) => p.locator('.tiles button').nth(n).click()
const button = (p, name) => p.getByRole('button', { name })

run(async person => {
  sql(`DELETE FROM help.push_key; INSERT INTO help.push_key (singleton, public_key, private_key) VALUES (true, '\\x${HELP_KEY.toString('hex')}', '\\x${seal('vapid', pair.privateKey.export({ type: 'pkcs8', format: 'der' }))}')`)
  sql(`DELETE FROM help.people WHERE owner LIKE '%@example.com'; DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com'; INSERT INTO auth.grants (email, target, granted_by) VALUES ('fam@example.com', 'group:family', 'test'), ('ben@example.com', 'app:help', 'test')`)
  const site = `http://help.localhost:${PORT}`

  // Nobody signed in: the page says so and links to signing in and back, and the API tells nobody anything.
  const out = await person('help', '', HOME)
  await until('signed out', has(out, 'Sign in to open your own.'))
  check('sign in comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  check('nothing for the signed out', (await fetch(`${site}/api/help`)).status === 401)

  // Someone Help hasn't let in (family alone) is sent to ask, as on every page (web/bar.js), and the server tells them nothing.
  // (Following that redirect mid-load is a page error in Playwright's WebKit, so this reads what drives it.)
  const fam = await person('help', 'fam@example.com', '/api/me')
  check('the menu sends them to ask', (await (await fam.request.get(`${site}/api/apps`)).json()).ask.includes('/ask?app=help&who='))
  check('Help is only for people let in', (await fam.request.get(`${site}/api/help`)).status() === 403)

  const p = await person('help', ME, HOME)
  await until('the first question', has(p, 'Call a friend', 'Create', 'History'))
  await until('a record of their own', () => kept().library.branches.length === 4)
  check('sealed', !sql(`SELECT encode(content, 'escape') FROM help.people WHERE owner = '${ME}'`).includes('library'))
  check('a question to answer, and the feelings to pick from', await p.getByRole('heading', { level: 1 }).count() === 1 && await p.getByRole('group', { name: 'Feelings' }).getByRole('button').count() === 4)
  await moved(p)
  await shot(p, 'help-preview')
  const bar = p.locator('nav.actions button, #apps > :is(a, button):visible')
  // Back from moved(), the island may be awake before it draws its actions.
  await until('the bar has its controls again', async () => await bar.count() === 6)
  const bounds = await bar.evaluateAll(buttons => buttons.map(b => {
    const { left, right, width } = b.getBoundingClientRect()
    const row = b.parentElement.getBoundingClientRect()
    const fits = width > 0 && b.scrollWidth <= b.clientWidth &&
      left >= Math.max(0, row.left) && right <= Math.min(innerWidth, row.right)
    return { label: b.textContent.trim(), left, right, fits }
  }))
  // Seven with the link to the other version, which a switched app hasn't.
  check('all the bar controls fit on the phone', bounds.length === 6 && bounds.every(b => b.fits), bounds)
  // The bar: each tab keeps its word and gains the canvas page's stroked icon (web/bottom-bar.js).
  for (const label of ['Check in', 'History', 'Cards', 'Settings']) {
    const b = p.locator('nav.actions button', { hasText: label })
    check(`${label} keeps its word and has an icon`, await b.locator('svg[aria-hidden="true"]').count() === 1 && (await b.locator('svg').first().getAttribute('stroke')) === 'currentColor')
  }
  // The canvas page's own 3D moves (depths.js): a WebGL picture over the page from the tap until the next screen is in, then gone. For
  // someone who wants little motion, none.
  const covers = () => p.evaluate(() => { window.covered = 0; new MutationObserver(r => { for (const m of r) for (const n of m.addedNodes) if (n.localName === 'canvas') window.covered++ }).observe(document.body, { childList: true }) })
  const covered = () => p.evaluate(() => window.covered)
  const uncovered = () => p.evaluate(() => ![...document.body.children].some(c => c.localName === 'canvas'))
  check('WebGL moves it, not help.css', await p.locator('#help[data-depths]').count() === 1)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await covers()
  await tile(p, 1)
  await until('their words, still', has(p, 'Other words', 'Tap a word to save it'))
  await press(p, 'Back')
  await until('back to the feelings', has(p, 'Call a friend'))
  check('nothing moves for someone who wants little motion', await covered() === 0 && await uncovered())
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await covers()
  await tile(p, 1)
  await until('the move plays over the page', async () => await covered() > 0)
  await until('then a word', has(p, 'Other words', 'My own word', 'Tap a word to save it'))
  await until('and the page is left as it is', uncovered)
  check('six words, in a group named for the feeling', await p.getByRole('group', { name: 'Uneasy' }).getByRole('button').count() === 6)
  await shot(p, 'help-preview-words')
  const before = await words(p)
  await press(p, 'Other words')
  await until('others', async () => await words(p) !== before)
  await press(p, 'My own word'); await p.fill('dialog input', 'Wobblish'); await ok(p)
  await until('saved', has(p, 'Check-in saved', 'Wobblish', 'You can take a moment here'))
  check('under its group', kept().moments[0].word === 'Wobblish' && kept().moments[0].group === 'Uneasy', kept().moments)
  await press(p, 'Write a note')
  await until('the note takes the focus', () => p.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'))
  await p.fill('dialog textarea', 'Too much coffee'); await ok(p)
  await until('with a note', has(p, 'Too much coffee', 'Kept with this check-in'))
  check('and its question', kept().moments[0].note === 'Too much coffee' && kept().moments[0].prompt.length > 5)
  await press(p, 'Done')
  await go(p, 'History')
  await until('in the history', has(p, 'Wobblish', 'Uneasy', 'Too much coffee'))
  await shot(p, 'help-preview-history')

  await go(p, 'Create'); await press(p, 'Write a card')
  await p.fill('dialog textarea', 'Step outside for five minutes'); await p.selectOption('dialog select', 'Uneasy'); await ok(p)
  await until('a card', has(p, 'Step outside for five minutes', 'Uneasy · My note'))
  await press(p, 'Write a card'); await p.fill('dialog textarea', 'x'.repeat(221)); await ok(p)
  await until('a long one is asked for again', async () => await p.isVisible('dialog textarea') && (await p.textContent('dialog .about')).includes('220 characters'))
  await p.fill('dialog textarea', 'Drink some water'); await p.selectOption('dialog select', 'Uneasy'); await ok(p)
  await until('two', () => kept().library.cards.length === 2)
  await button(p, 'Edit: Drink some water').click(); await p.fill('dialog textarea', 'Drink a glass of water'); await ok(p)
  await until('changed', has(p, 'Drink a glass of water'))
  await shot(p, 'help-preview-cards')
  check('kept as Scala keeps it', kept().library.cards[0].group === 1 && kept().library.cards[1].text === 'Step outside for five minutes', kept().library.cards)

  await go(p, 'Check in'); await until('again', has(p, 'Call a friend'))
  await tile(p, 1); await until('words', has(p, 'Other words')); await tile(p, 0)
  await until('a card that suits', has(p, 'Check-in saved', 'Another card'))
  await shot(p, 'help-preview-saved')
  const first = (await words(p)).includes('Drink a glass')
  await press(p, 'Another card')
  await until('and another', async () => (await words(p)).includes('Drink a glass') !== first)
  await press(p, 'Undo check-in')
  await until('taken back', async () => kept().moments.length === 1 && (await words(p)).includes('Call a friend'))

  await press(p, 'Call a friend')
  await until('nobody to call yet', has(p, 'Friends to call', 'Add a friend', 'Add someone you trust first.'))
  await press(p, 'Add a friend'); await p.fill('dialog input >> nth=0', 'Ben'); await p.fill('dialog input >> nth=1', 'nope'); await ok(p)
  await until('that is no number', async () => (await p.textContent('dialog .about')).includes("doesn't look right"))
  await p.fill('dialog input >> nth=1', '(555) 010-0199'); await ok(p)
  await until('a friend', () => kept().library.friends[0]?.phone === '5550100199')
  await go(p, 'Create'); await press(p, 'Call a friend')
  await until('to call, by phone', async () => await p.getByRole('link', { name: /^Ben/ }).getAttribute('href') === 'tel:5550100199')
  await p.keyboard.press('Escape')
  await until('Escape closes it', async () => !(await p.isVisible('dialog')))

  await button(p, /^Down/).click(); await p.fill('dialog input >> nth=0', 'Low'); await p.fill('dialog input >> nth=1', 'Foggy'); await ok(p)
  await until('their own words', () => kept().library.branches[2].label === 'Low' && kept().library.branches[2].words[0] === 'Foggy')
  await button(p, /^Set a time/).click(); await p.fill('dialog input[type=time]', '00:00'); await ok(p)
  await until('a reminder', () => kept().reminder?.time === '00:00' && kept().reminder.push === false && kept().reminder.zone.length > 2)
  check('due within a day', dueIn() > 0 && dueIn() <= 1.05 * DAY, dueIn())
  // As the Scala app has it when a phone is notified.
  const notified = { ...kept(), reminder: { ...kept().reminder, push: true }, moments: [] }
  sql(`UPDATE help.people SET endpoint = '\\x01', content = '\\x${seal(`profile:${ME}`, JSON.stringify(notified))}' WHERE owner = '${ME}'`)
  await p.reload()
  await until('it asks, once the time is past', has(p, 'Have a moment?', 'Not now'))
  await shot(p, 'help-preview-reminder')
  await press(p, 'Not now'); await until('put off', async () => !(await words(p)).includes('Have a moment?'))
  await go(p, 'Settings'); await until('a phone is notified', has(p, 'A phone is notified'))
  await shot(p, 'help-preview-settings')
  // The page's own worker is the one subscribed through, and shows pushes as the canvas page's does (web/parts/push.js). Playwright
  // can't grant push, so a real subscription isn't made here.
  const scope = '/'
  await until("this page's own worker", () => p.evaluate(async scope => (await navigator.serviceWorker.getRegistration(scope))?.scope.endsWith(scope), scope))
  check('it shows pushes', (await (await p.request.get(`${site}/next/sw.js`)).text()).includes("addEventListener('push'"))
  // Another time: this device is notified, through a subscription made with Help's own key.
  await p.context().addInitScript(notifiable, pushAt(PHONE))
  await p.reload(); await go(p, 'Settings'); await until('settings again', has(p, 'A phone is notified'))
  const key = p.waitForResponse(r => r.url().endsWith('/api/help-key'))
  await button(p, /^12:00 AM/).click()
  check("Help's key, as the Scala app gives it", await (await key).json() === HELP_KEY.toString('base64url'))
  await until('the form knows the key', () => p.isVisible('dialog form[data-push]'))
  await p.fill('dialog input[type=time]', '23:59'); await p.selectOption('dialog select', 'Notify this device'); await ok(p)
  await until('another time, and this device is told', () => kept().reminder.time === '23:59' && kept().reminder.push && endpointOf() === pushAt(PHONE))
  check('subscribed with that key', await p.evaluate(() => window.subscribedWith?.applicationServerKey) === HELP_KEY.toString('base64url'))
  check("through this page's own worker", await p.evaluate(() => window.askedOf) === scope)
  check('due within a day', dueIn() > 0 && dueIn() <= DAY)
  await until('closed', async () => !(await p.isVisible('dialog')))
  await button(p, /^11:59 PM/).click(); await p.selectOption('dialog select', 'Only while Help is open'); await ok(p)
  await until('only while open, and no device is told', () => kept().reminder.push === false && endpointOf() === '')
  await until('said so', has(p, 'While Help is open'))
  await button(p, /^11:59 PM/).click(); await until('the key again', () => p.isVisible('dialog form[data-push]'))
  await p.selectOption('dialog select', 'Notify this device'); await ok(p)
  await until('told again', () => kept().reminder.push && endpointOf() === pushAt(PHONE))
  await press(p, 'Turn it off')
  await until('off', () => !kept().reminder && sql(`SELECT count(*) FROM help.people WHERE owner = '${ME}' AND next_prompt IS NULL AND endpoint IS NULL`) === '1')
  await button(p, /^On/).click()
  await until('sounds off, on this device', async () => (await has(p, 'Off')()) && await p.evaluate(() => localStorage.getItem('help.kept.sound') === 'off'))

  const pdf = paper(['On rest', 'Rest is not a reward for finishing. It is part of the work, even when nobody sees it.', 'Small steps still count!'])
  await go(p, 'Cards'); await press(p, 'From a PDF'); await press(p, 'Upload a PDF')
  await p.setInputFiles('dialog input[type=file]', { name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not one') }); await ok(p)
  await until('only a PDF will do', async () => (await p.textContent('dialog .about')).includes('Choose an unlocked PDF'))
  await p.setInputFiles('dialog input[type=file]', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(5_242_881) }); await ok(p)
  await until('nor a big one', async () => (await p.textContent('dialog .about')).includes('over 5 MB'))
  // More than one piece of it.
  const long = Buffer.concat([pdf, Buffer.from(`\n%${'x'.repeat(1_500_000)}\n`), pdf.subarray(pdf.lastIndexOf('startxref'))])
  let finished
  const finishing = r => { if (r.method() === 'POST' && /\/api\/help-files\/[^/]+\/[^/?]+$/.test(r.url())) finished = { path: new URL(r.url()).pathname, body: r.postDataJSON() } }
  p.on('request', finishing)
  await p.setInputFiles('dialog input[type=file]', { name: 'On rest.pdf', mimeType: 'application/pdf', buffer: long }); await ok(p)
  await until('its passages', has(p, 'Choose a passage', 'Rest is not a reward for finishing.', 'It is part of the work, even when nobody sees it.', 'Small steps still count!'), 10_000)
  p.off('request', finishing)
  const documents = () => sql(`SELECT count(*) FROM help.documents WHERE owner = '${ME}'`)
  const held = documents()
  check('finishing it again keeps nothing more', finished && (await p.api('POST', finished.path, finished.body)).status() === 409 && documents() === held, finished)
  check('its heading apart', !(await words(p)).includes('On rest Rest'))
  await shot(p, 'help-preview-passages')
  const doc = kept().documents[0]
  check('sealed as Scala does', open(`pdf:${ME}:${doc.id}`, sql(`SELECT encode(content, 'hex') FROM help.documents WHERE owner = '${ME}'`)).equals(long) && doc.name === 'On rest.pdf')
  await button(p, 'Make a card: Rest is not a reward for finishing.').click(); await ok(p)
  await until('a card from it', has(p, 'Rest is not a reward for finishing.', 'From On rest.pdf'))
  await press(p, 'From a PDF'); await until('listed', has(p, 'On rest.pdf'))
  check('to open, as a download', await p.getByRole('link', { name: 'Open' }).getAttribute('href') === `/api/help-files/${doc.id}`)
  await button(p, 'Make a card from On rest.pdf').click()
  await until('passages again', has(p, 'Small steps still count!'))
  const back = await p.api('GET', `/api/help-files/${doc.id}`)
  check('the PDF comes back whole', back.status() === 200 && (await back.body()).equals(long) && back.headers()['cache-control'] === 'private, no-store')

  // Another page of theirs, with an old copy: a change made to it is refused, and the page shows the newer one.
  const old = await p.context().newPage()
  await old.goto(`${site}${HOME}`); await until('open twice', has(old, 'Call a friend'))
  await go(p, 'Cards'); await button(p, 'Edit: Rest is not a reward for finishing.').click(); await p.fill('dialog textarea', 'Newer'); await ok(p)
  await until('changed in one', () => kept().library.cards[0].text === 'Newer')
  await go(old, 'Cards'); await until('its cards', has(old, 'Rest is not')); await button(old, 'Edit: Rest is not a reward for finishing.').click(); await old.fill('dialog textarea', 'Older'); await ok(old)
  await until('the other hears, and shows it', has(old, 'changed somewhere else', 'Newer'))
  check('nothing lost', kept().library.cards[0].text === 'Newer')
  check('said as an alert', await old.getByRole('alert').textContent() === 'This changed somewhere else. Here it is as it is now: try again.')
  await old.close()

  const ben = await person('help', 'ben@example.com', HOME)
  await until('let in by name', has(ben, 'Call a friend'))
  check("not someone else's PDF", (await ben.api('GET', `/api/help-files/${doc.id}`)).status() === 404)
  check("nor someone else's copy", (await ben.api('PUT', `/api/help/${kept().revision}`, { Forget: { at: 1 } })).status() === 409)
  check('an old copy removes nothing', (await p.api('PUT', '/api/help/stale', { RemoveDocument: { id: doc.id } })).status() === 409 && kept().documents.length === 1)

  // Taking things away: each is asked about first.
  await go(p, 'Check in'); await until('to check in again', has(p, 'Call a friend'))
  await tile(p, 1); await until('their words', has(p, 'Other words')); await tile(p, 0)
  await until('a check-in to remove', () => kept().moments.length === 1)
  const moment = kept().moments[0].word
  await go(p, 'History'); await until('in their history', has(p, moment))
  await button(p, `Remove ${moment}`).click(); await until('asked first', has(p, 'Remove this check-in?'))
  await press(p, 'Cancel')
  check('left when not confirmed', kept().moments.length === 1)
  await button(p, `Remove ${moment}`).click(); await ok(p)
  await until('a check-in removed', () => kept().moments.length === 0)
  await go(p, 'Settings'); await until('their friend', has(p, 'Ben'))
  await button(p, 'Remove Ben').click(); await ok(p)
  await until('a friend removed', () => kept().library.friends.length === 0)
  await go(p, 'Cards'); await until('their cards', has(p, 'Newer'))
  const cards = kept().library.cards.length
  await button(p, 'Remove: Newer').click(); await ok(p)
  await until('a card removed', () => kept().library.cards.length === cards - 1 && kept().library.cards.every(c => c.text !== 'Newer'))
  await press(p, 'From a PDF'); await until('their PDF', has(p, 'On rest.pdf'))
  await button(p, 'Remove On rest.pdf').click(); await until('asked', has(p, 'On rest.pdf and every card made from it will be gone.')); await press(p, 'Cancel')
  check('a PDF stays unless confirmed', kept().documents.length === 1)
  await button(p, 'Remove On rest.pdf').click(); await ok(p)
  await until('the PDF and its cards removed', () => kept().documents.length === 0 && kept().library.cards.every(c => !c.document))
  check('and its sealed file', sql(`SELECT count(*) FROM help.documents WHERE owner = '${ME}'`) === '0')

  // The menu every app shares.
  await p.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => p.isVisible('#account >> text=Sign out'))
  check('all apps are a step away', await p.isVisible('#account >> text=All apps'))
  await p.keyboard.press('Escape')

  // Nothing private is kept on the device: with the server gone, there's nothing to show.
  const private_ = /Wobblish|Newer|coffee|5550100199|Foggy/
  check('nothing private in storage', await p.evaluate(re => !new RegExp(re).test(JSON.stringify({ ...localStorage, ...sessionStorage })), private_.source))
  const cached = () => p.evaluate(async () => {
    const out = []
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(`${k} ${new URL(r.url).pathname}`)
    return out
  })
  check('nor in the caches: only the release', (await cached()).every(e => /^help-next-\w+ \/(next\/|$)/.test(e) || /^release-/.test(e)), await cached())
  await down()
  await p.reload()
  await until('offline, it says it needs a connection', has(p, 'Help needs a connection. Nothing private is kept on this device.', 'Try again'))
  await shot(p, 'help-preview-offline')
  await up()
  await press(p, 'Try again')
  await until('back', has(p, 'Call a friend'))

  // Signing out leaves nothing of who was here, so the next person on this device sees nothing of it.
  await p.getByRole('button', { name: 'Account' }).click()
  await p.click('#account >> text=Sign out')
  await until('signed out', async () => (await p.request.get(`${p.site}/api/me`)).status() !== 200)
  // Signing out takes the page back here by itself: a goto of our own would race it.
  await until('asks to sign in', has(p, 'Sign in to open your own.'))
  const left = await p.evaluate(async () => ({ caches: await caches.keys(), kept: Object.keys(localStorage), who: JSON.parse(localStorage.getItem('help.kept.apps') ?? '{}').who }))
  check('nothing kept of who was here', !left.caches.includes('help-next-data') && left.kept.every(k => !k.startsWith('help.kept.') || k === 'help.kept.apps') && !left.who, JSON.stringify(left))
  check('nothing private anywhere on the device', await p.evaluate(re => !new RegExp(re).test(JSON.stringify({ ...localStorage, ...sessionStorage })), private_.source) && (await cached()).every(e => !e.includes('/api/')))

  check('no server errors', serverErrors().length === 0, serverErrors())
  // Refusals and, while the server was gone, what failed to load: WebKit, unlike Chromium, may fetch the service worker again then.
  check('no console errors but those', [p, ben].every(x => x.log.every(l => /Failed to load resource|Could not connect|"stage":"bar-apps"|"stage":"fetch-look \d+".*(Load failed|Failed to fetch)|"stage":"service-worker".*sw\.js load failed/.test(l))), [p.log, ben.log])

  // Without its key, Help says it's waiting.
  await down(); await up({ HELP_DATA_KEY: '' })
  const late = await person('help', ME, HOME)
  await until('without its key it waits', has(late, 'Help is waiting for its encryption key.', 'Try again'))
}, 90_000)
