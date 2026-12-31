// The blood-web Lists (BLOOD_WEB_PLAN.md, Lists), served by the real server beside the canvas page, on a database of its own: the promises
// of e2e/lists.cjs about the page (adding, ticking, editing, removing, working with no signal, reloading with none, two people, two tabs,
// a change turned down, signing out), news from others as it happens, who renamed what, and what the canvas page kept and hadn't sent
// coming across (C7).
//   node apps/list/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/list/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, SWITCHED, words, has, press, moved } = require('../../../e2e/next.cjs')('list')
const { run, up, down, sql, nap, check, until, shot, ready, serverErrors, tree, tap: canvasTap, status: canvasStatus, DB, PORT, LONG } = require('../../../e2e/harness.cjs')
const { spawn } = require('child_process')

run(async person => {
  const id = 'nx' + Date.now(), name = `Offline ${id.slice(-4)}`
  sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','${name}','shopping')`)
  const at = `${HOME}?list=${id}`
  const add = async (p, t) => { await p.fill('form.add input', t); await p.press('form.add input', 'Enter') }
  const box = (p, n) => p.getByRole('checkbox', { name: n, exact: true })
  const tick = (p, n) => box(p, n).click()
  const items = () => sql(`SELECT string_agg(name || checked, ',' ORDER BY name) FROM list.items WHERE list_id='${id}' AND deleted_at IS NULL`)
  const status = p => p.evaluate(() => document.querySelector('.away')?.textContent ?? '')

  // Nobody signed in: the page says so, and signing in comes back here.
  const out = await person('list.family', '', at)
  await until('signed out', has(out, 'Sign in to see your lists.'))
  check('sign in comes back to the list', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(`${BUILT}?list=${id}`)}`)
  check('the lists are for people signed in', (await out.request.get(`http://list.family.localhost:${PORT}/api/lists`)).status() === 401)

  // All the lists, then one.
  const p = await person('list.family', 'admin@example.com', HOME)
  await until('all the lists', has(p, 'Lists', 'Groceries', name, 'New list', 'Siri and heads-up'))
  await p.getByRole('link', { name: new RegExp(name) }).click()
  await until('the list opens', has(p, 'Nothing here yet', 'Start shopping', '0 left · 0 in cart'))
  check('its address names it', new URL(p.url()).search === `?list=${id}`)
  check('one heading, its name', await p.getByRole('heading', { level: 1 }).textContent() === name)

  // Adding, with pieces and ids of the page's own.
  await add(p, 'kale, 2 cups flour')
  await until('drawn at once', has(p, 'kale', 'flour', '2 cups'))
  await until('adds reach the database', () => items() === 'flourfalse,kalefalse')
  check('each piece has its own id, made by the page', /^[0-9a-f-]{36}-\d+$/.test(sql(`SELECT min(id) FROM list.items WHERE list_id='${id}'`)))
  check('and was sent once, by name', sql(`SELECT count(*) FROM list.applied WHERE op LIKE '${sql(`SELECT split_part(min(id), '-', 1) FROM list.items WHERE list_id='${id}'`)}%'`) === '1')
  await add(p, '1 cup flour')
  await until('the same thing again adds up', () => sql(`SELECT sum(amount) FROM list.parts p JOIN list.items i ON i.id=p.item_id WHERE i.list_id='${id}' AND i.name='flour'`) === '3')
  await until('and the server says how much in all', has(p, '3 cups'))
  await shot(p, 'list-preview')

  // Ticking: it goes behind the fold, and comes back out of it.
  await tick(p, 'kale')
  await until('kale goes behind the fold', async () => (await has(p, 'In cart (1)')()) && await box(p, 'kale').count() === 0)
  await until('ticked in the database', () => items() === 'flourfalse,kaletrue')
  check('Clear checked shows a decorative icon', await p.getByRole('button', { name: 'Clear checked', exact: true }).locator('svg[aria-hidden="true"] path').isVisible())
  await press(p, 'In cart (1)')
  check('the fold opens, ticked', await box(p, 'kale').isChecked())
  await press(p, 'Undo')
  await until('Undo unticks it', () => items() === 'flourfalse,kalefalse')

  // Editing: name, note and section, in one form.
  await p.getByRole('button', { name: 'Edit kale', exact: true }).click()
  await until('the edit form', () => p.getByRole('dialog', { name: 'kale' }).isVisible())
  await p.getByLabel('Name', { exact: true }).fill('curly kale')
  await p.getByLabel('Note', { exact: true }).fill('a big bunch')
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  await until('renamed and noted', has(p, 'curly kale', 'a big bunch'))
  await until('in the database', () => sql(`SELECT name || '/' || note FROM list.items WHERE list_id='${id}' AND name LIKE '%kale'`) === 'curly kale/a big bunch')
  await p.getByRole('button', { name: 'Edit flour', exact: true }).click()
  await p.getByLabel('Section', { exact: true }).selectOption('Frozen')
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  await until('brought to another section', () => sql(`SELECT section FROM list.items WHERE list_id='${id}' AND name='flour'`) === 'Frozen')
  await until('and Undo is offered', has(p, 'flour → Frozen'))
  // Ctrl+Z, as on the canvas page.
  await p.keyboard.press('Control+z')
  await until('Undo moves it back', () => sql(`SELECT section FROM list.items WHERE list_id='${id}' AND name='flour'`) === 'Pantry')

  // What an item is for opens in Feasts, through its sign-in.
  sql(`UPDATE list.parts SET recipe_id='r${id}', recipe_title='Pancakes' WHERE item_id IN (SELECT id FROM list.items WHERE list_id='${id}' AND name='flour')`)
  await p.reload()
  await p.getByRole('button', { name: 'Edit flour', exact: true }).click()
  await until('the recipe it is for', has(p, 'For Pancakes', 'Open Pancakes'))
  await p.getByRole('link', { name: 'Open Pancakes' }).click()
  await until('over in Feasts, on that recipe', () => { const u = new URL(p.url()); return u.hostname.startsWith('feasts.') && decodeURIComponent(u.href).includes(`recipe=r${id}`) })
  await p.goto(`${p.site}${at}`)
  await until('and back', has(p, 'curly kale', 'flour'))

  // Removing, and bringing it back.
  await p.getByRole('button', { name: 'Edit flour', exact: true }).click()
  await p.getByRole('button', { name: 'Remove flour', exact: true }).click()
  await until('removed', async () => (await has(p, 'Removed flour.')()) && !(await words(p)).includes('2 cups'))
  await until('removed in the database', () => items() === 'curly kalefalse')
  await press(p, 'Undo')
  await until('brought back', () => items() === 'curly kalefalse,flourfalse')
  await until('and drawn', has(p, 'flour'))

  // Others' changes come as they happen (/api/lists/{id}/live), from a page or from the tables themselves.
  const ana = await person('list.family', 'ana@example.com', at)
  await until('ana has it', has(ana, 'curly kale'))
  await ana.api('POST', `/api/lists/${id}/items`, { pieces: [{ id: 'a' + id, text: 'figs' }] })
  await until("ana's add comes live", has(p, 'figs'), LONG)
  sql(`INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES ('s${id}','${id}','soap','soap','Household','ana@example.com')`)
  await until('so does a change to the tables', has(p, 'soap'), LONG)

  // The last rename to arrive stays, and the page whose rename lost is told who.
  await p.getByRole('button', { name: 'Edit soap', exact: true }).click()
  await p.getByLabel('Name', { exact: true }).fill('hand soap')
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  await until('renamed here', () => sql(`SELECT name FROM list.items WHERE id='s${id}'`) === 'hand soap')
  await ana.api('PUT', `/api/items/s${id}`, { name: 'dish soap' })
  await until('told who renamed it since', has(p, 'Ana renamed hand soap to dish soap.'), LONG)
  check('and drawn as it is', (await words(p)).includes('dish soap'))

  // No signal: changes are drawn, kept on the device by the worker, and sent once it's back.
  await ready(p)
  await p.reload()
  await until('again, through the worker', async () => (await has(p, 'curly kale')()) && await p.evaluate(() => !!navigator.serviceWorker.controller))
  await nap(500)
  await down()
  await tick(p, 'curly kale')
  await add(p, '3 lemons')
  await until('drawn with the server gone', async () => (await has(p, 'lemons', 'In cart (1)')()))
  await until('says what waits', async () => /2 waiting to save/.test(await status(p)), LONG)
  await shot(p, 'list-preview-offline')
  await p.reload()
  await until('reopens with the server gone, changes and all', has(p, 'lemons', 'In cart (1)', 'Offline'), LONG)
  await until('and what still waits', async () => /2 waiting to save/.test(await status(p)), LONG)
  await tick(p, 'lemons')
  await until('ticks something not sent yet', has(p, 'In cart (2)'))
  // Someone else removes figs meanwhile: ticking it here is turned down when it's sent, in the server's words.
  await tick(p, 'figs')
  await until('4 wait', async () => /4 waiting/.test(await status(p)), LONG)
  await up()
  sql(`UPDATE list.items SET deleted_at = now(), deleted_by = 'ana@example.com' WHERE id='a${id}'`)
  await until('sent once the server is back', () => items() === 'curly kaletrue,dish soapfalse,flourfalse,lemonstrue', LONG)
  await until('the refusal is said, in the server\'s words', has(p, 'Ana removed that.'), LONG)
  await until('and the list put right', async () => !(await words(p)).includes('figs') && await status(p) === '', LONG)
  check('every change was done once', sql(`SELECT count(*) FROM list.items WHERE list_id='${id}' AND name='lemons'`) === '1')
  await until('the other person has a cart', has(ana, 'In cart (2)'), LONG)
  await press(ana, 'In cart (2)')
  await until('and sees it', () => box(ana, 'lemons').isChecked())

  // Two tabs over one queue.
  const p2 = await p.context().newPage()
  await p2.goto(p.site + at)
  await until('second tab', has(p2, 'dish soap', 'In cart (2)'))
  await down()
  await add(p, 'one'); await add(p2, 'two'); await nap(300)
  await up()
  await until('both tabs send once each', () => sql(`SELECT string_agg(name, ',' ORDER BY name) FROM list.items WHERE list_id='${id}' AND name IN ('one','two')`) === 'one,two', LONG)
  await until('both agree', async () => (await has(p, 'one', 'two')()) && (await has(p2, 'one', 'two')()) && !await status(p) && !await status(p2), LONG)
  await p2.close()

  // The canvas page is still at /, and the two keep their own caches.
  if (SWITCHED) await moved(p)
  check('caches of its own', (await p.evaluate(() => caches.keys())).every(k => k.startsWith('list-next-') || k.startsWith('release-')))

  // Coming across from the canvas page (BLOOD_WEB_TASKS.md, C7): on a device where this page has kept nothing yet, a tick and an add
  // made with no signal in the canvas page show here with no signal, waiting; once the server is back each is done once, and the
  // canvas page's copies and queue are gone. A trigger counts every write to the two items.
  sql(`SET client_min_messages = warning; CREATE TABLE IF NOT EXISTS carried_writes (name text, op text, at timestamptz DEFAULT clock_timestamp());
    CREATE OR REPLACE FUNCTION count_carried() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO carried_writes (name, op) VALUES (NEW.name, TG_OP); RETURN NEW; END $$;
    DROP TRIGGER IF EXISTS count_carried ON list.items;
    CREATE TRIGGER count_carried AFTER INSERT OR UPDATE ON list.items FOR EACH ROW WHEN (NEW.list_id = '${id}' AND NEW.name IN ('flour', 'pears')) EXECUTE FUNCTION count_carried()`)
  const brought = await person('list.family', 'admin@example.com', at)
  await until('the new page, once', has(brought, 'dish soap'))
  await ready(brought)
  await brought.goto(brought.site + (SWITCHED ? '/old/' : '') + `?list=${id}`)
  await until('the canvas page', async () => (await tree(brought)).includes('dish soap'))
  await brought.evaluate(() => caches.delete('list-next-data'))
  check('nothing kept here yet', !(await brought.evaluate(() => caches.has('list-next-data'))))
  await down()
  await canvasTap(brought, 'flour')
  await brought.fill('#add input', 'pears'); await brought.press('#add input', 'Enter')
  await until('both wait in the canvas page', async () => (await tree(brought)).includes('pears') && /2 waiting/.test(await canvasStatus(brought)))
  const canvas = () => brought.evaluate(id => ({ outbox: JSON.parse(localStorage.getItem('list.outbox') ?? '[]').map(w => `${w.method} ${w.path}`),
    view: localStorage.getItem(`list.kept.view ${id}`), lists: localStorage.getItem('list.kept.lists') }), id)
  const before = await canvas()
  check('the canvas page kept them', before.outbox.length === 2 && before.outbox[0].endsWith('/check') && before.outbox[1].endsWith('/items') && before.view?.includes('pears') && before.lists?.includes(name), before.outbox)
  await shot(brought, 'list-canvas-waiting')
  await brought.goto(`${brought.site}${at}`)
  await until('opened here with no server, the add is there and both wait', async () => (await has(brought, 'pears', 'In cart (3)')()) && /2 waiting to save/.test(await status(brought)), LONG)
  const gone = await canvas()
  check("the canvas page's copies and queue are gone", gone.outbox.length === 0 && gone.view === null && gone.lists === null, gone)
  check('the worker has its copy as its own', (await brought.evaluate(async id => (await (await caches.open('list-next-data')).match(`/api/lists/${id}`))?.text(), id)) === before.view)
  await shot(brought, 'list-preview-carried')
  await up()
  await until('the server has both', () => sql(`SELECT string_agg(name || checked, ',' ORDER BY name) FROM list.items WHERE list_id='${id}' AND name IN ('flour', 'pears') AND deleted_at IS NULL`) === 'flourtrue,pearsfalse', LONG)
  await until('nothing waits', async () => await status(brought) === '', LONG)
  await nap(1500)
  check('each was done once', sql(`SELECT string_agg(name || ' ' || op, ',' ORDER BY name) FROM carried_writes`) === 'flour UPDATE,pears INSERT', sql(`SELECT string_agg(name || ' ' || op || ' ' || at, ', ') FROM carried_writes`))
  check('and the canvas keys stay gone', JSON.stringify(await canvas()) === JSON.stringify(gone))
  sql('DROP TRIGGER count_carried ON list.items; DROP FUNCTION count_carried; DROP TABLE carried_writes')
  await brought.close()

  // Signing out forgets what's kept and what waits, so a change made with no signal is never sent.
  await down()
  await add(p, 'gone')
  await until('waits', async () => /waiting/.test(await status(p)), LONG)
  const warnings = []
  p.once('dialog', async d => { warnings.push(d.message()); await d.dismiss() })
  await p.getByRole('button', { name: 'Account' }).click()
  await p.click('#account >> text=Sign out')
  await until('warns before losing the change', () => warnings[0]?.includes("1 change hasn't been saved"))
  await p.reload()
  await until('cancel keeps the change on the device', has(p, 'gone'))
  p.once('dialog', async d => { warnings.push(d.message()); await d.accept() })
  await p.getByRole('button', { name: 'Account' }).click()
  await p.click('#account >> text=Sign out').catch(() => {})
  await until('asks again before discarding it', () => warnings.length === 2)
  await nap(800)
  await up()
  // The server was gone, so signing out itself didn't happen, but what waited is forgotten: the list is as the server has it.
  await p.goto(`${p.site}${at}`)
  await until('back, without what waited', async () => (await has(p, 'dish soap')()) && !(await words(p)).includes('gone') && await status(p) === '', LONG)

  // A read still on its way when signing out forgets what was kept doesn't keep it again when it comes. Asked from a file the
  // worker serves, so no page of the list is reading meanwhile and keeping what it reads, as it should while signed in.
  await p.goto(`${p.site}/next/app.webmanifest`)
  await until('the worker has the file page', () => p.evaluate(() => !!navigator.serviceWorker.controller))
  const holding = spawn('psql', ['-Xqc', 'BEGIN; LOCK TABLE list.items IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(1); COMMIT', DB], { stdio: 'ignore' })
  const held = new Promise(r => holding.on('exit', r))
  await until('the items are held', () => sql(`SELECT count(*) FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE c.relname = 'items' AND l.mode = 'AccessExclusiveLock' AND l.granted`) === '1')
  await p.evaluate(path => { window.late = fetch(path).then(r => r.status) }, `/api/lists/${id}`)
  // Not the server's own look for changes (list_prints), which may wait on them too.
  await until('a read waits for them', () => sql(`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query NOT LIKE '%md5(concat_ws%'`) !== '0')
  await p.evaluate(() => caches.delete('list-next-data'))
  await held
  check('the read is answered', await p.evaluate(() => window.late) === 200)
  check('and kept nothing', !(await p.evaluate(() => caches.keys())).includes('list-next-data'))
  await p.goto(`${p.site}${at}`)
  await until('back on the list', has(p, 'dish soap'))

  await p.getByRole('button', { name: 'Account' }).click()
  await p.click('#account >> text=Sign out')
  await until('signed out', () => p.evaluate(() => location.hostname.startsWith('auth.') || location.pathname === '/'))
  await p.goto(`${p.site}${at}`)
  await until('asks to sign in', has(p, 'Sign in to see your lists.'))
  await nap(1500)
  check('"gone" never sent', sql(`SELECT count(*) FROM list.items WHERE name='gone'`) === '0')
  const left = await p.evaluate(async () => ({ caches: await caches.keys(), dbs: (await indexedDB.databases?.())?.map(d => d.name) ?? [] }))
  check('nothing kept of who was here', !left.caches.includes('list-next-data'), JSON.stringify(left))
  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM list.parts WHERE item_id IN (SELECT id FROM list.items WHERE list_id='${id}'); DELETE FROM list.items WHERE list_id='${id}'; DELETE FROM list.lists WHERE id='${id}'`)
}, 120_000)
