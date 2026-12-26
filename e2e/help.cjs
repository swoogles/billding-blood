// Help in a browser: checking in, cards, friends, a PDF and the reminder, and that nobody else can read what's kept. The
// records are opened and made here with Node's own cipher, as the Scala app's are. The daily reminder goes to the test's
// push service (harness.cjs), from this server and from a second one on the same database, never twice.
const crypto = require('crypto'), path = require('path'), { spawn } = require('child_process'), pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const { run, up, down, sql, nap, check, until, tree, tap, reach, top, shot, serverErrors, pushes, pushAt, HELP_DATA_KEY, DB, PORT, LONG } = require('./harness.cjs')
const copies = require('./copies.cjs')

const ME = 'ana@example.com', KEY = Buffer.from(HELP_DATA_KEY, 'base64'), DAY = 86_400_000
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const ok = p => p.click('dialog [value=ok]')
const go = (p, label) => p.locator('#actions button', { hasText: label }).click()
const pick = (p, what) => p.click(`#form.sheet button:has-text("${what}")`)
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
const put = (who, state) => sql(`INSERT INTO help.people (owner, revision, content) VALUES ('${who}', '${state.revision}', '\\x${seal(`profile:${who}`, JSON.stringify(state))}')`)
const endpointOf = (who = ME) => { const hex = sql(`SELECT encode(endpoint, 'hex') FROM help.people WHERE owner = '${who}'`); return hex && open(`push:${who}`, hex).toString() }
const dueIn = (who = ME) => Number(sql(`SELECT extract(epoch FROM next_prompt) * 1000 FROM help.people WHERE owner = '${who}'`)) - Date.now()
const told = at => pushes.filter(x => x.path === at)

// Help's push key as the Scala app keeps it, made here as another program would: the point, and the PKCS #8 key sealed as "vapid".
// Node's form has the public point inside too, unlike Java's; Blood reads either.
const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), jwk = pair.publicKey.export({ format: 'jwk' })
const HELP_KEY = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')])
const PHONE = '/help-phone'
// A browser that can be notified: subscribing gives the test push service's address, and keeps what it was asked.
const notifiable = endpoint => {
  navigator.serviceWorker.getRegistration = async () => ({ pushManager: {
    subscribe: async o => { window.subscribedWith = o; return { endpoint } },
    getSubscription: async () => null,
  } })
}

