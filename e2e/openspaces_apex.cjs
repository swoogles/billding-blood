// OpenSpaces at the parent domain's address (APEX_APPS), as openspaces.billdingsoftware.com is beside openspaces.blood.billdingsoftware.com.
// Here the parent is apex.localhost, which the browser finds on this machine as it does any *.localhost. Only the listed app is answered
// there; signing in happens at the auth site as always, and comes back with a session of that address's own; live changes, the
// install manifest and the service worker work there; the bar leads to the other apps' usual addresses; and signing out signs it out.
const { run, down, up, sql, check, until, tree, signOut, ready, serverErrors, PORT } = require('./harness.cjs')
const http = require('http'), crypto = require('crypto')

const ANA = 'ana@example.com', BO = 'bo@example.com'
const APEX = 'openspaces.apex'
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
// What the server answers a request that names `host`, whatever the browser would make of it.
const statusAt = (host, path = '/') => new Promise((done, no) => {
  http.get({ host: '127.0.0.1', port: PORT, path, headers: { Host: `${host}:${PORT}` } }, r => { r.resume(); done(r.statusCode) }).on('error', no)
})

run(async person => {
  await down(); await up({ APEX_APPS: 'openspaces', APEX_DOMAIN: 'apex.localhost' })
  sql(`TRUNCATE openspaces.discussions, openspaces.topic_votes, openspaces.discussion_events, openspaces.confirmed_actions CASCADE;
    DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com';
    INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'app:openspaces', 'test')`)

  check('the listed app is answered at the parent domain', await statusAt('openspaces.apex.localhost') === 200)
  for (const host of ['lines.apex.localhost', 'apex.localhost', 'auth.apex.localhost', 'xopenspaces.apex.localhost', 'openspaces.apex.localhost.evil.test', 'list.family.apex.localhost']) {
    check(`nothing else there: ${host}`, await statusAt(host) === 404)
  }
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

  // Installs from here.
  check('its manifest', (await ana.api('GET', '/app.webmanifest')).ok())
  await ready(ana)

  // Signing out clears this address's session, and comes back here.
  await signOut(ana)
  await ana.waitForURL(u => u.host === `openspaces.apex.localhost:${PORT}`)
  check('signed out here', (await ana.api('GET', '/api/me')).status() === 401)
  check('the session is gone', !(await ana.context().cookies()).some(c => c.name === 'bb_session' && c.domain === 'openspaces.apex.localhost' && c.value))
  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
})
