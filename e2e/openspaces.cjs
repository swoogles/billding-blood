// OpenSpaces in a browser: topics come one at a time, votes and proposals are seen by everyone else there, and one room at one time goes to one topic.
const { run, down, up, sql, check, until, tree, tap, reach, shot, serverErrors } = require('./harness.cjs')
const crypto = require('crypto')

const ANA = 'ana@example.com', BO = 'bo@example.com', CY = 'cy@example.com', DEE = 'dee@example.com'
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const hasNot = (p, word) => async () => !(await tree(p)).includes(word)
const say = async (p, words) => { await p.fill('dialog input', words); await p.click('dialog [value=ok]') }
const event = async p => (await p.api('GET', '/api/event')).json()

run(async person => {
  sql(`TRUNCATE openspaces.discussions, openspaces.topic_votes, openspaces.discussion_events, openspaces.confirmed_actions CASCADE;
    DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com'; DELETE FROM auth.identities WHERE email LIKE '%@example.com';
    INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'app:openspaces', 'test'), ('${CY}', 'app:openspaces', 'test');
    INSERT INTO auth.identities (provider, subject, email, login, name) VALUES ('github', 'test-cy', '${CY}', 'cy-codes', 'Cy Young')`)
  const count = what => Number(sql(`SELECT count(*) FROM openspaces.${what}`))

  const ana = await person('openspaces', ANA)
  await until('nothing yet', has(ana, 'Topics', 'Nobody has proposed anything yet'))
  await tap(ana, 'Propose')
  await say(ana, 'Tea')
  await until('too short', async () => /at least 5/.test(await ana.innerText('dialog')))
  await say(ana, 'Tea or coffee')
  await until('hers', has(ana, 'Tea or coffee', 'You', '1 interested'))
  await until('saved', async () => count(`discussions WHERE topic = 'Tea or coffee' AND facilitator = '${ANA}' AND room_id IS NULL`) === 1)

  // Someone else, who's known by their GitHub name.
  const cy = await person('openspaces', CY)
  await until('one to weigh in on', has(cy, 'One topic to weigh in on', 'Tea or coffee', 'Interested', 'Not for me'))
  check('nobody is swayed', !(await tree(cy)).includes('1 interested'))
  check("no emails on others' pages", !(await (await cy.api('GET', '/api/event')).text()).includes('@'))
  await shot(cy, 'openspaces-one')
  await tap(cy, 'Interested')
  await until('then they see', has(cy, "You've weighed in", '2 interested'))
  await until('and so does Ana, by itself', has(ana, '2 interested'))
  check('by their GitHub login', sql(`SELECT github_username || ' ' || display_name FROM openspaces.users WHERE github_username LIKE 'cy%'`) === 'cy-codes Cy Young')

  // The schedule.
  await tap(cy, 'Schedule')
  await until('the schedule', has(cy, 'Mon, Mar 2', '10:20 to 11:10 · 4 rooms free'))
  await tap(cy, 'Propose')
  await cy.click('dialog [value=cancel], dialog button:has-text("Cancel")')
  const slot = Number(sql(`SELECT id FROM openspaces.time_slots WHERE room_id = 2 ORDER BY start_time LIMIT 1`))
  const place = { id: crypto.randomUUID(), title: 'Naming things', slot }
  check('proposed into a room', (await cy.api('POST', '/api/event/topics', place)).status() === 200)
  check('sent twice, there once', (await cy.api('POST', '/api/event/topics', place)).status() === 200 && count(`discussions WHERE topic = 'Naming things'`) === 1)
  await until('on the schedule', has(cy, 'Naming things', 'Hawk', '3 rooms free'))
  await shot(cy, 'openspaces-schedule')

  // Two people after one room.
  const bo = await person('openspaces', BO)
  await until('for Bo too', has(bo, '2 topics to weigh in on'))
  const other = Number(sql(`SELECT id FROM openspaces.time_slots WHERE room_id = 0 ORDER BY start_time LIMIT 1`))
  const race = await Promise.all([ana, bo, cy].map((p, i) => p.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: `Me first ${i}`, slot: other })))
  check('one gets the room', race.map(r => r.status()).sort().join() === '200,409,409', race.map(r => r.status()))
  check('no such time', (await bo.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: 'Nowhere to go', slot: 999999 })).status() === 404)
  check('too short for the server', (await bo.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: 'Tea', slot: 0 })).status() === 400)

  // Leading, renaming, and handing over.
  const tea = (await event(ana)).topics.find(t => t.title === 'Tea or coffee').id
  check("not someone else's to rename", (await bo.api('PUT', `/api/event/topics/${tea}/title`, { title: 'Bo was here' })).status() === 403)
  check('no such topic', (await bo.api('PUT', '/api/event/topics/12/vote', { interested: true })).status() === 404 && (await bo.api('PUT', '/api/event/topics/x/vote', { interested: true })).status() === 404)
  await ana.goto(`${ana.site}/?topic=${tea}`)
  await until('its own page', has(ana, 'You lead this one', '2 interested', 'Ana, Cy Young', 'No room or time yet'))
  await tap(ana, 'Rename')
  await say(ana, 'Tea, coffee or water')
  await until('renamed', has(ana, 'Tea, coffee or water'))
  await shot(ana, 'openspaces-topic')
  await until('for everyone', async () => (await event(cy)).topics.some(t => t.title === 'Tea, coffee or water'))
  await tap(ana, 'Not for me')
  await until('asked first', async () => /Hand it to Cy Young/.test(await ana.innerText('dialog')))
  await ana.click('dialog [value=ok]')
  await until('handed over', has(ana, 'Led by Cy Young', '1 interested'))
  await until("it's Cy's", async () => (await event(cy)).topics.find(t => t.id === tea).mine)
  check('nobody else, so it ends', (await cy.api('PUT', `/api/event/topics/${tea}/vote`, { interested: false })).status() === 200 && !(await event(cy)).topics.some(t => t.id === tea))
  check('kept in the table', count(`discussions WHERE id = ${tea} AND deleted_at IS NOT NULL`) === 1)
  await until('Ana is told', has(ana, 'Topics', 'Me first'))

  // What the Scala app's logs would say.
  check('what was asked', sql(`SELECT string_agg(event_type, ',' ORDER BY id) FROM openspaces.discussion_events WHERE topic_id = ${tea}`) === 'Add,Vote,Rename,Vote,Vote')
  check('what came of it', sql(`SELECT string_agg(action_type, ',' ORDER BY id) FROM openspaces.confirmed_actions WHERE payload::text LIKE '%${tea}%'`) === 'AddResult,Vote,Rename,FacilitatorChanged,Delete')
  const placed = JSON.parse(sql(`SELECT payload FROM openspaces.discussion_events WHERE event_type = 'AddWithRoomSlot' ORDER BY id LIMIT 1`)).AddWithRoomSlot
  check('with its place', placed.topic === 'Naming things' && placed.facilitator === 'cy-codes' && placed.roomSlot.room.name === 'Hawk' && /^2026-03-0\dT\d\d:\d\d$/.test(placed.roomSlot.timeSlot.startTime), placed)

  // Someone who may only look.
  const dee = await person('openspaces', DEE)
  await until('can look', has(dee, 'You can look around', 'Ask to take part', 'Naming things'))
  check('and no more', !(await tree(dee)).includes('Not for me') && (await dee.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: 'Let me in' })).status() === 403)
  await dee.goto((await event(dee)).ask)
  await until('may ask', async () => /Ask to use OpenSpaces/.test(await dee.innerText('body')) && await dee.isVisible('textarea'))
  const anyone = await person('openspaces')
  await until('signed out', has(anyone, 'Sign in to see the topics'))

  // A laptop.
  await bo.setViewportSize({ width: 1440, height: 860 })
  await bo.goto(`${bo.site}/?screen=schedule`)
  await until('on a laptop', has(bo, 'Schedule', 'King, Art Gallery, Hawk, Dance Hall', 'Naming things'))
  await shot(bo, 'openspaces-laptop')
  await tap(bo, 'Free')
  await say(bo, 'What a long name for a topic, which wants more than one line of a timetable')
  await until('proposed from the timetable', async () => count(`discussions WHERE topic LIKE 'What a long name%' AND time_slot_id IS NOT NULL`) === 1)
  await shot(bo, 'openspaces-laptop-long')
  await tap(bo, 'Naming things')
  await until('opened from it', has(bo, 'Led by Cy Young', 'in Hawk'))
  await bo.setViewportSize({ width: 400, height: 860 })

  // No signal: it opens, and what's done there is sent once there is.
  await bo.goto(`${bo.site}/`)
  await until('Bo is here', has(bo, 'Naming things', 'Interested'))
  await down()
  await tap(bo, 'Interested')
  await until('weighed in without the server', has(bo, "You've weighed in"))
  await up()
  await until('sent once it could be', async () => count(`topic_votes WHERE github_username = '${BO}' AND position = 'Interested'`) >= 1)
  check('no server errors', serverErrors().length === 0, serverErrors())
})
