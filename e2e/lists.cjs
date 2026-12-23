// Lists in a browser: working with no signal, two people, two tabs, and signing out.
const { run, up, down, sql, nap, check, until, tree, tap, signOut, status, shot, ready, LONG } = require('./harness.cjs')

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
  await add(p, '3 lemons, 1 cup flour')
  await until('drawn with the server gone', async () => { const t = await tree(p); return t.includes('✓  kale') && t.includes('lemons') })
  await until('says what waits', async () => /2 waiting to save/.test(await status(p)))
  await shot(p, 'lists-offline1')
  await p.reload()
  await until('opens with the server gone, changes and all', async () => { const t = await tree(p); return t.includes('✓  kale') && t.includes('lemons') })
  await tap(p, 'lemons')
  await until('checks off something not sent yet', async () => (await tree(p)).includes('✓  lemons'))
  await until('3 wait', async () => /3 waiting/.test(await status(p)))
  await tap(p, 'Lists')
  await until('all lists show too', async () => (await tree(p)).includes('Groceries'))
  await p.goBack()
  await until('and back again', async () => (await tree(p)).includes('✓  lemons'))
  // Someone else adds lemons meanwhile, so the piece joins theirs when it's sent.
  sql(`INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES ('z${id}','${id}','lemons','lemon','Produce','ana@example.com')`)
  await up()
  await until('sent once the server is back', () => sql(`SELECT string_agg(name || checked, ',' ORDER BY name) FROM list.items WHERE list_id='${id}' AND deleted_at IS NULL`) === 'flourfalse,kaletrue,lemonstrue', LONG)
  check('amounts add up', sql(`SELECT sum(amount) FROM list.parts p JOIN list.items i ON i.id=p.item_id WHERE i.list_id='${id}' AND i.name='flour'`) === '3')
  await until('notice goes', async () => await status(p) === '')
  await nap(300); await shot(p, 'lists-synced')
  check('nothing left on the device', await p.evaluate(() => localStorage.getItem('list.outbox') === null))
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
