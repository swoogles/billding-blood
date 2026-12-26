// OpenSpaces' live locations and demo guests in a browser. Locations: shared only on a tap (the device is asked once, fresh), seen by a second page, stopped, left
// behind when the page goes away, and expired by the server's own clock (a setting makes the two hours three seconds). Kept nowhere: not the page's storage, a table
// or the log. Demo guests: refused while the server isn't told OPENSPACES_CHAOS=on and for anyone who isn't an admin; with it, they go through the rules and logs
// real people do.
const { run, sql, check, until, tree, reach, nap, up, down, serverLog, serverErrors } = require('./harness.cjs')
const crypto = require('crypto')

const ANA = 'ana@example.com', BO = 'bo@example.com', CY = 'cy@example.com'
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const gone = (p, ...words) => async () => { const t = await tree(p); return words.every(w => !t.includes(w)) }
// Whether `words` are anywhere on the page, scrolling down and then up to them: only what's near the screen is in the tree, and
// what the demo guests add above moves the buttons out of it.
const somewhere = (p, words) => async () => {
  for (const down of [true, false]) { try { await reach(p, words, down, false); return true } catch {} }
  return false
}
const where = async p => (await p.api('GET', '/api/event/where')).json()
const demo = async p => (await p.api('GET', '/api/event/demo')).json()
// A device whose position is the page's `window.spot`, which counts how often it's asked and insists on a fresh fix.
const STUB = () => {
  if (window.asked !== undefined) return
  window.spot = { latitude: 12.3456, longitude: 78.9012, accuracy: 15 }
  window.asked = 0
  Object.defineProperty(navigator, 'geolocation', { value: {
    getCurrentPosition(ok, fail, options) {
      if (options.maximumAge !== 0) throw Error('expected a fresh fix')
      window.asked++
      ok({ coords: { ...window.spot } })
    },
    watchPosition() { throw Error('no background tracking') },
  } })
}
const asked = p => p.evaluate(() => window.asked)
const saved = p => p.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
const stubbed = new WeakSet()
const open = async (p, screen = 'activities') => { if (!stubbed.has(p)) { stubbed.add(p); await p.context().addInitScript(STUB) } await p.goto(`${p.site}/?screen=${screen}`) }

