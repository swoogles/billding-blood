// Lists in a browser: working with no signal, two people, two tabs, and signing out.
const crypto = require('crypto'), http = require('http')
const { run, up, down, sql, nap, check, until, tree, tap, signOut, status, shot, ready, pushes, pushAt, PORT, LONG } = require('./harness.cjs')

run(async person => {
  const id = 'off' + Date.now()
  sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','Offline ${id.slice(-4)}','shopping')`)
  const add = async (p, t) => { await p.fill('#add input', t); await p.press('#add input', 'Enter') }
  const p = await person('list.family', 'admin@example.com', '/?list=' + id), ana = await person('list.family', 'ana@example.com', '/?list=' + id)
  await until('list opens', async () => (await tree(p)).includes('Start shopping'))
  await add(p, 'kale, 2 cups flour')
  await until('adds reach the database', () => sql(`SELECT count(*) FROM list.items WHERE list_id='${id}'`) === '2')
  await ready(p)
  await p.reload()
  await until('reopened from the device', async () => (await tree(p)).includes('kale') && await p.evaluate(() => !!navigator.serviceWorker.controller))
  // A change whose answer the reload cut off is sent again, and would count below.
  await until('nothing left to send', () => p.evaluate(() => !localStorage.getItem('list.outbox')))

  await down()
  await tap(p, 'kale')
  await until('kale goes behind the fold', async () => { const t = await tree(p); return t.includes('In cart (1)') && !t.includes('kale') })
  await tap(p, 'In cart')
  await add(p, '3 lemons, 1 cup flour')
  await until('drawn with the server gone', async () => { const t = await tree(p); return t.includes('✓  kale') && t.includes('lemons') })
  await until('says what waits', async () => /2 waiting to save/.test(await status(p)))
  await shot(p, 'lists-offline1')
  await p.reload()
  await until('reopens with the cart put away', async () => { const t = await tree(p); return t.includes('In cart (1)') && !t.includes('kale') })
  await tap(p, 'In cart')
  await until('opens with the server gone, changes and all', async () => { const t = await tree(p); return t.includes('✓  kale') && t.includes('lemons') })
  await tap(p, 'lemons')
  await until('checks off something not sent yet', async () => (await tree(p)).includes('✓  lemons'))
  await until('3 wait', async () => /3 waiting/.test(await status(p)))
  await tap(p, 'Lists')
  await until('all lists show too', async () => (await tree(p)).includes('Groceries'))
  await p.goBack()
  await until('back with the cart put away', async () => (await tree(p)).includes('In cart (2)'))
  await tap(p, 'In cart')
  await until('and back again', async () => (await tree(p)).includes('✓  lemons'))
  // Someone else adds lemons meanwhile, so the piece joins theirs when it's sent.
  sql(`INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES ('z${id}','${id}','lemons','lemon','Produce','ana@example.com')`)
  await up()
  await until('sent once the server is back', () => sql(`SELECT string_agg(name || checked, ',' ORDER BY name) FROM list.items WHERE list_id='${id}' AND deleted_at IS NULL`) === 'flourfalse,kaletrue,lemonstrue', LONG)
  check('amounts add up', sql(`SELECT sum(amount) FROM list.parts p JOIN list.items i ON i.id=p.item_id WHERE i.list_id='${id}' AND i.name='flour'`) === '3')
  await until('notice goes', async () => await status(p) === '')
  await nap(300); await shot(p, 'lists-synced')
  check('nothing left on the device', await p.evaluate(() => localStorage.getItem('list.outbox') === null))
  await until('the other person has a cart', async () => (await tree(ana)).includes('In cart (2)'))
  await tap(ana, 'In cart')
  await until('the other person sees it', async () => (await tree(ana)).includes('✓  lemons'))

  // Changed in the Scala app, over the same tables.
  sql(`INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES ('s${id}','${id}','soap','soap','Household','ana@example.com')`)
  await until("sees what the Scala app changed", async () => (await tree(ana)).includes('soap'), LONG)

  // No signal at the phone, server fine.
  await p.context().setOffline(true)
  await until('says Offline', async () => (await status(p)).startsWith('Offline'))
  await add(p, 'plums')
  await until('counts what waits', async () => await status(p) === 'Offline · 1 waiting to save')
  await shot(p, 'lists-offline2')
  await ana.api('POST', `/api/lists/${id}/items`, { pieces: [{ id: 'a' + id, text: 'figs' }] })
  await tap(p, 'Lists'); await until('lists', async () => (await tree(p)).includes('New list'))
  await tap(p, 'New list')
  await p.fill('dialog input', 'Camping'); await p.click('dialog [value=ok]')
  await until('a list made offline opens', async () => { const t = await tree(p); return t.includes('Start shopping') && !t.includes('kale') })
  await add(p, 'tent'); const made = await p.evaluate(() => new URLSearchParams(location.search).get('list'))
  await p.context().setOffline(false)
  await until('all of it arrives', () => sql(`SELECT string_agg(name, ',' ORDER BY name) FROM list.items WHERE list_id IN ('${id}','${made}') AND name IN ('plums','tent')`) === 'plums,tent', LONG)
  await until('no notice', async () => await status(p) === '')
  check('new list still open', (await tree(p)).includes('tent'), await tree(p))
  await p.goto(p.site + '/?list=' + id)
  await until('sees what was added meanwhile', async () => { const t = await tree(p); return t.includes('figs') && t.includes('plums') })

  // Turned down.
  sql(`DELETE FROM list.parts WHERE item_id='a${id}'; DELETE FROM list.items WHERE id='a${id}'`)
  await p.context().setOffline(true); // drawn copy still has figs
  await tap(p, 'figs'); await p.context().setOffline(false)
  await until('a refusal is said and the list put right', async () => { const t = await tree(p); return !t.includes('figs') }, LONG); await shot(p, 'lists-refused')

  // Two tabs over one queue.
  const p2 = await p.context().newPage(); await p2.goto(p.site + '/?list=' + id); await until('second tab', async () => (await tree(p2)).includes('plums'))
  await p.context().setOffline(true); await add(p, 'one'); await add(p2, 'two'); await nap(300)
  await p.context().setOffline(false)
  await until('both tabs send once each', () => sql(`SELECT string_agg(name, ',' ORDER BY name) FROM list.items WHERE list_id='${id}' AND name IN ('one','two')`) === 'one,two', LONG)
  await until('both agree', async () => { const a = await tree(p), c = await tree(p2); return a.includes('two') && c.includes('one') && !await status(p) && !await status(p2) }, LONG)
  await p2.close()

  // Siri: a Shortcut has no cookie, only a key of its own.
  const shortcut = (key, body, { type = 'text/plain', query = '' } = {}) => new Promise((resolve, reject) => {
    const q = http.request({ host: '127.0.0.1', port: PORT, path: '/shortcut/add' + query, method: 'POST', headers: { host: new URL(p.site).host, 'content-type': type, ...(key ? { authorization: key.startsWith('Bearer') ? key : 'Bearer ' + key } : {}) } },
      r => { let said = ''; r.on('data', d => { said += d }).on('end', () => resolve({ status: r.statusCode, said })) })
    q.on('error', reject).end(body)
  })
  const groceries = () => sql(`SELECT string_agg(name, ',' ORDER BY name) FROM list.items WHERE list_id='groceries' AND deleted_at IS NULL AND bought_trip IS NULL AND added_by='ana@example.com' AND id LIKE 's-%'`)
  await tap(ana, 'Lists'); await until('the lists', async () => (await tree(ana)).includes('Siri and heads-up'))
  const choose = async (page, label) => { await tap(page, 'Siri and heads-up'); await page.locator('#form.sheet').getByText(label, { exact: true }).click() }
  await choose(ana, 'Make a Shortcut key')
  await ana.click('dialog [value=ok]')
  await until('the key is shown', () => ana.locator('dialog input').count().then(n => n > 0))
  const key = await ana.inputValue('dialog input')
  check('a key is list_ and 43 characters', /^list_[A-Za-z0-9_-]{43}$/.test(key), key)
  await ana.click('dialog [value=ok]')
  const hash = crypto.createHash('sha256').update(key).digest('base64url')
  check('only its SHA-256 is kept, as the Scala app keeps it', sql(`SELECT count(*) FROM list.shortcut_keys WHERE email='ana@example.com' AND key_hash='${hash}'`) === '1' && !sql(`SELECT key_hash FROM list.shortcut_keys`).includes(key))
  check('a key with nothing said adds nothing', (await shortcut(key, '')).status === 400)
  const none = await shortcut('', 'milk')
  check('no key is a bare 401', none.status === 401 && none.said === 'Unauthorized', none)
  check('a made-up key is a bare 401', (await shortcut('list_' + 'A'.repeat(43), 'milk')).status === 401 && (await shortcut('list_short', 'milk')).status === 401 && (await shortcut('nope', 'milk')).status === 401)
  const first = await shortcut(key, 'milk and eggs.')
  check('says what it added', first.status === 200 && first.said === 'Added milk and eggs to Groceries.', first)
  await until('both are on Groceries, for her', () => groceries() === 'eggs,milk')
  const named = await shortcut(key, JSON.stringify({ text: 'mac and cheese, bread', list: 'Offline ' + id.slice(-4) }), { type: 'application/json' })
  check('a list by name, from JSON', named.status === 200 && named.said === `Added mac and cheese and bread to Offline ${id.slice(-4)}.`, named)
  check('a list that isn\'t there', (await shortcut(key, 'x', { query: '?list=Nowhere' })).status === 404)
  check('a form too', (await shortcut(key, 'text=rice%20and%20beans&list=', { type: 'application/x-www-form-urlencoded' })).said === 'Added rice and beans to Groceries.')
  check('nothing heard', (await shortcut(key, ' . ')).status === 400)
  // Losing access to Lists stops it too (admins always have it, so this is someone else's key).
  const ben = 'list_' + crypto.createHash('sha256').update('ben').digest('base64url')
  sql(`INSERT INTO list.shortcut_keys (email, key_hash) VALUES ('ben@example.com', '${crypto.createHash('sha256').update(ben).digest('base64url')}')`)
  const noGrant = await shortcut(ben, 'oats')
  check('a key whose owner is not let in is a bare 401', noGrant.status === 401 && noGrant.said === 'Unauthorized', noGrant)
  sql(`INSERT INTO auth.grants VALUES ('ben@example.com', 'app:list', 'test')`)
  check('and works once they are', (await shortcut(ben, 'oats')).status === 200)
  sql(`DELETE FROM auth.grants WHERE email='ben@example.com'`)
  check('and stops when it is taken away', (await shortcut(ben, 'oats')).status === 401)
  const sure = async () => (await shortcut(key, 'tea')).status
  await choose(ana, 'Turn off my Shortcut key')
  await until('the key is deleted', () => sql(`SELECT count(*) FROM list.shortcut_keys WHERE email='ana@example.com'`) === '0')
  check('a turned-off key is a bare 401', await sure() === 401 && (await shortcut(key, 'tea')).said === 'Unauthorized')
  // 30 adds a minute for each key.
  const again = await p.api('POST', '/api/shortcut-key')
  const mine = (await again.json()).key
  const codes = []
  for (let i = 0; i < 32; i++) codes.push((await shortcut(mine, 'a' + i)).status)
  check('30 adds go through and the rest wait a minute', codes.filter(c => c === 200).length === 30 && codes.slice(30).every(c => c === 429), codes)
  check('another key is not held up', (await shortcut((await (await ana.api('POST', '/api/shortcut-key')).json()).key, 'plain')).status === 200)

  // The shopping heads-up, for people who asked, once for each trip.
  const fake = endpoint => page => page.evaluate(endpoint => {
    window.subscribedWith = []
    const sub = { endpoint, unsubscribe: async () => { window.unsubscribed = true; return true } }
    const registration = { pushManager: { getSubscription: async () => sub, subscribe: async o => { window.subscribedWith.push(o.applicationServerKey); return sub } } }
    navigator.serviceWorker.getRegistration = async () => registration
  }, endpoint)
  await fake(pushAt('/ana'))(ana)
  await choose(ana, 'Tell me when someone starts shopping')
  await until('she is on', () => sql(`SELECT count(*) FROM list.push_subscriptions WHERE owner='ana@example.com'`) === '1')
  const vapid = await (await ana.api('GET', '/api/push/key')).json()
  check('subscribed with the key the server signs by', (await ana.evaluate(() => window.subscribedWith)).join() === vapid && Buffer.from(vapid, 'base64url').length === 65)
  check('her address is sealed, not written', sql(`SELECT encode(endpoint, 'escape') LIKE '%127.0.0.1%' FROM list.push_subscriptions WHERE owner='ana@example.com'`) === 'f')
  check('and says she is on', (await (await ana.api('GET', '/api/push')).json()).on === true && (await (await p.api('GET', '/api/push')).json()).on === false)
  check('the key is what the Scala app would keep, sealed', sql(`SELECT length(public_key)::text || '/' || (length(private_key) > 67)::text FROM list.push_key`) === '65/true', sql(`SELECT length(public_key)::text || '/' || (length(private_key) > 67)::text FROM list.push_key`))
  check('only a browser maker\'s address will do', (await p.api('PUT', '/api/push', { endpoint: 'https://example.com/x' })).status() === 400)
  check('the starter asks to be told too', (await p.api('PUT', '/api/push', { endpoint: pushAt('/admin') })).ok())
  // An address that doesn't open is skipped, not an error.
  sql(`INSERT INTO list.push_subscriptions (owner, endpoint) VALUES ('nobody@example.com', '\\x00')`)
  const before = pushes.length
  const trip = 'trip' + Date.now()
  check('a trip starts', (await p.api('POST', '/api/lists/groceries/trip', { id: trip })).ok())
  await until('ana is told', () => pushes.some(x => x.path === '/ana'))
  const told = pushes.filter(x => x.path === '/ana')[0]
  check('signed by the key she subscribed with, and for ten minutes', told.genuine && told.key === vapid && told.ttl === '600' && told.body === '')
  check('the one shopping is not told', !pushes.some(x => x.path === '/admin'))
  await p.api('POST', '/api/lists/groceries/trip', { id: trip }); await p.api('POST', '/api/lists/groceries/trip', { id: 'other' + trip })
  await nap(700)
  check('once for the trip, however often it starts', pushes.slice(before).filter(x => x.path === '/ana').length === 1 && sql(`SELECT count(*) FROM list.heads_ups WHERE trip_id='${trip}'`) === '1')
  const words = await (await ana.api('GET', '/api/alerts')).json()
  check('what a push says is fixed', words.body === "Someone's heading to the store: add anything now" && words.tag === 'shopping' && words.url === '/', words)
  // A trip the other server already told about is not told again from here.
  await p.api('POST', '/api/lists/groceries/done', { tripId: trip })
  sql(`INSERT INTO list.trips (id, list_id, store, started_by) VALUES ('scala-trip', 'groceries', 'Somewhere', 'ben@example.com'); INSERT INTO list.heads_ups (trip_id) VALUES ('scala-trip')`)
  const counted = pushes.length
  await p.api('POST', '/api/lists/groceries/trip', { id: 'blood-trip' }); await nap(700)
  check('a trip the Scala app announced is not announced again', pushes.length === counted && sql(`SELECT count(*) FROM list.heads_ups`) === '2')
  sql(`UPDATE list.trips SET done_at = now() WHERE id = 'scala-trip'`)
  // Someone who no longer gets in is not told, and turning it off forgets this browser.
  sql(`UPDATE list.heads_ups SET sent_at = now() - interval '1 hour'`)
  await choose(ana, 'Stop telling me')
  await until('she is off', () => sql(`SELECT count(*) FROM list.push_subscriptions WHERE owner='ana@example.com'`) === '0')
  check('and the browser lets go too', await ana.evaluate(() => window.unsubscribed === true))
  check('with nothing recent, a push is not a heads-up', (await (await ana.api('GET', '/api/alerts')).json()).tag !== 'shopping')

  // Signing out.
  await p.context().setOffline(true); await add(p, 'gone'); await nap(300)
  let said = []; p.on('dialog', d => { said.push(d.message()); d.accept() })
  await tap(p, 'Lists')
  await signOut(p); await until('refuses offline', () => said.length === 1); check('why', /offline/.test(said[0]), said)
  await down(); await p.context().setOffline(false); await nap(300)
  // The server is down but the phone has signal: warns before dropping it.
  await signOut(p); await until('warns first', () => said.length === 2); check('which', /1 change hasn't/.test(said[1]), said)
  await up()
  await p.goto(p.site + '/'); check('kept copies are gone', await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('list.')).length) <= 4, await p.evaluate(() => Object.keys(localStorage)))
  check('"gone" never sent', sql(`SELECT count(*) FROM list.items WHERE name='gone'`) === '0')
  sql(`DELETE FROM list.parts WHERE item_id IN (SELECT id FROM list.items WHERE list_id IN ('${id}','${made}')); DELETE FROM list.items WHERE list_id IN ('${id}','${made}'); DELETE FROM list.lists WHERE id IN ('${id}','${made}')`)
})
