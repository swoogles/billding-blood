// One person's Help in both versions, on one database: each has to read all that the other writes, since what won't open is
// lost to that version. Needs what both.cjs does: DB=billding_both node e2e/both_help.cjs
const { run, scalaUp, sql, check, until } = require('./harness.cjs')
const fs = require('fs')
if (!process.env.DB) throw Error('Set DB to a database of its own: this changes who may use what in it')

const ME = 'both@example.com', BLOOD = 'http://help.localhost:8090', SCALA = 'http://help.localhost:8080'

run(async person => {
  await scalaUp()
  sql(`DELETE FROM help.people WHERE owner = '${ME}'; DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email = '${ME}'; INSERT INTO auth.grants VALUES ('${ME}', 'app:help', 'test')`)
  const p = await person('help', ME)
  await p.goto(`${SCALA}/auth/signin`)
  await p.fill('form[action="/dev-login"] input[name=email]', ME)
  await p.click('form[action="/dev-login"] button')
  await p.waitForURL(`${SCALA}/**`)
  const ask = async (site, method, path, data) => {
    const r = await p.context().request.fetch(site + path, { method, data, headers: { origin: site } })
    if (!r.ok()) throw Error(`${method} ${site}${path.slice(0, 20)}: ${r.status()} ${(await r.text()).slice(0, 200)}`)
    return r
  }
  // As each says it, whatever the order, with nothing and null the same.
  const told = v => Array.isArray(v) ? v.map(told) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== null).map(k => [k, told(v[k])])) : v
  const same = async what => {
    const [s, b] = [await (await ask(SCALA, 'GET', '/api/me')).json(), await (await ask(BLOOD, 'GET', '/api/help')).json()]
    check(`${what}: both have it`, JSON.stringify(told(s)) === JSON.stringify(told(b)), { scala: s, blood: b })
    return b
  }
  const blood = async c => { await ask(BLOOD, 'PUT', `/api/help/${(await (await ask(BLOOD, 'GET', '/api/help')).json()).revision}`, c) }
  const scala = async c => { await ask(SCALA, 'PUT', `/api/me/${(await (await ask(SCALA, 'GET', '/api/me')).json()).revision}`, c) }

  let s = await same('a record made here')
  await blood({ Record: { group: 1, word: 'Wobblish "é" 😀' } })
  s = await same('a check-in')
  await scala({ Note: { at: s.moments[0].at, prompt: 'What now?', note: 'Two\nlines' } })
  s = await same('its note, from Scala')
  await blood({ Edit: { library: { ...s.library, friends: [{ name: 'Ben', phone: '5550100199' }], cards: [{ text: 'Go outside', group: 1 }, { text: 'Any time' }] } } })
  s = await same('cards and a friend')
  check('all there', s.library.cards.length === 2 && s.library.friends.length === 1 && s.moments[0].note === 'Two\nlines')
  await blood({ Daily: { schedule: { time: '09:30', zone: 'America/Denver' } } })
  await same('a reminder')
  await scala({ Edit: { library: { ...s.library, cards: [] } } })
  await same('a change in Scala')

  // A PDF each way, with the same passages found.
  const file = process.env.PDF && fs.readFileSync(process.env.PDF)
  if (!file) console.log('skip PDFs: PDF names none')
  else {
    s = await (await ask(BLOOD, 'GET', '/api/help')).json()
    const at = `/api/help-files/${s.revision}/${require('crypto').randomUUID()}`
    await ask(BLOOD, 'PUT', `${at}?from=0`, file)
    const kept = await (await ask(BLOOD, 'POST', at, { name: 'one.pdf', size: file.length })).json()
    await same('a PDF')
    check('Scala opens it', (await (await ask(SCALA, 'GET', `/api/documents/${kept.document.id}`)).body()).equals(file))
    const theirs = await (await ask(SCALA, 'GET', `/api/documents/${kept.document.id}/excerpts`)).json()
    check('with much the same passages', kept.excerpts.length > 0 && theirs.filter(t => kept.excerpts.includes(t)).length >= theirs.length / 2, { theirs, ours: kept.excerpts })
    const up = await (await ask(SCALA, 'PUT', `/api/documents/${kept.state.revision}`, { name: 'two.pdf', base64: file.toString('base64') })).json()
    check('and here opens Scala\'s', (await (await ask(BLOOD, 'GET', `/api/help-files/${up.document.id}`)).body()).equals(file))
    await same('two PDFs')
  }
})