run(async person => {
  sql(`TRUNCATE openspaces.activities, openspaces.activity_interest, openspaces.activity_dismissal, openspaces.hackathon_projects, openspaces.hackathon_project_members,
      openspaces.lightning_talks, openspaces.confirmed_actions, openspaces.topic_votes, openspaces.discussion_events, openspaces.discussions CASCADE;
    DELETE FROM openspaces.users WHERE starts_with(github_username, 'demo-guest-');
    DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com'; DELETE FROM auth.identities WHERE email LIKE '%@example.com';
    INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'app:openspaces', 'test')`)
  const ana = await person('openspaces', ANA)
  const bo = await person('openspaces', BO)
  const cy = await person('openspaces', CY)
  await open(ana)
  await open(bo)
  await open(cy)
  await until('both see the screen', async () => (await has(ana, 'Where everyone is', 'Nobody is sharing right now')()) && await has(bo, 'Where everyone is')())
  await nap(1500)
  check('opening the page asks the device nothing', await asked(ana) === 0 && await asked(bo) === 0)
  check('made-up guests are off here', await has(ana, 'Made-up guests are off on this server')())
  check('and someone who is not an admin is shown none', await gone(bo, 'Demo guests')())

  // Sharing: one tap, one fresh fix, and the other page hears.
  await reach(ana, 'Share where I am')
  await until('she is on her own page', has(ana, 'You', 'min left'))
  await until('he sees her', has(bo, 'min left'))
  check('the device was asked once, on the tap', await asked(ana) === 1 && await asked(bo) === 0)
  const seen = (await where(bo)).people
  check('he sees her name, not her email, and about two hours', seen.length === 1 && !seen[0].name.includes('@') && !seen[0].mine && seen[0].minutes >= 118 && seen[0].minutes <= 120
    && seen[0].latitude === 12.3456 && seen[0].accuracy === 15, seen)
  check('hers is marked hers', (await where(ana)).people[0].mine)
  check('she is the only one who can see it, by page and not by storage', !(await saved(ana)).includes('12.3456') && !(await saved(bo)).includes('12.3456'))
  check('not in the event the pages keep', !JSON.stringify(await (await ana.api('GET', '/api/event')).json()).includes('12.3456'))
  check('not in the server log, and no error', !serverLog().includes('12.3456') && !serverLog().includes('78.9012') && serverErrors().length === 0)
  check('looking asks no one', await asked(bo) === 0)

  // Moving: another tap, another fix; the two hours don't start over.
  await ana.evaluate(() => { window.spot = { latitude: 12.4, longitude: 78.95, accuracy: 9 } })
  await reach(ana, 'Update my place')
  await until('the new place is shared', async () => (await where(bo)).people[0]?.latitude === 12.4)
  check('still one, with the time it had', (await where(bo)).people.length === 1 && (await where(bo)).people[0].minutes <= 120 && await asked(ana) === 2)

  // Permission: anyone signed in may look, only whoever is let in may share, and nothing that isn't a place is kept.
  check('someone not let in sees who is sharing', (await where(cy)).people.length === 1)
  const refused = await cy.api('PUT', '/api/event/where', { latitude: 1, longitude: 2, accuracy: 3 })
  check('but cannot share', refused.status() === 403 && (await where(bo)).people.length === 1)
  check('nor stop someone else', (await cy.api('DELETE', '/api/event/where')).status() === 403 && (await where(bo)).people.length === 1)
  for (const bad of [{ latitude: 91, longitude: 0, accuracy: 5 }, { latitude: 0, longitude: 181, accuracy: 5 }, { latitude: 0, longitude: 0, accuracy: -1 }, { latitude: 0, longitude: 0, accuracy: 1e9 }, { latitude: 'x' }]) {
    check('not a place: ' + JSON.stringify(bad), (await bo.api('PUT', '/api/event/where', bad)).status() === 400)
  }
  check('so he is not on the map', (await where(ana)).people.length === 1)

  // Stopping, by the one who shares, and by leaving.
  await reach(ana, 'Stop sharing')
  await until('he sees her gone', gone(bo, 'min left'))
  check('and so does the server', (await where(cy)).people.length === 0)
  await reach(bo, 'Share where I am')
  await until('she sees him', has(ana, 'min left'))
  await bo.goto('about:blank')
  await until('he left, and so did his place', async () => (await where(ana)).people.length === 0)
  await until('her page agrees', gone(ana, 'min left'))

  // Demo guests: the server isn't told they may run, so nothing starts, for an admin or anyone.
  check('an admin is told it is off', (await demo(ana)).allowed === false)
  const off = await ana.api('PUT', '/api/event/demo', { topics: true, projects: true })
  check('and cannot start them', off.status() === 403 && (await off.text()).includes('OPENSPACES_CHAOS=on') && (await ana.api('DELETE', '/api/event/demo')).status() === 403)
  const nope = await bo.api('PUT', '/api/event/demo', { topics: true })
  check('someone else is refused first, and not told why', nope.status() === 403 && !(await nope.text()).includes('OPENSPACES_CHAOS'))
  await nap(2500)
  check('no guest was made', sql(`SELECT count(*) FROM openspaces.users WHERE starts_with(github_username, 'demo-guest-')`) === '0')

  // Restarted allowing demo guests, and with a place lasting three seconds.
  await down()
  await up({ OPENSPACES_CHAOS: 'on', OPENSPACES_LOCATION_SECONDS: '3' })
  await open(ana)
  await open(bo)
  await until('back', has(ana, 'Where everyone is'))
  check('nobody is sharing after a restart: it lived only in memory', (await where(bo)).people.length === 0)
  await reach(ana, 'Share where I am')
  await until('he sees her', has(bo, 'min left'))
  const began = Date.now()
  await until('and then she expires, with no one doing anything', gone(bo, 'min left'), 6_000) // 3 s to expire, then up to a second for the server's next look and the page's
  check('after about three seconds', Date.now() - began >= 1500 && (await where(ana)).people.length === 0 && await gone(ana, 'min left')(), Date.now() - began)
  check('the log has no place', !serverLog().includes('12.3456'))

  // Demo guests: an admin starts them, they go the way people go, and clearing them away leaves everyone else's.
  check('an admin may now', (await demo(ana)).allowed === true && (await demo(bo)).allowed === false)
  check('someone else may not', (await bo.api('PUT', '/api/event/demo', { topics: true })).status() === 403 && (await demo(ana)).topics === false)
  const real = (await ana.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: 'A real topic' })).status()
  check('a real topic', real === 200)
  await reach(ana, 'Start demo topics')
  await until('the page says they run', somewhere(ana, 'Stop demo topics'))
  // One random thing a second, of four kinds, so three topics and three votes can take a while.
  await until('guests make topics and take part', () => Number(sql(`SELECT count(*) FROM openspaces.discussions WHERE starts_with(facilitator, 'demo-guest-')`)) >= 3 &&
    Number(sql(`SELECT count(*) FROM openspaces.topic_votes WHERE starts_with(github_username, 'demo-guest-')`)) >= 3, 30_000)
  check('made-up, plainly', sql(`SELECT bool_and(github_username ~ '^demo-guest-[0-9]+$') FROM openspaces.users WHERE starts_with(github_username, 'demo-guest-')`) === 't')
  const shape = who => sql(`SELECT string_agg(k, ',' ORDER BY k) FROM (SELECT DISTINCT jsonb_object_keys(payload->'AddResult'->'discussion') k FROM openspaces.confirmed_actions
    WHERE action_type = 'AddResult' AND ${who}) s`)
  check('their log lines have the shape a person\'s do', shape(`starts_with(actor, 'demo-guest-')`) === shape(`NOT starts_with(actor, 'demo-guest-')`) && shape(`true`).includes('interestedParties'), shape('true'))
  check('and the other log too', Number(sql(`SELECT count(*) FROM openspaces.discussion_events WHERE event_type = 'Add' AND starts_with(actor, 'demo-guest-')`)) >= 3)
  check('no two topics in one room', sql(`SELECT count(*) FROM (SELECT time_slot_id FROM openspaces.discussions WHERE deleted_at IS NULL AND time_slot_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) s`) === '0')
  await until('guests suggest and sign up too', () => Number(sql(`SELECT count(*) FROM openspaces.activities WHERE starts_with(creator, 'demo-guest-')`)) + Number(sql(`SELECT count(*) FROM openspaces.lightning_talks WHERE starts_with(speaker, 'demo-guest-')`)) > 0, 30_000)
  await reach(ana, 'Stop demo topics')
  await until('the page says they stopped', somewhere(ana, 'Start demo topics'))
  await nap(1500)
  const steady = sql(`SELECT count(*) FROM openspaces.confirmed_actions`)
  await nap(3000)
  check('they stopped', sql(`SELECT count(*) FROM openspaces.confirmed_actions`) === steady)
  await reach(ana, 'Start demo hackathon')
  await until('guests start and join projects', () => Number(sql(`SELECT count(*) FROM openspaces.hackathon_project_members WHERE starts_with(github_username, 'demo-guest-')`)) >= 2, 40_000)
  check('nobody is in two projects', sql(`SELECT count(*) FROM (SELECT github_username FROM openspaces.hackathon_project_members WHERE left_at IS NULL GROUP BY 1 HAVING count(*) > 1) s`) === '0')
  await reach(ana, 'Remove everything the demo guests made')
  await until('they are cleared away', () => sql(`SELECT count(*) FROM openspaces.users WHERE starts_with(github_username, 'demo-guest-')`) === '0')
  check('and stopped', (await demo(ana)).topics === false && (await demo(ana)).projects === false)
  check('everything they made went with them', sql(`SELECT (SELECT count(*) FROM openspaces.discussions WHERE starts_with(facilitator, 'demo-guest-')) + (SELECT count(*) FROM openspaces.topic_votes WHERE starts_with(github_username, 'demo-guest-'))
    + (SELECT count(*) FROM openspaces.confirmed_actions WHERE starts_with(actor, 'demo-guest-')) + (SELECT count(*) FROM openspaces.hackathon_project_members WHERE starts_with(github_username, 'demo-guest-'))`) === '0')
  check('the real topic stayed', sql(`SELECT count(*) FROM openspaces.discussions WHERE topic = 'A real topic' AND deleted_at IS NULL`) === '1')
  check('without trouble', serverErrors().length === 0, serverErrors().slice(0, 3))
}, 150_000)
