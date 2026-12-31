// The Scala apps and these, side by side on one database: do they let the same people into the same apps?
// Needs the Scala host, from `sbt host/stage` in billding-software, and a database it can fill:
//   createdb billding_both && DB=billding_both node e2e/both.cjs
const { run, scalaUp, sql, check, until } = require('./harness.cjs')
if (!process.env.DB) throw Error('Set DB to a database of its own: this changes who may use what in it')

const APPS = { lines: 'lines', list: 'list.family', feasts: 'feasts.family', school: 'school.family', sayings: 'sayings' }
const PEOPLE = {
  'nobody@example.com': [], 'fam@example.com': ['group:family'], 'friend@example.com': ['group:friends'], 'one@example.com': ['app:list', 'app:lines'],
  'all@example.com': ['all'], 'admin@example.com': [], 'dotted@gmail.com': ['group:family'],
}
const POLICIES = {
  'as made': '', 'friends in Lists': "('list', false, '{friends}', 'test')", 'Lists and family': "('list', false, '{friends,family}', 'test')",
  'Lines closed': "('lines', false, '{}', 'test')", 'Feasts open': "('feasts', true, '{}', 'test')", 'School by one': "('school', false, '{}', 'test')",
}

run(async person => {
  await scalaUp()
  sql(`DELETE FROM auth.grants; DELETE FROM auth.app_policies; DELETE FROM auth.access_requests; DELETE FROM auth.identities`)
  for (const [who, targets] of Object.entries(PEOPLE)) for (const target of targets) sql(`INSERT INTO auth.grants VALUES ('${who}', '${target}', 'test')`)

  // Everyone signs in to each version once, one of them with dots Gmail ignores.
  const pages = {}
  for (const who of Object.keys(PEOPLE)) {
    const typed = who.replace('dotted', 'Dot.Ted')
    const p = pages[who] = await person('lines', typed)
    await p.goto('http://lines.localhost:8080/auth/signin')
    await p.fill('form[action="/dev-login"] input[name=email]', typed)
    await p.click('form[action="/dev-login"] button')
    await p.waitForURL('http://lines.localhost:8080/**')
  }

  const lets = async (p, port) => {
    const inside = []
    for (const [app, host] of Object.entries(APPS)) {
      const site = `http://${host}.localhost:${port}`
      // Scala only signs in what asks as a page does.
      const signIn = () => p.context().request.get(`${site}/auth/signin`, { headers: { accept: 'text/html' } })
      await signIn()
      // Each version's answer to someone it turns away: a page of its own, or where to ask.
      const ok = port === 8080 ? (await signIn()).status() === 200 : !(await (await p.context().request.get(`${site}/api/apps`)).json()).ask
      if (ok) inside.push(app)
    }
    return inside.join()
  }
  for (const [name, row] of Object.entries(POLICIES)) {
    sql(`DELETE FROM auth.app_policies`)
    if (row) sql(`INSERT INTO auth.app_policies (app, anyone, groups, set_by) VALUES ${row}`)
    for (const who of Object.keys(PEOPLE)) {
      const [s, b] = [await lets(pages[who], 8080), await lets(pages[who], 8090)]
      check(`${name}, ${who}: ${b}`, s === b, { scala: s, blood: b })
    }
  }

  // What one version is told, the other goes by.
  sql(`DELETE FROM auth.app_policies; DELETE FROM auth.access_requests`)
  const n = pages['nobody@example.com'], admin = pages['admin@example.com']
  await n.goto('http://list.family.localhost:8080/')
  await admin.goto('http://auth.localhost:8090/admin')
  check('asked in Scala, seen here', (await admin.evaluate(() => document.body.innerText)).includes("Didn't say how they know you."))
  await admin.click('text=Let into Lists')
  await until('let in here, in there', async () => (await n.goto('http://list.family.localhost:8080/')).status() === 200)
  await n.goto('http://list.family.localhost:8090/auth/signin')
  await until('and in here', async () => (await n.innerText('body')).includes('New list'))

  // A calendar can follow either version's schedule.
  for (const path of ['feeds/roller-disco_uprising.ics', 'feeds/uprising.ics', 'feeds/roller-disco.ics', 'stage-day.ics', 'finale.ics']) {
    const at = port => admin.context().request.get(`http://dance.localhost:${port}/calendar/${path}`).then(r => r.text())
    const [s, b] = [await at(8080), await at(8090)]
    check(`the same calendar: ${path}`, s === b && s.startsWith('BEGIN:VCALENDAR'), { scala: s.slice(0, 300), blood: b.slice(0, 300) })
  }
}, 120_000) // two servers, and everyone at every app
