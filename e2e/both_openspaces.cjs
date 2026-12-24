// OpenSpaces in both versions, side by side on one database: an open Scala page shows what's done here, by itself.
// Needs the Scala host, as e2e/both.cjs does, and a database it can change whose tables that host made, by starting once on an empty one:
//   DB=billding_both SCALA=<its bin/host> node e2e/both_openspaces.cjs
const { run, scalaUp, sql, check, until, tree, tap, shot, serverErrors } = require('./harness.cjs')
const crypto = require('crypto')

if (!process.env.DB) throw Error('Set DB to a database of its own: this changes the event in it')
const ANA = 'ana@example.com', BO = 'bo@example.com'

run(async person => {
  sql(`TRUNCATE openspaces.discussions, openspaces.topic_votes, openspaces.discussion_events, openspaces.confirmed_actions CASCADE;
    DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email = '${BO}'; INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'app:openspaces', 'test')`)
  await scalaUp()
  const ana = await person('openspaces', ANA)
  const scala = await person('openspaces', BO)
  await scala.goto('http://openspaces.localhost:8080/auth/signin')
  await scala.fill('form[action="/dev-login"] input[name=email]', BO)
  await scala.click('form[action="/dev-login"] button')
  await scala.waitForURL('http://openspaces.localhost:8080/**')
  const says = words => async () => (await scala.innerText('body')).includes(words)
  await scala.waitForLoadState('load')

  const propose = (title, slot = 0) => ana.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title, slot })
  check('proposed here', (await propose('Tea or coffee')).status() === 200)
  await until('the Scala app has it, by itself', says('Tea or coffee'), 15_000)
  await shot(scala, 'both-openspaces')
  const id = sql(`SELECT id FROM openspaces.discussions WHERE topic = 'Tea or coffee'`)
  check('renamed here', (await ana.api('PUT', `/api/event/topics/${id}/title`, { title: 'Tea, coffee or water' })).status() === 200)
  await until('there too', says('Tea, coffee or water'), 15_000)
  check('dropped here', (await ana.api('PUT', `/api/event/topics/${id}/vote`, { interested: false })).status() === 200)
  await until('gone there', async () => !await says('Tea, coffee or water')(), 15_000)
  check('no server errors', serverErrors().length === 0, serverErrors())
}, 120_000)
