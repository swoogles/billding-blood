// The Scala apps and these, side by side on one database: do they let the same people into the same apps?
// Needs the Scala host, from `sbt host/stage` in billding-software, and a database it can fill:
//   createdb billding_both && DB=billding_both node e2e/both.cjs
const { run, sql, check, until, tree } = require('./harness.cjs')
const { spawn } = require('child_process'), path = require('path')
if (!process.env.DB) throw Error('Set DB to a database of its own: this changes who may use what in it')

const scalaAt = process.env.SCALA ?? path.join(__dirname, '../../billding-software/target/out/jvm/scala-3.9.0/host/universal/stage/bin/host')
const APPS = { lines: 'lines', list: 'list.family', feasts: 'feasts.family', school: 'school.family', sayings: 'sayings' }
const PEOPLE = {
  'nobody@example.com': [], 'fam@example.com': ['group:family'], 'friend@example.com': ['group:friends'], 'one@example.com': ['app:list', 'app:lines'],
  'all@example.com': ['all'], 'admin@example.com': [], 'dotted@gmail.com': ['group:family'],
}
const POLICIES = {
  'as made': '', 'friends in Lists': "('list', false, '{friends}', 'test')", 'Lists and family': "('list', false, '{friends,family}', 'test')",
  'Lines closed': "('lines', false, '{}', 'test')", 'Feasts open': "('feasts', true, '{}', 'test')", 'School by one': "('school', false, '{}', 'test')",
}

let said = ''
const scala = spawn(scalaAt, [], { cwd: '/', stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: process.env.HOME, JAVA_HOME: process.env.JAVA_HOME ?? '',
  PORT: '8080', DB_NAME: process.env.DB, DB_USER: process.env.USER, AUTH_SIGNING_KEY: require('crypto').randomBytes(32).toString('base64'), AUTH_ADMIN_EMAILS: 'admin@example.com', AUTH_DEV_LOGIN: 'true' } })
for (const s of [scala.stdout, scala.stderr]) s.on('data', d => { said += d })
process.on('exit', () => scala.kill())

run(async person => {
  await until('the Scala apps are up', async () => {
    if (scala.exitCode !== null) throw Error(said.slice(-1500))
    return (await fetch('http://127.0.0.1:8080/__health')).ok
  }, 60_000)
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
  await until('and in here', async () => (await tree(n)).includes('New list'))
})
