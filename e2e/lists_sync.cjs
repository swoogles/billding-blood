// Lists' sync promises (BLOOD_WEB_PLAN.md, Milestone L): a named change (x-op) is done once however often it's sent,
// a removal wins over a change made at the same time and says who, the last change to arrive is kept and says who made
// it, and Uncheck all leaves what it wasn't shown.
const { run, sql, check, until, tree } = require('./harness.cjs')

run(async person => {
  const id = 'sync' + Date.now()
  sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','Sync ${id.slice(-4)}','packing')`)
  const me = await person('list.family', 'admin@example.com', '/?list=' + id), ana = await person('list.family', 'ana@example.com', '/?list=' + id)
  await until('the list opens', async () => (await tree(me)).includes('Nothing here yet'))
  // As a page's outbox sends it.
  const send = (p, method, path, body, op) => p.evaluate(async ([method, path, body, op]) => {
    const r = await fetch(path, { method, headers: { ...(op && { 'x-op': op }), ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
    return { status: r.status, text: await r.text() }
  }, [method, path, body, op])
  const row = (view, item) => JSON.parse(view).sections.flatMap(s => s.rows).find(r => r.id === item)
  const one = (q) => sql(q)

  await send(me, 'POST', `/api/lists/${id}/items`, { pieces: [{ id: `${id}-a`, text: 'socks' }, { id: `${id}-b`, text: 'hat' }, { id: `${id}-c`, text: 'boots' }] })
  // Ticked, unticked by Ana, then the first tick sent again as after a lost answer: Ana's untick stands.
  check('a tick is done', (await send(me, 'POST', `/api/items/${id}-a/check`, null, 'op-tick-1')).status === 200)
  await send(ana, 'POST', `/api/items/${id}-a/uncheck`, null, 'op-untick-1')
  const again = await send(me, 'POST', `/api/items/${id}-a/check`, null, 'op-tick-1')
  check('a tick sent again is not done again', again.status === 200 && one(`SELECT checked FROM list.items WHERE id='${id}-a'`) === 'f', again)
  check('the same name from someone else is theirs', (await send(ana, 'POST', `/api/items/${id}-a/check`, null, 'op-tick-1')).status === 200 && one(`SELECT checked FROM list.items WHERE id='${id}-a'`) === 't')
  check('a name that isn\'t one is turned down', (await send(me, 'POST', `/api/items/${id}-a/check`, null, 'op.1')).status === 400)

  // Uncheck all sent late leaves what was ticked after the page looked.
  await send(me, 'POST', `/api/items/${id}-b/check`)
  const off = await send(me, 'POST', `/api/lists/${id}/uncheck-all`, { ids: [`${id}-b`] }, 'op-off-1')
  check('Uncheck all with what it saw unticks only that', off.status === 200 && JSON.stringify(JSON.parse(off.text).ids) === JSON.stringify([`${id}-b`]) && one(`SELECT checked FROM list.items WHERE id='${id}-a'`) === 't', off)
  const offAgain = await send(me, 'POST', `/api/lists/${id}/uncheck-all`, { ids: [`${id}-b`] }, 'op-off-1')
  check('sent again, it says what it unticked the first time', JSON.stringify(JSON.parse(offAgain.text).ids) === JSON.stringify([`${id}-b`]), offAgain)
  const all = await send(me, 'POST', `/api/lists/${id}/uncheck-all`)
  check('one from an older page still unticks everything', JSON.parse(all.text).ids.includes(`${id}-a`) && one(`SELECT count(*) FROM list.items WHERE list_id='${id}' AND checked`) === '0')

  // The last change to arrive is kept, and says who made it; each counts up the item's rev.
  const before = row((await send(me, 'GET', `/api/lists/${id}`)).text, `${id}-c`).rev
  await send(me, 'PUT', `/api/items/${id}-c`, { name: 'Wool boots' }, 'op-name-1')
  const renamed = await send(ana, 'PUT', `/api/items/${id}-c`, { name: 'Rain boots' }, 'op-name-2')
  const c = row(renamed.text, `${id}-c`)
  check('the last rename stays, and says who', c.name === 'Rain boots' && c.editedBy === 'Ana' && c.rev > before, c)
  await send(me, 'PUT', `/api/items/${id}-c`, { name: 'Wool boots' }, 'op-name-1')
  check('a rename sent again does not undo a later one', one(`SELECT name FROM list.items WHERE id='${id}-c'`) === 'Rain boots')

  // A removal wins over a change made at the same time, and the one who made it hears who removed it.
  await send(ana, 'DELETE', `/api/items/${id}-c`, null, 'op-gone-1')
  const late = await send(me, 'PUT', `/api/items/${id}-c`, { note: 'size 9' }, 'op-note-1')
  check('a change to something removed is turned down, saying who', late.status === 409 && late.text === 'Ana removed that.', late)
  const tick = await send(me, 'POST', `/api/items/${id}-c/check`, null, 'op-tick-2')
  check('so is a tick', tick.status === 409 && tick.text === 'Ana removed that.', tick)
  // What was turned down wasn't written down, so once it's back the same change goes through.
  await send(ana, 'POST', `/api/items/${id}-c/restore`, null, 'op-back-1')
  const now = await send(me, 'PUT', `/api/items/${id}-c`, { note: 'size 9' }, 'op-note-1')
  check('a change turned down and sent again later is done then', now.status === 200 && row(now.text, `${id}-c`).note === 'size 9', now)
  check('every named change is written down once', one(`SELECT count(*) FROM list.applied WHERE op LIKE 'op-%'`) === '9')

  // Done sent again says the same trip and count, and puts nothing more away.
  await send(me, 'POST', `/api/items/${id}-a/check`)
  const done = JSON.parse((await send(me, 'POST', `/api/lists/${id}/done`, { tripId: `${id}-t` }, 'op-done-1')).text)
  await send(ana, 'POST', `/api/items/${id}-b/check`)
  const doneAgain = JSON.parse((await send(me, 'POST', `/api/lists/${id}/done`, { tripId: `${id}-t2` }, 'op-done-1')).text)
  check('Done sent again says what it did', done.count === 1 && doneAgain.tripId === done.tripId && doneAgain.count === 1 && one(`SELECT checked FROM list.items WHERE id='${id}-b'`) === 't', doneAgain)
})
