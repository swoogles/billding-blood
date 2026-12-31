// The blood-web Lists while shopping and beyond (BLOOD_WEB_PLAN.md, Lists): the promises of e2e/display.cjs and e2e/cart_flight.cjs about
// the page (A to Z, then a section at a time on a trip, the fill of the cart, aisles, moving, Undo with no signal, Finish trip and its
// Undo), news of others' adds during a trip, the other kinds of list, making, renaming and archiving one, suggestions, and Siri's key and
// the shopping heads-up from e2e/lists.cjs.
//   node apps/list/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/list/tests/shopping.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, SWITCHED, words, has, press } = require('../../../e2e/next.cjs')('list')
const { run, up, down, sql, nap, check, until, shot, ready, pushAt, serverErrors, LONG } = require('../../../e2e/harness.cjs')

run(async person => {
  const id = `shop${Date.now()}`
  sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','Market','shopping');
       INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES
         ('a${id}','${id}','Oranges','o${id}','Produce','admin@example.com'), ('b${id}','${id}','Bagels','b${id}','Bakery','admin@example.com')`)
  const at = `${HOME}?list=${id}`
  const add = async (p, t) => { await p.fill('form.add input', t); await p.press('form.add input', 'Enter') }
  const box = (p, n) => p.getByRole('checkbox', { name: n, exact: true })
  const fill = p => p.evaluate(() => { const e = document.querySelector('.progress progress'); return e ? e.value / e.max : -1 })
  // A heading as a screen reader has it: "Produce, 1 left".
  const heading = (p, name) => () => p.evaluate(n => [...document.querySelectorAll('main h2')].some(h => h.textContent === n), name)
  const save = p => p.getByRole('button', { name: 'Save', exact: true }).click()
  const p = await person('list.family', 'admin@example.com', at)
  const barIcon = async name => {
    const button = p.locator('.actions').getByRole('button', { name, exact: true })
    check(`${name} keeps its name and shows a decorative icon`, await button.locator('svg[aria-hidden="true"] path').isVisible())
  }

  // A shop is everything from A to Z until someone starts shopping.
  await until('A to Z shows both', has(p, 'Oranges', 'Bagels', '2 left · 0 in cart'))
  let t = await words(p)
  check('A to Z without headings, in order', !t.includes('Produce') && t.indexOf('Bagels') < t.indexOf('Oranges'), t)
  check('the cart starts empty', await fill(p) === 0)
  await barIcon('Start shopping')
  await shot(p, 'shop-alphabetical')

  // Then one section at a time, from the first.
  await press(p, 'Start shopping')
  await until('Produce is the section shown', async () => (await heading(p, 'Produce, 1 left')()) && (await has(p, 'Change section', 'Finish trip')()) && !(await words(p)).includes('Bagels'))
  await until('the trip is on', () => sql(`SELECT count(*) FROM list.trips WHERE list_id='${id}' AND done_at IS NULL`) === '1')
  await barIcon('Finish trip')
  await barIcon('Change section')
  await press(p, 'Change section')
  await until('a choice of sections, with what each has left', async () => await p.getByRole('button', { name: 'Bakery · 1 left' }).isVisible() && await p.getByRole('button', { name: 'Produce · 1 left' }).isVisible())
  check("Bakery is in the second section's color", await p.getByRole('button', { name: 'Bakery · 1 left' }).evaluate(e => getComputedStyle(e).backgroundColor === 'rgb(255, 211, 151)'))
  await press(p, 'Cancel')

  // With no signal: ticking moves on to the next section, Undo stays, and the cart fills.
  await ready(p)
  await down()
  await box(p, 'Oranges').click()
  await until('on to Bakery, with Undo', async () => (await heading(p, 'Bakery, 1 left')()) && (await has(p, 'Bagels', 'Checked off Oranges')()) && await p.getByRole('button', { name: 'Undo', exact: true }).isVisible())
  await until('half full', async () => Math.abs(await fill(p) - .5) < .005)
  await press(p, 'In cart (1)')
  await until('the finished section under the cart', async () => (await heading(p, 'Completed sections')()) && await heading(p, 'Produce, complete')())
  await shot(p, 'shop-trip-cart')
  await box(p, 'Bagels').click()
  await until('full, and said so', async () => await fill(p) === 1 && await p.isVisible('.progress.complete'))
  await press(p, 'Undo')
  await until('Undo empties it again by one', async () => Math.abs(await fill(p) - .5) < .005)
  await press(p, 'Undo')
  await until('and again', async () => await fill(p) === 0)
  await until('back to Produce, Oranges unticked, Undo gone', async () => (await heading(p, 'Produce, 1 left')()) && !await box(p, 'Oranges').isChecked() && !await p.getByRole('button', { name: 'Undo', exact: true }).isVisible())
  await up()
  await until('the ticks and their undoing reach the server, in order', async () => sql(`SELECT checked::text FROM list.items WHERE id='a${id}'`) === 'false' &&
    sql(`SELECT checked::text FROM list.items WHERE id='b${id}'`) === 'false' && !await p.isVisible('.away'), LONG)

  // An aisle, asked for when something is ticked on a trip.
  await box(p, 'Oranges').click()
  await until('asks for its aisle', () => p.getByRole('button', { name: 'Aisle', exact: true }).isVisible())
  await press(p, 'Aisle')
  await p.getByLabel('Aisle', { exact: true }).fill('4')
  await save(p)
  await until('the aisle is kept', async () => JSON.parse(await (await p.api('GET', `/api/lists/${id}`)).text()).sections.flatMap(s => s.rows).find(r => r.name === 'Oranges').aisle === 4)
  await press(p, 'Undo')
  await until('unticked again', () => sql(`SELECT checked::text FROM list.items WHERE id='a${id}'`) === 'false')

  // Moving to another section, and back.
  await p.getByRole('button', { name: 'Edit Oranges', exact: true }).click()
  await p.getByLabel('Section', { exact: true }).selectOption('Frozen')
  await save(p)
  await until('moved', () => sql(`SELECT section FROM list.items WHERE id='a${id}'`) === 'Frozen')
  await press(p, 'Undo')
  await until('and back', () => sql(`SELECT section FROM list.items WHERE id='a${id}'`) === 'Produce')

  // News: what someone else adds during the trip is said, as whoever shops may be past its aisle.
  const ana = await person('list.family', 'ana@example.com', at)
  await until('ana sees who is shopping', has(ana, 'Admin shopping · '))
  await ana.api('POST', `/api/lists/${id}/items`, { pieces: [{ id: 'e' + id, text: 'eggs' }] })
  await until('told what she added', has(p, 'Ana added eggs'), LONG)
  await p.reload()
  await until('the trip survives a reload', has(p, 'Change section', 'Finish trip'))

  // Finish trip puts away what's in the cart, and Undo brings it and the trip back.
  await box(p, 'Oranges').click()
  await press(p, 'Finish trip')
  await until('back to A to Z, and said', async () => (await has(p, 'Cleared 1 checked item.', 'Start shopping')()) && !(await words(p)).includes('Change section'))
  await until('put away with the trip', () => sql(`SELECT count(*) FROM list.trips WHERE list_id='${id}' AND done_at IS NULL`) === '0' && sql(`SELECT bought_trip IS NOT NULL FROM list.items WHERE id='a${id}'`) === 't', LONG)
  await press(p, 'Undo')
  await until('Undo brings the trip back', () => sql(`SELECT count(*) FROM list.trips WHERE list_id='${id}' AND done_at IS NULL`) === '1' && sql(`SELECT bought_trip IS NULL FROM list.items WHERE id='a${id}'`) === 't', LONG)
  await until('and draws it', has(p, 'Finish trip'))
  await press(p, 'Finish trip')
  await until('done', () => sql(`SELECT count(*) FROM list.trips WHERE list_id='${id}' AND done_at IS NULL`) === '0', LONG)

  // What this list had before is offered as it's typed.
  await until('what it had is known', async () => JSON.parse(await (await p.api('GET', `/api/lists/${id}/suggestions`)).text()).includes('Oranges'))
  await p.reload()
  await until('reopened', has(p, 'Bagels'))
  await p.fill('form.add input', 'ora')
  await until('offered', () => p.getByRole('button', { name: 'Oranges', exact: true }).isVisible())
  await press(p, 'Oranges')
  await until('added from the offer', () => sql(`SELECT count(*) FROM list.items WHERE list_id='${id}' AND name='Oranges' AND bought_trip IS NULL AND deleted_at IS NULL`) === '1')
  check('and the box is empty', await p.inputValue('form.add input') === '')

  // A new list, of another kind: packing has Uncheck all.
  await p.getByRole('link', { name: 'Lists', exact: true }).click()
  await until('all the lists', has(p, 'New list', 'Market'))
  await barIcon('New list')
  await barIcon('Siri and heads-up')
  await press(p, 'New list')
  await p.getByLabel('Name', { exact: true }).fill('Camping')
  await p.getByLabel('Kind', { exact: true }).selectOption('Packing')
  await p.getByRole('button', { name: 'Make it', exact: true }).click()
  await until('the new list opens', async () => (await has(p, 'Camping', 'Nothing here yet')()) && new URL(p.url()).search.startsWith('?list='))
  const made = new URL(p.url()).searchParams.get('list')
  await until('made, as packing', () => sql(`SELECT name || '/' || kind FROM list.lists WHERE id='${made}'`) === 'Camping/packing')
  await add(p, 'tent, socks')
  await box(p, 'tent').click()
  await until('Uncheck all', () => p.getByRole('button', { name: 'Uncheck all (1)', exact: true }).isVisible())
  await barIcon('Uncheck all (1)')
  await press(p, 'Uncheck all (1)')
  await until('unticked', () => sql(`SELECT count(*) FROM list.items WHERE list_id='${made}' AND checked`) === '0')
  await press(p, 'Undo')
  await until('Undo ticks it again', () => sql(`SELECT count(*) FROM list.items WHERE list_id='${made}' AND checked`) === '1')

  // Renaming, another kind, and archiving with Undo.
  await press(p, 'Options')
  await p.getByLabel('Name', { exact: true }).fill('Camp trip')
  await p.getByLabel('Kind', { exact: true }).selectOption('To-do')
  await save(p)
  await until('renamed, as a to-do list', () => sql(`SELECT name || '/' || kind FROM list.lists WHERE id='${made}'`) === 'Camp trip/todo')
  await until('and drawn so', async () => await p.getByRole('heading', { level: 1 }).textContent() === 'Camp trip' && await p.getByRole('button', { name: 'Edit socks', exact: true }).isVisible() && await p.getByRole('button', { name: 'Done (1)' }).isVisible())
  await press(p, 'Options')
  await press(p, 'Archive')
  await until('archived', async () => (await has(p, 'Archived Camp trip')()) && sql(`SELECT archived::text FROM list.lists WHERE id='${made}'`) === 'true')
  await press(p, 'Undo')
  await until('Undo brings it back', () => sql(`SELECT archived::text FROM list.lists WHERE id='${made}'`) === 'false')
  await press(p, 'Options')
  await press(p, 'Archive')
  await until('archived again', () => sql(`SELECT archived::text FROM list.lists WHERE id='${made}'`) === 'true')
  await p.getByRole('link', { name: 'Lists', exact: true }).click()
  await until('under Archived', async () => { const t = await words(p); return t.includes('Archived') && t.indexOf('Archived') < t.indexOf('Camp trip') })

  // Gifts go under the person they're for.
  sql(`INSERT INTO list.lists (id,name,kind) VALUES ('g${id}','Birthdays','gifts')`)
  await p.goto(`${p.site}${HOME}?list=g${id}`)
  await until('a gift list', has(p, 'Birthdays', 'Nothing here yet'))
  await add(p, 'candle, ana: scarf, book')
  await until('under Anyone and Ana', async () => await p.getByRole('heading', { name: 'Anyone' }).isVisible() && await p.getByRole('heading', { name: 'Ana' }).isVisible())
  await until('all three kept', () => sql(`SELECT string_agg(name, ',' ORDER BY name) FROM list.items WHERE list_id='g${id}'`) === 'book,candle,scarf')

  // Siri: a key made once and shown once, and turned off.
  await p.getByRole('link', { name: 'Lists', exact: true }).click()
  await press(p, 'Siri and heads-up')
  await press(p, 'Make a Shortcut key')
  await press(p, 'Make a key')
  await until('the key is shown', () => p.getByLabel('Key', { exact: true }).isVisible())
  const key = await p.inputValue('input[name=key]')
  check('a key is list_ and 43 characters', /^list_[A-Za-z0-9_-]{43}$/.test(key), key)
  await press(p, 'Done')
  await press(p, 'Siri and heads-up')
  await press(p, 'How to set up Siri')
  await until('how, in words', has(p, 'Get Contents of URL'))
  await press(p, 'Done')
  await press(p, 'Siri and heads-up')
  await press(p, 'Turn off my Shortcut key')
  await until('turned off', async () => (await has(p, 'Shortcut key turned off.')()) && sql(`SELECT count(*) FROM list.shortcut_keys WHERE email='admin@example.com'`) === '0')

  // The heads-up, through this page's own worker, which shows it (web/parts/push.js). Playwright can't grant push, so the
  // registration is faked once the real one is there.
  await until("this page's own worker", () => p.evaluate(async () => (await navigator.serviceWorker.getRegistration(SWITCHED ? '/' : '/next/'))?.scope.endsWith(SWITCHED ? '/' : '/next/')))
  check('it shows pushes', (await (await p.request.get(`${new URL(p.url()).origin}${SWITCHED ? '/sw.js' : '/next/sw.js'}`)).text()).includes("addEventListener('push'"))
  await p.evaluate(endpoint => {
    window.subscribedWith = []
    const sub = { endpoint, unsubscribe: async () => { window.unsubscribed = true; return true } }
    const registration = { pushManager: { getSubscription: async () => sub, subscribe: async o => { window.subscribedWith.push(o.applicationServerKey); return sub } } }
    window.PushManager ??= function () {}
    navigator.serviceWorker.getRegistration = async scope => (window.askedOf = scope, registration)
  }, pushAt('/admin'))
  await press(p, 'Siri and heads-up')
  await p.getByRole('button', { name: 'Tell me when someone starts shopping' }).click()
  await until('on', async () => (await has(p, "You'll hear when someone starts shopping.")()) && sql(`SELECT count(*) FROM list.push_subscriptions WHERE owner='admin@example.com'`) === '1')
  check("through this page's own worker", await p.evaluate(() => window.askedOf) === (SWITCHED ? '/' : '/next/'))
  check('subscribed with the key the server signs by', (await p.evaluate(() => window.subscribedWith)).join() === await (await p.api('GET', '/api/push/key')).json())
  await press(p, 'Siri and heads-up')
  await p.getByRole('button', { name: 'Stop telling me' }).click()
  await until('off', async () => (await has(p, "You won't be told when someone shops.")()) && sql(`SELECT count(*) FROM list.push_subscriptions WHERE owner='admin@example.com'`) === '0')
  check('and the browser lets go too', await p.evaluate(() => window.unsubscribed === true))
  check('no server errors', serverErrors().length === 0, serverErrors())
}, 120_000)
