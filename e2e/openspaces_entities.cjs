// OpenSpaces' activities, hackathon projects and lightning talks in a browser: who may change what, what the Scala app's tables and logs end up with,
// and activities as rows of the schedule.
const { run, sql, check, until, tree, tap, shot, serverErrors } = require('./harness.cjs')
const crypto = require('crypto')

const ANA = 'ana@example.com', BO = 'bo@example.com', CY = 'cy@example.com', DEE = 'dee@example.com'
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const event = async p => (await p.api('GET', '/api/event')).json()
const fillForm = async (p, words, day, time) => {
  await p.fill('dialog input[type=text], dialog input:not([type])', words)
  if (day) await p.fill('dialog input[type=date]', day)
  if (time) await p.fill('dialog input[type=time]', time)
  await p.click('dialog [value=ok]')
}
const post = (p, path, data) => p.api('POST', `/api/event/${path}`, data)
const put = (p, path, data) => p.api('PUT', `/api/event/${path}`, data ?? {})
const id = () => crypto.randomUUID()

run(async person => {
  sql(`TRUNCATE openspaces.activities, openspaces.activity_interest, openspaces.activity_dismissal, openspaces.hackathon_projects, openspaces.hackathon_project_members,
      openspaces.lightning_talks, openspaces.confirmed_actions CASCADE;
    DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com'; DELETE FROM auth.identities WHERE email LIKE '%@example.com';
    INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'app:openspaces', 'test'), ('${CY}', 'app:openspaces', 'test');
    INSERT INTO auth.identities (provider, subject, email, login, name) VALUES ('github', 'test-cy', '${CY}', 'cy-codes', 'Cy Young')`)
  const count = what => Number(sql(`SELECT count(*) FROM openspaces.${what}`))
  const logged = (entity, where = 'true') => sql(`SELECT string_agg(action_type, ',' ORDER BY id) FROM openspaces.confirmed_actions WHERE entity_type = '${entity}' AND ${where}`)
  const first = sql(`SELECT to_char(min(start_time), 'YYYY-MM-DD"T"HH24:MI') FROM openspaces.time_slots`)
  const [day, time] = [first.slice(0, 10), first.slice(11)]

  const ana = await person('openspaces', ANA)
  const cy = await person('openspaces', CY)
  const bo = await person('openspaces', BO)

  // Activities: made in a form, within three days of the conference's slots.
  await ana.goto(`${ana.site}/?screen=activities`)
  await until('none yet', has(ana, 'Activities', 'Lightning talks', 'Nothing suggested yet'))
  await tap(ana, 'Suggest')
  await fillForm(ana, 'Hi', day, '12:00')
  await until('too short', async () => /at least 3/.test(await ana.innerText('dialog')))
  await fillForm(ana, 'Walk to the falls', '2030-06-01', '12:00')
  await until('too far off', async () => /within 3 days/.test(await ana.innerText('dialog')))
  await fillForm(ana, 'Walk to the falls', day, '12:00')
  await until('hers', has(ana, 'Walk to the falls', 'You', '1 interested'))
  const walk = sql(`SELECT id FROM openspaces.activities WHERE description = 'Walk to the falls'`)
  check('saved as the Scala app saves it', sql(`SELECT creator || ' ' || to_char(event_time, 'YYYY-MM-DD"T"HH24:MI') || ' ' || (deleted_at IS NULL) || ' ' || (slack_thread_ts IS NULL) FROM openspaces.activities WHERE id = ${walk}`) === `${ANA} ${day}T12:00 true true`)
  check('she is interested', count(`activity_interest WHERE activity_id = ${walk} AND github_username = '${ANA}'`) === 1)
  const created = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE entity_type = 'Activity' AND action_type = 'Created'`)).Created.activity
  check('what the log says', created.description === 'Walk to the falls' && created.creator === ANA && created.eventTime === `${day}T12:00` && created.members.length === 1 && created.members[0].person === ANA
    && typeof created.createdAtEpochMs === 'number' && Array.isArray(created.dismissedBy) && !('slackThreadUrl' in created), created)
  check('by the one who did it', sql(`SELECT actor FROM openspaces.confirmed_actions WHERE action_type = 'Created'`) === ANA)
  const same = { id: id(), text: 'Board games', at: `${day}T19:00` }
  check('sent twice, there once', (await post(ana, 'activities', same)).status() === 200 && (await post(ana, 'activities', same)).status() === 200 && count(`activities WHERE description = 'Board games'`) === 1)
  check('not near the conference', (await post(ana, 'activities', { id: id(), text: 'Far away', at: '2030-06-01T12:00' })).status() === 400)
  check('not a time', (await post(ana, 'activities', { id: id(), text: 'No time', at: 'soon' })).status() === 400)
  check('too short for the server', (await post(ana, 'activities', { id: id(), text: 'Hi', at: `${day}T12:00` })).status() === 400)
  check('and not too long', (await post(ana, 'activities', { id: id(), text: 'x'.repeat(121), at: `${day}T12:00` })).status() === 400)

  // Weighing in: yes or no, and no is remembered.
  await cy.goto(`${cy.site}/?screen=activities`)
  await until('one at a time', has(cy, '2 activities to weigh in on', 'Walk to the falls', 'Interested', 'Not for me'))
  check('nobody is swayed', !(await tree(cy)).includes('1 interested'))
  await shot(cy, 'openspaces-activities')
  await tap(cy, 'Interested')
  await until('then they see', has(cy, "You've weighed in", '2 interested'))
  await until('and so does Ana', has(ana, '2 interested'))
  check('interest is a row', count(`activity_interest WHERE activity_id = ${walk} AND github_username = 'cy-codes'`) === 1)
  check('said twice, interested once', (await put(cy, `activities/${walk}/interest`, { interested: true })).status() === 200 && count(`activity_interest WHERE activity_id = ${walk}`) === 2 && logged('Activity', `payload::text LIKE '%${walk}%'`) === 'Created,InterestSet')
  const set = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE action_type = 'InterestSet'`)).InterestSet
  check('with who and when', set.activityId === Number(walk) && set.person === 'cy-codes' && set.interested === true && typeof set.joinedAtEpochMs === 'number' && !('newOwner' in set), set)
  check('Bo says no', (await put(bo, `activities/${walk}/interest`, { interested: false })).status() === 200)
  check('remembered', count(`activity_dismissal WHERE activity_id = ${walk} AND github_username = '${BO}'`) === 1 && count(`activity_interest WHERE activity_id = ${walk} AND github_username = '${BO}'`) === 0)
  check('and said once', (await put(bo, `activities/${walk}/interest`, { interested: false })).status() === 200 && logged('Activity', `payload::text LIKE '%${walk}%'`) === 'Created,InterestSet,InterestSet')
  check('then yes undoes it', (await put(bo, `activities/${walk}/interest`, { interested: true })).status() === 200
    && count(`activity_dismissal WHERE activity_id = ${walk}`) === 0 && count(`activity_interest WHERE activity_id = ${walk}`) === 3)
  check('no such activity', (await put(bo, 'activities/12/interest', { interested: true })).status() === 404 && (await put(bo, 'activities/x/interest', { interested: true })).status() === 404)

  // Only whoever made it changes it.
  check("not someone else's to change", (await put(bo, `activities/${walk}`, { text: 'Bo was here', at: `${day}T13:00` })).status() === 403)
  check("nor to delete", (await bo.api('DELETE', `/api/event/activities/${walk}`)).status() === 403 && count(`activities WHERE id = ${walk} AND deleted_at IS NULL`) === 1)
  check('and not out of range', (await put(ana, `activities/${walk}`, { text: 'Walk to the falls', at: '2030-06-01T12:00' })).status() === 400)
  await ana.goto(`${ana.site}/?screen=activities`)
  await until("Ana's own", has(ana, 'Edit', 'Walk to the falls'))
  await tap(ana, 'Edit')
  await until('to change', async () => (await ana.inputValue('dialog input[type=text], dialog input:not([type])')) === 'Walk to the falls')
  await fillForm(ana, 'Walk to the lower falls', day, '13:30')
  await until('changed', has(ana, 'Walk to the lower falls'))
  check('in the table', sql(`SELECT description || ' ' || to_char(event_time, 'HH24:MI') FROM openspaces.activities WHERE id = ${walk}`) === 'Walk to the lower falls 13:30')
  const updated = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE action_type = 'Updated'`)).Updated
  check('and the log', updated.activityId === Number(walk) && updated.newDescription === 'Walk to the lower falls' && updated.newEventTime === `${day}T13:30` && sql(`SELECT actor IS NULL FROM openspaces.confirmed_actions WHERE action_type = 'Updated'`) === 't', updated)

  // On the schedule, between the slots, in no room.
  await ana.goto(`${ana.site}/?screen=schedule`)
  await until('a row of the schedule', has(ana, 'Walk to the lower falls', 'Activity', 'Board games'))
  const words = await tree(ana)
  check('in time order', words.indexOf('Walk to the lower falls') < words.indexOf('Board games'))
  await shot(ana, 'openspaces-schedule-activity')

  // Whoever made it and doesn't want it hands it on, or ends it.
  await ana.goto(`${ana.site}/?screen=activities`)
  await until('Ana can say no', has(ana, 'Walk to the lower falls', 'Not for me'))
  await tap(ana, 'Not for me')
  await until('asked first', async () => /Hand it to /.test(await ana.innerText('dialog')))
  await ana.click('dialog [value=ok]')
  await until('handed over', async () => sql(`SELECT creator FROM openspaces.activities WHERE id = ${walk}`) !== ANA)
  const nextOwner = sql(`SELECT creator FROM openspaces.activities WHERE id = ${walk}`)
  check('to whoever was interested longest', nextOwner === 'cy-codes' && sql(`SELECT count(*) FROM openspaces.activity_dismissal WHERE activity_id = ${walk} AND github_username = '${ANA}'`) === '1')
  const handed = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE action_type = 'InterestSet' AND payload::text LIKE '%newOwner%'`)).InterestSet
  check('and said so', handed.person === ANA && handed.interested === false && handed.newOwner === 'cy-codes', handed)
  const lone = { id: id(), text: 'Sunrise run', at: `${day}T07:00` }
  await post(bo, 'activities', lone)
  const run1 = sql(`SELECT id FROM openspaces.activities WHERE description = 'Sunrise run'`)
  check('Bo is alone, so saying no ends it', (await put(bo, `activities/${run1}/interest`, { interested: false })).status() === 200
    && count(`activities WHERE id = ${run1} AND deleted_at IS NOT NULL`) === 1 && logged('Activity', `payload::text LIKE '%${run1}%'`) === 'Created,Deleted')
  const ended = sql(`SELECT actor IS NULL FROM openspaces.confirmed_actions WHERE action_type = 'Deleted' AND payload::text LIKE '%${run1}%'`)
  check('with no one named', ended === 't')
  const gonne = { id: id(), text: 'Pizza night', at: `${day}T20:00` }
  await post(cy, 'activities', gonne)
  const pizza = sql(`SELECT id FROM openspaces.activities WHERE description = 'Pizza night'`)
  check('deleting is for whoever made it', (await ana.api('DELETE', `/api/event/activities/${pizza}`)).status() === 403 && (await cy.api('DELETE', `/api/event/activities/${pizza}`)).status() === 200
    && count(`activities WHERE id = ${pizza} AND deleted_at IS NOT NULL`) === 1 && (await cy.api('DELETE', `/api/event/activities/${pizza}`)).status() === 404)
  check('gone from the event', !(await event(ana)).activities.some(a => a.id === pizza && a.text === 'Pizza night'))

  // Hackathon projects: nobody is in two.
  await ana.goto(`${ana.site}/?screen=hack`)
  await until('no projects', has(ana, 'Hackathon', 'No projects yet'))
  await tap(ana, 'Start')
  await fillForm(ana, 'ab')
  await until('too short', async () => /at least 3/.test(await ana.innerText('dialog')))
  await fillForm(ana, 'A tiny game')
  await until('hers', has(ana, 'Your project', 'A tiny game', 'You lead it', '1 person'))
  const tiny = sql(`SELECT id FROM openspaces.hackathon_projects WHERE title = 'A tiny game'`)
  check('saved', sql(`SELECT owner || ' ' || (deleted_at IS NULL) FROM openspaces.hackathon_projects WHERE id = ${tiny}`) === `${ANA} true` && count(`hackathon_project_members WHERE project_id = ${tiny} AND left_at IS NULL`) === 1)
  const made = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE entity_type = 'HackathonProject' AND action_type = 'Created'`)).Created.project
  check('what the log says', made.title === 'A tiny game' && made.owner === ANA && made.members.length === 1 && made.members[0].person === ANA && typeof made.createdAtEpochMs === 'number' && !('slackThreadUrl' in made), made)
  check('in one at a time', (await post(ana, 'projects', { id: id(), title: 'Another one' })).status() === 409 && count('hackathon_projects') === 1)
  check('a title is long enough', (await post(bo, 'projects', { id: id(), title: 'ab' })).status() === 400 && (await post(bo, 'projects', { id: id(), title: 'x'.repeat(81) })).status() === 400)
  await bo.goto(`${bo.site}/?screen=hack`)
  await until('Bo sees it', has(bo, 'All projects', 'A tiny game', 'Led by', '1 person', 'Join'))
  await tap(bo, 'Join')
  await until('and is in', has(bo, 'Your project', '2 people'))
  await until('Ana sees', has(ana, '2 people'))
  check('as a member', count(`hackathon_project_members WHERE project_id = ${tiny} AND left_at IS NULL`) === 2 && logged('HackathonProject', `payload::text LIKE '%${tiny}%'`) === 'Created,Joined')
  const joined = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE action_type = 'Joined'`)).Joined
  check('with when', joined.projectId === Number(tiny) && joined.person === BO && typeof joined.joinedAtEpochMs === 'number', joined)
  check('joining twice changes nothing', (await put(bo, `projects/${tiny}/join`)).status() === 200 && logged('HackathonProject', `payload::text LIKE '%${tiny}%'`) === 'Created,Joined')
  check('no such project', (await put(bo, 'projects/12/join')).status() === 404)

  // Starting a project means leaving the one you're in. Bo isn't its owner.
  await bo.goto(`${bo.site}/?screen=hack`)
  await until('Bo can start his own', has(bo, 'Your project', 'Start'))
  await tap(bo, 'Start')
  await fillForm(bo, 'Bo and arrows')
  await until('asked first', async () => /You'll leave/.test(await bo.innerText('dialog')))
  await bo.click('dialog [value=ok]')
  await until("Bo's own", has(bo, 'Your project', 'Bo and arrows', 'You lead it'))
  const arrows = sql(`SELECT id FROM openspaces.hackathon_projects WHERE title = 'Bo and arrows'`)
  check('left the first', sql(`SELECT count(*) FROM openspaces.hackathon_project_members WHERE project_id = ${tiny} AND github_username = '${BO}' AND left_at IS NOT NULL`) === '1' && count(`hackathon_project_members WHERE project_id = ${arrows} AND left_at IS NULL`) === 1)
  check('and the log says both', logged('HackathonProject', `payload::text LIKE '%${tiny}%' OR payload::text LIKE '%${arrows}%'`) === 'Created,Joined,Left,Created')

  // Joining another one leaves the one you're in, and owners hand theirs on.
  check('Cy joins the first', (await put(cy, `projects/${tiny}/join`)).status() === 200 && count(`hackathon_project_members WHERE project_id = ${tiny} AND left_at IS NULL`) === 2)
  check('then Bo and arrows, and leaves it', (await put(cy, `projects/${arrows}/join`)).status() === 200
    && sql(`SELECT count(*) FROM openspaces.hackathon_project_members WHERE project_id = ${tiny} AND github_username = 'cy-codes' AND left_at IS NOT NULL`) === '1'
    && count(`hackathon_project_members WHERE project_id = ${arrows} AND left_at IS NULL`) === 2)
  check('Ana owns the first and is alone, so leaving ends it', (await put(ana, `projects/${tiny}/leave`)).status() === 200 && count(`hackathon_projects WHERE id = ${tiny} AND deleted_at IS NOT NULL`) === 1)
  check('with nobody named', sql(`SELECT actor IS NULL FROM openspaces.confirmed_actions WHERE action_type = 'Deleted' AND entity_type = 'HackathonProject'`) === 't')
  check('leaving what you are not in changes nothing', (await put(ana, `projects/${arrows}/leave`)).status() === 200 && count(`hackathon_project_members WHERE project_id = ${arrows} AND left_at IS NULL`) === 2)
  await bo.goto(`${bo.site}/?screen=hack`)
  await until('Bo leads, with Cy', has(bo, 'Bo and arrows', 'You lead it', '2 people'))
  await tap(bo, 'Leave')
  await until('asked first', async () => /hand ownership/.test(await bo.innerText('dialog')))
  await bo.click('dialog [value=ok]')
  await until('handed on', async () => sql(`SELECT owner FROM openspaces.hackathon_projects WHERE id = ${arrows}`) === 'cy-codes')
  const left = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE action_type = 'Left' AND payload::text LIKE '%newOwner%'`)).Left
  check('and the log says to whom', left.person === BO && left.newOwner === 'cy-codes' && left.projectId === Number(arrows), left)

  // Renaming and deleting are the owner's.
  check("not Bo's to rename", (await put(bo, `projects/${arrows}/title`, { title: 'Bo was here' })).status() === 403 && (await bo.api('DELETE', `/api/event/projects/${arrows}`)).status() === 403)
  await cy.goto(`${cy.site}/?screen=hack`)
  await until("Cy's", has(cy, 'Bo and arrows', 'Rename'))
  await tap(cy, 'Rename')
  await fillForm(cy, 'Cy and arrows')
  await until('renamed', has(cy, 'Cy and arrows'))
  check('in the log with no name', sql(`SELECT actor IS NULL FROM openspaces.confirmed_actions WHERE action_type = 'Renamed'`) === 't' && JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE action_type = 'Renamed'`)).Renamed.newTitle === 'Cy and arrows')
  check('and deleted', (await cy.api('DELETE', `/api/event/projects/${arrows}`)).status() === 200 && count(`hackathon_projects WHERE id = ${arrows} AND deleted_at IS NOT NULL`) === 1 && (await event(cy)).projects.length === 0)

  // Lightning talks: a sign-up each, and only an admin draws.
  await bo.goto(`${bo.site}/?screen=activities`)
  await until('Bo can sign up', has(bo, 'Lightning talks', 'Sign up for a lightning talk'))
  await tap(bo, 'Sign up for a lightning talk')
  await until('he has', has(bo, "You're giving one", 'Waiting for a seat', 'Opt out of lightning talks'))
  check('a row of his', sql(`SELECT speaker || ' ' || (assignment_night IS NULL) FROM openspaces.lightning_talks`) === `${BO} true`)
  const talk = JSON.parse(sql(`SELECT payload FROM openspaces.confirmed_actions WHERE entity_type = 'LightningTalk'`)).AddResult.proposal
  check('what the log says', talk.speaker === BO && typeof talk.id === 'number' && typeof talk.createdAtEpochMs === 'number' && !('assignment' in talk), talk)
  check('once', (await put(bo, 'talk', { participating: true })).status() === 200 && count('lightning_talks') === 1 && logged('LightningTalk') === 'AddResult')
  check('only an admin draws', (await post(bo, 'talks/draw', {})).status() === 403)
  const drawn = await post(ana, 'talks/draw', {})
  const today = sql(`SELECT ((now() AT TIME ZONE 'America/Denver')::date)::text`)
  if (today <= '2026-03-05') {
    check('the draw gives Bo a seat', drawn.status() === 200 && sql(`SELECT assignment_night IS NOT NULL AND assignment_slot = 1 FROM openspaces.lightning_talks`) === 't' && logged('LightningTalk').endsWith('DrawForNightResult'))
  } else {
    check('there are no nights left to draw for', drawn.status() === 409 && sql(`SELECT assignment_night IS NULL FROM openspaces.lightning_talks`) === 't')
  }
  await tap(bo, 'Opt out of lightning talks')
  await until('opted out', has(bo, 'Sign up for a lightning talk'))
  check('the row is gone', count('lightning_talks') === 0 && logged('LightningTalk').split(',').includes('Delete'))
  check('and out twice changes nothing', (await put(bo, 'talk', { participating: false })).status() === 200 && logged('LightningTalk').split(',').filter(a => a === 'Delete').length === 1)

  // Someone who may only look.
  const dee = await person('openspaces', DEE)
  await dee.goto(`${dee.site}/?screen=activities`)
  await until('can look', has(dee, 'You can look around', 'Ask to take part', 'Walk to the lower falls'))
  check('and no more', !(await tree(dee)).includes('Not for me') && !(await tree(dee)).includes('Suggest')
    && (await post(dee, 'activities', { id: id(), text: 'Let me in', at: `${day}T12:00` })).status() === 403 && (await put(dee, 'talk', { participating: true })).status() === 403
    && (await post(dee, 'projects', { id: id(), title: 'Let me in' })).status() === 403)
  check('no emails on others\' pages', !JSON.stringify(await event(dee)).includes('@'))
  check('no server errors', serverErrors().length === 0, serverErrors())
})
