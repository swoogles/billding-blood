// The shared worker's queue (web/blood-web/sw.js) under the Lists preview, by plain requests from its page: a named write the server answers
// at once is answered as it was; with the server stopped each waits (202, x-queued), survives a reload, and goes in order once it's back;
// what the server turns down is told once; each is done once; and a page keeps what it drew. Going offline is stopping the server: the
// worker doesn't see Playwright's setOffline.
//   node apps/list/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/list/tests/queue.cjs     (BROWSER=webkit)
const { HOME } = require('../../../e2e/next.cjs')('list')
const { run, sql, check, until, up, down, ready } = require('../../../e2e/harness.cjs')

run(async person => {
  const id = 'swq' + Date.now()
  sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','Q','packing')`)
  const p = await person('list.family', 'admin@example.com', HOME)
  await ready(p)
  await until('the worker is in charge', () => p.evaluate(() => !!navigator.serviceWorker.controller), 8000)
  const send = (method, path, body, op) => p.evaluate(async ([method, path, body, op]) => {
    const r = await fetch(path, { method, headers: { ...(op && { 'x-op': op }), ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
    return { status: r.status, queued: r.headers.get('x-queued'), text: await r.text() }
  }, [method, path, body, op]).catch(e => ({ status: -1, text: String(e) }))
  const refused = []
  const ask = async () => { const q = await p.evaluate(async () => (await fetch('/api/lists?queued')).json()); refused.push(...q.refused); return q }

  const a = await send('POST', `/api/lists/${id}/items`, { pieces: [{ id: `${id}-1`, text: 'socks' }] }, `${id}-op1`)
  check('answered as the server answered', a.status === 200 && JSON.parse(a.text).list.id === id, a)
  const plain = await send('POST', `/api/lists/${id}/items`, { pieces: [{ id: `${id}-0`, text: 'cap' }] })
  check('a write with no name goes straight through', plain.status === 200 && plain.queued === null, plain)
  await down()
  const b = await send('POST', `/api/lists/${id}/items`, { pieces: [{ id: `${id}-2`, text: 'hat' }] }, `${id}-op2`)
  const c = await send('POST', `/api/items/nothing-here/check`, null, `${id}-op3`)
  const d = await send('POST', `/api/items/${id}-1/check`, null, `${id}-op4`)
  check('with no signal each waits', b.status === 202 && c.status === 202 && d.status === 202 && d.queued === '3', [b, c, d])
  check('and says so', (await ask()).waiting === 3)
  await p.reload().catch(() => {})
  await up()
  await until('sent once the signal is back', async () => (await ask()).waiting === 0 && sql(`SELECT count(*) FROM list.items WHERE list_id='${id}'`) === '3', 10000)
  check('in order: the hat, then the tick', sql(`SELECT checked FROM list.items WHERE id='${id}-1'`) === 't')
  await ask()
  check('what was turned down is told, once', refused.length === 1 && refused[0].status === 404 && refused[0].path === '/api/items/nothing-here/check', refused)
  check('written down once each', sql(`SELECT count(*) FROM list.applied WHERE op LIKE '${id}-op%'`) === '3')
  const again = await send('POST', `/api/items/${id}-1/uncheck`, null, `${id}-op4`)
  check('the same name sent again is not done again', again.status === 200 && sql(`SELECT checked FROM list.items WHERE id='${id}-1'`) === 't', again)
  const kept = await p.evaluate(async id => {
    await fetch(`/api/lists/${id}?keep`, { method: 'PUT', body: '{"mine":1}' })
    return (await fetch(`/api/lists/${id}?kept`)).text()
  }, id)
  check('a page keeps what it drew', kept === '{"mine":1}', kept)
  check('a stream of news is never kept, so it opens', await p.evaluate(id => new Promise(done => {
    const es = new EventSource(`/api/lists/${id}/live`)
    es.onopen = () => { es.close(); done(true) }
    setTimeout(() => { es.close(); done(false) }, 3000)
  }), id))
  sql(`DELETE FROM list.parts WHERE item_id IN (SELECT id FROM list.items WHERE list_id='${id}'); DELETE FROM list.items WHERE list_id='${id}'; DELETE FROM list.lists WHERE id='${id}'`)
})