run(async person => {
  sql(`DELETE FROM help.push_key; INSERT INTO help.push_key (singleton, public_key, private_key) VALUES (true, '\\x${HELP_KEY.toString('hex')}', '\\x${seal('vapid', pair.privateKey.export({ type: 'pkcs8', format: 'der' }))}')`)
  sql(`DELETE FROM help.people WHERE owner LIKE '%@example.com'; DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com'; INSERT INTO auth.grants (email, target, granted_by) VALUES ('fam@example.com', 'group:family', 'test'), ('ben@example.com', 'app:help', 'test')`)
  const stranger = await person('help', 'fam@example.com')
  await until('family alone is turned away', () => stranger.url() === `http://auth.localhost:${PORT}/ask?app=help`)

  const p = await person('help', ME)
  await until('the first question', has(p, 'Call a friend', 'Create', 'History'))
  await until('a record of their own', () => kept().library.branches.length === 4)
  check('sealed', !sql(`SELECT encode(content, 'escape') FROM help.people WHERE owner = '${ME}'`).includes('library'))
  await shot(p, 'help')
  const tile = n => p.evaluate(i => document.querySelectorAll('#access button, #access [role=button]')[i].click(), n)
  await tile(1)
  await until('then a word', has(p, 'Other words', 'My own word', 'Tap a word to save it'))
  await shot(p, 'help-words')
  const words = await tree(p)
  await tap(p, 'Other words')
  await until('others', async () => await tree(p) !== words)
  await tap(p, 'My own word'); await p.fill('dialog input', 'Wobblish'); await ok(p)
  await until('saved', has(p, 'Check-in saved', 'Wobblish', 'You can take a moment here'))
  check('under its group', kept().moments[0].word === 'Wobblish' && kept().moments[0].group === 'Uneasy', kept().moments)
  await tap(p, 'Write a note'); await p.fill('dialog textarea', 'Too much coffee'); await ok(p)
  await until('with a note', has(p, 'Too much coffee', 'Kept with this check-in'))
  check('and its question', kept().moments[0].note === 'Too much coffee' && kept().moments[0].prompt.length > 5)
  await tap(p, 'Done')
  await go(p, 'History')
  await until('in the history', has(p, 'Wobblish', 'Uneasy', 'Too much coffee'))
  await shot(p, 'help-history')

  await go(p, 'Create'); await pick(p, 'Write a card')
  await p.fill('dialog textarea', 'Step outside for five minutes'); await p.selectOption('dialog select', 'Uneasy'); await ok(p)
  await until('a card', has(p, 'Step outside for five minutes', 'Uneasy · My note'))
  await tap(p, 'Write a card'); await p.fill('dialog textarea', 'x'.repeat(221)); await ok(p)
  await until('a long one is asked for again', async () => await p.isVisible('dialog textarea') && (await tree(p)).includes('220 characters'))
  await p.fill('dialog textarea', 'Drink some water'); await p.selectOption('dialog select', 'Uneasy'); await ok(p)
  await until('two', () => kept().library.cards.length === 2)
  await tap(p, 'Edit'); await p.fill('dialog textarea', 'Drink a glass of water'); await ok(p)
  await until('changed', has(p, 'Drink a glass of water'))
  await shot(p, 'help-cards')
  check('kept as Scala keeps it', kept().library.cards[0].group === 1 && kept().library.cards[1].text === 'Step outside for five minutes', kept().library.cards)

  await go(p, 'Check in'); await until('again', has(p, 'Call a friend'))
  await tile(1); await until('words', has(p, 'Other words')); await tile(0)
  await until('a card that suits', has(p, 'Check-in saved', 'Another card'))
  await shot(p, 'help-saved')
  const first = (await tree(p)).includes('Drink a glass')
  await tap(p, 'Another card')
  await until('and another', async () => (await tree(p)).includes('Drink a glass') !== first)
  await tap(p, 'Undo check-in')
  await until('taken back', async () => kept().moments.length === 1 && (await tree(p)).includes('Call a friend'))

  await tap(p, 'Call a friend')
  await until('nobody to call yet', has(p, 'Friends to call', 'Add a friend'))
  await tap(p, 'Add a friend'); await p.fill('dialog input >> nth=0', 'Ben'); await p.fill('dialog input >> nth=1', 'nope'); await ok(p)
  await until('that is no number', async () => (await p.textContent('dialog .about')).includes("doesn't look right"))
  await p.fill('dialog input >> nth=1', '(555) 010-0199'); await ok(p)
  await until('a friend', () => kept().library.friends[0]?.phone === '5550100199')
  await go(p, 'Create'); await pick(p, 'Call a friend')
  await until('to call', () => p.isVisible('#form.sheet button:has-text("Ben")'))
  await p.click('dialog [value=cancel]')

  await reach(p, 'Down'); await p.fill('dialog input >> nth=0', 'Low'); await p.fill('dialog input >> nth=1', 'Foggy'); await ok(p)
  await until('their own words', () => kept().library.branches[2].label === 'Low' && kept().library.branches[2].words[0] === 'Foggy')
  await top(p); await tap(p, 'Set a time'); await p.fill('dialog input', '00:00'); await ok(p)
  await until('a reminder', () => kept().reminder?.time === '00:00' && kept().reminder.push === false && kept().reminder.zone.length > 2)
  const next = Number(sql(`SELECT extract(epoch FROM next_prompt) * 1000 FROM help.people WHERE owner = '${ME}'`)) - Date.now()
  check('due within a day', next > 0 && next <= 1.05 * DAY, next)
  // As the Scala app has it when a phone is notified.
  const notified = { ...kept(), reminder: { ...kept().reminder, push: true }, moments: [] }
  sql(`UPDATE help.people SET endpoint = '\\x01', content = '\\x${seal(`profile:${ME}`, JSON.stringify(notified))}' WHERE owner = '${ME}'`)
  await p.reload()
  await until('it asks, once the time is past', has(p, 'Have a moment?', 'Not now'))
  await shot(p, 'help-reminder')
  await tap(p, 'Not now'); await until('put off', async () => !(await tree(p)).includes('Have a moment?'))
  await go(p, 'Settings'); await until('a phone is notified', has(p, 'A phone is notified'))
  await shot(p, 'help-settings')
  // Another time: this device is notified, through a subscription made with Help's own key.
  await p.context().addInitScript(notifiable, pushAt(PHONE))
  await p.reload(); await go(p, 'Settings'); await until('settings again', has(p, 'A phone is notified'))
  let key = p.waitForResponse(r => r.url().endsWith('/api/help-key'))
  await tap(p, '12:00 AM')
  check("Help's key, as the Scala app gives it", await (await key).json() === HELP_KEY.toString('base64url'))
  await p.fill('dialog input', '23:59'); await ok(p)
  await until('another time, and this device is told', () => kept().reminder.time === '23:59' && kept().reminder.push && endpointOf() === pushAt(PHONE))
  check('subscribed with that key', await p.evaluate(() => window.subscribedWith?.applicationServerKey) === HELP_KEY.toString('base64url'))
  check('due within a day', dueIn() > 0 && dueIn() <= DAY)
  await tap(p, '11:59 PM'); await p.selectOption('dialog select', 'Only while Help is open'); await ok(p)
  await until('only while open, and no device is told', () => kept().reminder.push === false && endpointOf() === '')
  await until('said so', has(p, 'While Help is open'))
  await tap(p, '11:59 PM'); await p.selectOption('dialog select', 'Notify this device'); await ok(p)
  await until('told again', () => kept().reminder.push && endpointOf() === pushAt(PHONE))
  await tap(p, 'Turn it off')
  await until('off', () => !kept().reminder && sql(`SELECT count(*) FROM help.people WHERE owner = '${ME}' AND next_prompt IS NULL AND endpoint IS NULL`) === '1')

  // A real PDF, as a browser prints one.
  const printer = await pw.chromium.launch(), paper = await printer.newPage()
  await paper.setContent('<h1>On rest</h1><p>Rest is not a reward for finishing. It is part of the work, even when nobody sees it.</p><p>Small steps still count!</p>')
  const pdf = await paper.pdf()
  await printer.close()
  await go(p, 'Cards'); await tap(p, 'From a PDF'); await tap(p, 'Upload a PDF')
  await p.setInputFiles('dialog input', { name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not one') }); await ok(p)
  await until('only a PDF will do', has(p, 'Choose an unlocked PDF'))
  await tap(p, 'Upload a PDF')
  await p.setInputFiles('dialog input', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(5_242_881) }); await ok(p)
  await until('nor a big one', has(p, "over 5 MB"))
  // More than one piece of it.
  const long = Buffer.concat([pdf, Buffer.from(`\n%${'x'.repeat(1_500_000)}\n`), pdf.subarray(pdf.lastIndexOf('startxref'))])
  let finished
  const finishing = r => { if (r.method() === 'POST' && /\/api\/help-files\/[^/]+\/[^/?]+$/.test(r.url())) finished = { path: new URL(r.url()).pathname, body: r.postDataJSON() } }
  p.on('request', finishing)
  await tap(p, 'Upload a PDF')
  await p.setInputFiles('dialog input', { name: 'On rest.pdf', mimeType: 'application/pdf', buffer: long }); await ok(p)
  await until('its passages', has(p, 'Choose a passage', 'Rest is not a reward for finishing.', 'It is part of the work, even when nobody sees it.', 'Small steps still count!'))
  p.off('request', finishing)
  const documents = () => sql(`SELECT count(*) FROM help.documents WHERE owner = '${ME}'`)
  const held = documents()
  check('finishing it again keeps nothing more', finished && (await p.api('POST', finished.path, finished.body)).status() === 409 && documents() === held, finished)
  check('its heading apart', !(await tree(p)).includes('On rest Rest'))
  await shot(p, 'help-passages')
  const doc = kept().documents[0]
  check('sealed as Scala does', open(`pdf:${ME}:${doc.id}`, sql(`SELECT encode(content, 'hex') FROM help.documents WHERE owner = '${ME}'`)).equals(long) && doc.name === 'On rest.pdf')
  await tap(p, 'Make a card'); await ok(p)
  await until('a card from it', has(p, 'Rest is not a reward for finishing.', 'From On rest.pdf'))
  await go(p, 'Cards'); await tap(p, 'From a PDF'); await until('listed', has(p, 'On rest.pdf')); await tap(p, 'Make a card')
  await until('passages again', has(p, 'Small steps still count!'))
  const back = await p.api('GET', `/api/help-files/${doc.id}`)
  check('the PDF comes back whole', back.status() === 200 && (await back.body()).equals(long) && back.headers()['cache-control'] === 'private, no-store')

  // Another page of theirs, with an old copy.
  const old = await p.context().newPage()
  await old.goto(p.site); await until('open twice', has(old, 'Call a friend'))
  await go(p, 'Cards'); await tap(p, 'Edit'); await p.fill('dialog textarea', 'Newer'); await ok(p)
  await until('changed in one', () => kept().library.cards[0].text === 'Newer')
  await go(old, 'Cards'); await until('its cards', has(old, 'Rest is not')); await tap(old, 'Edit'); await old.fill('dialog textarea', 'Older'); await ok(old)
  await until('the other hears, and shows it', has(old, 'changed somewhere else', 'Newer'))
  check('nothing lost', kept().library.cards[0].text === 'Newer')

  const ben = await person('help', 'ben@example.com')
  await until('let in by name', has(ben, 'Call a friend'))
  check("not someone else's PDF", (await ben.api('GET', `/api/help-files/${doc.id}`)).status() === 404)
  check("nor someone else's copy", (await ben.api('PUT', `/api/help/${kept().revision}`, { Forget: { at: 1 } })).status() === 409)
  check('nothing for the signed out', (await fetch(`http://help.localhost:${PORT}/api/help`)).status === 401)
  check('nothing private is kept on the device', await p.evaluate(() => !JSON.stringify({ ...localStorage, ...sessionStorage }).match(/Wobblish|Newer|coffee|5550100199/)))

  // Taking things away: each is asked about first, and the records stay as the Scala app reads them.
  const shape = Object.keys(kept()).sort().join()
  const stale = await p.api('PUT', '/api/help/stale', { RemoveDocument: { id: doc.id } })
  check('an old copy removes nothing', stale.status() === 409 && kept().documents.length === 1)
  const missing = await p.api('PUT', `/api/help/${kept().revision}`, { RemoveDocument: { id: crypto.randomUUID() } })
  check('a PDF that is not there is not found', missing.status() === 404 && kept().documents.length === 1)
  await go(p, 'Check in'); await until('to check in again', has(p, 'Call a friend'))
  await tile(1); await until('their words', has(p, 'Other words')); await tile(0)
  await until('a check-in to remove', () => kept().moments.length === 1)
  const moment = kept().moments[0].word
  await go(p, 'History'); await until('in their history', has(p, moment))
  await tap(p, 'Remove'); await until('asked first', () => p.isVisible('dialog [value=ok]'))
  await p.click('dialog [value=cancel]')
  check('left when not confirmed', kept().moments.length === 1)
  await tap(p, 'Remove'); await ok(p)
  await until('a check-in removed', () => kept().moments.length === 0)
  await go(p, 'Settings'); await until('their friend', has(p, 'Ben'))
  await reach(p, 'Remove'); await ok(p)
  await until('a friend removed', () => kept().library.friends.length === 0)
  await go(p, 'Cards'); await until('their cards', has(p, 'Newer'))
  const cards = kept().library.cards.length
  await tap(p, 'Remove'); await ok(p)
  await until('a card removed', () => kept().library.cards.length === cards - 1 && kept().library.cards.every(c => c.text !== 'Newer'))
  await go(p, 'Cards'); await tap(p, 'From a PDF'); await until('their PDF', has(p, 'On rest.pdf'))
  await tap(p, 'Remove'); await p.click('dialog [value=cancel]')
  check('a PDF stays unless confirmed', kept().documents.length === 1)
  await tap(p, 'Remove'); await ok(p)
  await until('the PDF and its cards removed', () => kept().documents.length === 0 && kept().library.cards.every(c => !c.document))
  check('and its sealed file', sql(`SELECT count(*) FROM help.documents WHERE owner = '${ME}'`) === '0')
  check('and the PDF is gone', (await p.api('GET', `/api/help-files/${doc.id}`)).status() === 404)
  check('with the record still readable and the same shape', Object.keys(kept()).sort().join() === shape && kept().library.branches.length === 4)

  // Sending: none while HELP_REMINDERS is off, as the Scala app's server is sending.
  await go(p, 'Settings'); await tap(p, 'Set a time'); await p.selectOption('dialog select', 'Notify this device'); await ok(p)
  await until('a device to tell', () => endpointOf() === pushAt(PHONE))
  const due = (who, seconds) => sql(`UPDATE help.people SET next_prompt = now() - interval '${seconds} seconds' WHERE owner = '${who}'`)
  due(ME, 1)
  await nap(LONG + 1000)
  check('off, nothing is sent or claimed', told(PHONE).length === 0 && dueIn() < 0)
  await down(); await up({ HELP_REMINDERS: 'on' })
  await until('on, it is sent', () => told(PHONE).length === 1, 2 * LONG)
  const sent = told(PHONE)[0]
  check("empty, signed with Help's key, kept ten minutes", sent.genuine && sent.key === HELP_KEY.toString('base64url') && sent.method === 'POST' && sent.body === '' && sent.ttl === '600' && sent.claims.aud === pushAt(''), sent)
  // At its time on the next day where they are, whatever time it is now.
  const tomorrow = () => sql(`SELECT to_char(next_prompt AT TIME ZONE '${kept().reminder.zone}', 'HH24:MI') || (next_prompt AT TIME ZONE '${kept().reminder.zone}')::date
    - (now() AT TIME ZONE '${kept().reminder.zone}')::date FROM help.people WHERE owner = '${ME}'`) === `${kept().reminder.time}1`
  check('and next due tomorrow', tomorrow() && dueIn() > 0, dueIn())
  const news = async x => (await x.api('GET', '/api/alerts')).json()
  check('the page is told only "Have a moment?"', JSON.stringify(await news(p)) === JSON.stringify({ title: 'Help', body: 'Have a moment?', tag: 'daily', url: `http://help.localhost:${PORT}/` }), await news(p))
  check('as is anyone let in', (await news(ben)).body === 'Have a moment?')
  await nap(LONG)
  check('once', told(PHONE).length === 1)
  await down(); await up()
  await nap(LONG)
  check('and not again after a restart', told(PHONE).length === 1 && tomorrow(), told(PHONE).length)

  // Two servers on one database, and a phone set up in the Scala app (sealed here as it seals it): each is told once.
  const scala = 'cy@example.com', late = 'dee@example.com'
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${scala}', 'app:help', 'test'), ('${late}', 'app:help', 'test')`)
  for (const [who, at, seconds] of [[scala, '/scala-phone', 1], [late, '/late-phone', 1200]]) {
    const state = { revision: crypto.randomUUID(), library: kept().library, documents: [], moments: [], reminder: { time: '09:00', zone: 'America/Denver', push: true } }
    sql(`INSERT INTO help.people (owner, revision, content, next_prompt, endpoint) VALUES ('${who}', '${state.revision}', '\\x${seal(`profile:${who}`, JSON.stringify(state))}',
      now() - interval '${seconds} seconds', '\\x${seal(`push:${who}`, pushAt(at))}')`)
  }
  due(ME, 1)
  const other = spawn('./out/billding', { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, DATABASE_URL: copies.url(DB), AUTH_DEV_LOGIN: 'true',
    PORT: String(copies.port()), AUTH_ADMIN_EMAILS: 'admin@example.com,ana@example.com', HELP_DATA_KEY, HELP_REMINDERS: 'on' } })
  process.on('exit', () => other.kill('SIGKILL'))
  await until('both servers send', () => told(PHONE).length >= 2 && told('/scala-phone').length >= 1, 2 * LONG)
  await nap(LONG)
  other.kill('SIGKILL')
  check('each once, whichever server claimed it', told(PHONE).length === 2 && told('/scala-phone').length === 1 && told('/scala-phone')[0].genuine, pushes.map(x => x.path))
  check("next at 09:00 in that one's zone", sql(`SELECT to_char(next_prompt AT TIME ZONE 'America/Denver', 'HH24:MI') FROM help.people WHERE owner = '${scala}'`) === '09:00' && dueIn(scala) > 0)
  check('one twenty minutes late is moved on, not sent', told('/late-phone').length === 0 && dueIn(late) > 0)
  sql(`DELETE FROM help.people WHERE owner IN ('${scala}', '${late}'); DELETE FROM auth.grants WHERE email IN ('${scala}', '${late}')`)

  check('nothing went wrong', serverErrors().length === 0 && [p, ben].every(x => x.log.every(l => /status of 40[0149]/.test(l))), [serverErrors(), p.log])
  // One with something this version doesn't know, and one from another key: left as they are.
  sql(`DELETE FROM help.people WHERE owner = 'ben@example.com'`)
  put('ben@example.com', { revision: crypto.randomUUID(), library: kept().library, documents: [], moments: [{ word: 'Private1', group: 'Low', at: 5 }], novelty: 1 })
  const was = sql(`SELECT content FROM help.people WHERE owner = 'ben@example.com'`)
  check('a record it does not know all of is left alone', (await ben.api('GET', '/api/help')).status() === 500 && sql(`SELECT content FROM help.people WHERE owner = 'ben@example.com'`) === was)
  check('and what is in it is not logged', serverErrors().length === 1 && !serverErrors().join().includes('Private1'), serverErrors())

  await down(); await up({ HELP_DATA_KEY: '', HELP_REMINDERS: '' })
  check('without its key it waits', (await p.api('GET', '/api/help')).status() === 503)
  check('and the rest carries on', (await fetch(`http://lines.localhost:${PORT}/`)).status === 200)
}, 80_000) // about 40 s alone: three server starts and the reminder waits
