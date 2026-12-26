// OpenSpaces at the parent domain's address (APEX_APPS), as openspaces.billdingsoftware.com is beside openspaces.blood.billdingsoftware.com.
// Here the parent is apex.localhost, which the browser finds on this machine as it does any *.localhost. Only the listed app is answered
// there; signing in happens at the auth site as always, and comes back with a session of that address's own; live changes, the
// install manifest and the service worker work there; proposing and voting there reach a page at the usual address; the bar leads to the other apps' usual addresses; and signing out signs it out.
const { run, down, up, sql, check, until, tree, tap, signOut, ready, serverErrors, oldSayings, PORT } = require('./harness.cjs')
const http = require('http'), crypto = require('crypto')

const ANA = 'ana@example.com', BO = 'bo@example.com'
const APEX = 'openspaces.apex'
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
// What the server answers a request that names `host`, whatever the browser would make of it.
const statusAt = (host, path = '/') => new Promise((done, no) => {
  http.get({ host: '127.0.0.1', port: PORT, path, headers: { Host: `${host}:${PORT}` } }, r => { r.resume(); done(r.statusCode) }).on('error', no)
})

run(async person => {
  await down(); await up({ APEX_APPS: 'openspaces,bus,traffic,sayings', APEX_DOMAIN: 'apex.localhost' })
  const rpc = (host, method, params = {}, origin = host) => new Promise((resolve, reject) => {
    const headers = { Host: `${host}:${PORT}`, Origin: `http://${origin}:${PORT}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }
    http.request({ host: '127.0.0.1', port: PORT, path: '/mcp', method: 'POST', headers }, r => {
      let body = ''
      r.on('data', chunk => { body += chunk })
      r.on('end', () => resolve({ status: r.statusCode, body }))
    }).on('error', reject).end(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }))
  })
  for (const [app, tool] of [['bus', 'next_bus'], ['traffic', 'compare_ring_traffic']]) {
    const host = `${app}.apex.localhost`
    const listed = await rpc(host, 'tools/list')
    check(`${app} public tools`, listed.status === 200 && JSON.parse(listed.body).result.tools.some(t => t.name === tool))
    check(`${app} rejects another origin`, (await rpc(host, 'tools/list', {}, 'other.localhost')).status === 403)
    check(`${app} rejects lookalikes`, (await rpc(`x${host}`, 'tools/list')).status === 404)
  }
  const trip = await rpc('bus.apex.localhost', 'tools/call', { name: 'next_bus', arguments: { from: 'Rec Center', to: 'Safeway' } })
  check('save to the plan on this origin', JSON.parse(trip.body).result.structuredContent.planUrl.startsWith(`http://bus.apex.localhost:${PORT}/?plan=`))
  sql(`TRUNCATE openspaces.discussions, openspaces.topic_votes, openspaces.discussion_events, openspaces.confirmed_actions CASCADE;
    DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com';
    INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'app:openspaces', 'test')`)

  check('the listed app is answered at the parent domain', await statusAt('openspaces.apex.localhost') === 200)
  for (const host of ['lines.apex.localhost', 'apex.localhost', 'auth.apex.localhost', 'xopenspaces.apex.localhost', 'openspaces.apex.localhost.evil.test', 'list.family.apex.localhost']) {
    check(`nothing else there: ${host}`, await statusAt(host) === 404)
  }
  // Sayings is listed, so its old address moves along with it, at both domains.
  check('sayings is answered there', await statusAt('sayings.apex.localhost') === 200)
  await oldSayings('apex.localhost'); await oldSayings('localhost')
  check('and still at its usual address', await statusAt('openspaces.localhost') === 200)

  // Signing in at the auth site, back to this address with a session of its own.
  const ana = await person(APEX, ANA)
  check('back at the parent domain', new URL(ana.url()).host === `openspaces.apex.localhost:${PORT}`, ana.url())
  await until('the topics', has(ana, 'Topics'))
  const cookies = await ana.context().cookies()
  const sessionAt = host => cookies.some(c => c.name === 'bb_session' && c.domain === host && c.value)
  check("a session on this address's own", sessionAt('openspaces.apex.localhost'))
  check('none for the usual address', !sessionAt('openspaces.localhost') && !sessionAt('.localhost'))
  check('who they are, here', (await (await ana.api('GET', '/api/me')).json()).email === ANA)
  const handoff = await ana.api('GET', '/auth/callback?ask=x&code=y')
  check('a made-up handoff signs nobody in', handoff.status() === 400)

  // The bar: this app stays here, the others are at theirs.
  const menu = await (await ana.api('GET', '/api/apps')).json()
  const url = name => menu.apps.find(a => a.name === name)?.url
  check('the bar leads back here for this app', url('openspaces') === `http://openspaces.apex.localhost:${PORT}/`, url('openspaces'))
  check('and to the usual address for the others', url('lines') === `http://lines.localhost:${PORT}/` && menu.home === `http://localhost:${PORT}/`, menu)

  // A change made at the usual address reaches this page by itself, over the live stream.
  const bo = await person('openspaces', BO)
  check('proposed at the usual address', (await bo.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: 'Naming things', slot: 0 })).status() === 200)
  await until('heard here, by itself', has(ana, 'Naming things'))

  // And the other way: proposing and voting through the page here, which the usual address hears of by itself.
  const count = what => Number(sql(`SELECT count(*) FROM openspaces.${what}`))
  await until('one to weigh in on here', has(ana, 'Naming things', 'Interested'))
  await tap(ana, 'Interested')
  await until('her vote, saved', async () => count(`topic_votes v JOIN openspaces.discussions d ON d.id = v.topic_id WHERE d.topic = 'Naming things' AND v.github_username = '${ANA}' AND v.position = 'Interested'`) === 1)
  await until('Bo sees it at the usual address, by itself', has(bo, 'Naming things', '2 interested'))
  await tap(ana, 'Propose')
  await ana.fill('dialog input', 'Tea or coffee')
  await ana.click('dialog [value=ok]')
  await until('her topic, saved', async () => count(`discussions WHERE topic = 'Tea or coffee' AND facilitator = '${ANA}' AND deleted_at IS NULL`) === 1)
  check('with her own vote', count(`topic_votes v JOIN openspaces.discussions d ON d.id = v.topic_id WHERE d.topic = 'Tea or coffee' AND v.github_username = '${ANA}'`) === 1)
  check('and in the log as a person\'s', count(`discussion_events WHERE event_type = 'Add' AND actor = '${ANA}'`) >= 1)
  await until('Bo hears of her topic too', has(bo, 'Tea or coffee'))

  // Installs from here.
  check('its manifest', (await ana.api('GET', '/app.webmanifest')).ok())
  await ready(ana)

  // Signing out clears this address's session, and comes back here.
  // It starts and ends at this address, so the address alone can't say it's done.
  // Each hop of the redirects is a navigation request of its own.
  const went = []
  ana.on('request', r => { if (r.isNavigationRequest() && r.frame() === ana.mainFrame()) went.push(new URL(r.url()).host) })
  await signOut(ana)
  await until('signed out here', async () => (await ana.api('GET', '/api/me')).status() === 401)
  const apexHost = `openspaces.apex.localhost:${PORT}`, authHost = `auth.localhost:${PORT}`
  await until('by way of the auth site, back to this address', async () => went.includes(authHost) && went.at(-1) === apexHost && went.indexOf(authHost) < went.lastIndexOf(apexHost))
  check('the session is gone', !(await ana.context().cookies()).some(c => c.name === 'bb_session' && c.domain === 'openspaces.apex.localhost' && c.value))
  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
})
