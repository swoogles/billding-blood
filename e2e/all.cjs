// Every app in a browser, after ./build.sh and ./local-db.sh: several at once, each with a server and a copy of the database
// of its own. That's the suites in suites.cjs in Chromium, and each app's (apps/<app>/tests) in Chromium and
// WebKit, against the versions ./build.sh put in web/dist. Says what failed, then how long each took.
//   node e2e/all.cjs                    all of them
//   node e2e/all.cjs dance list/        just those: a suite in suites.cjs, an app's, or one (list/queue, list/queue@webkit)
//   node e2e/all.cjs bucket_transfer bucket_transfer@webkit   local bucket fixture in both browsers
//   node e2e/all.cjs --changed [base]   only what the change since `base` (origin/main) can break, uncommitted work included
// A suite that fails is run once more by itself: passing then, it's "flaky", said but not failed. JOBS (8) say how many at once;
// BROWSERS=chromium leaves WebKit out, for a quicker look while working.
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path')
const { all, affected } = require('./affected.cjs')
// Each run's copies and ports are its own (copies.cjs), so another run at the same time, by anyone, is no trouble.
const copies = require('./copies.cjs')
const ROOT = path.join(__dirname, '..')
const from = process.env.DB ?? copies.FROM, many = Number(process.env.JOBS ?? 8)
const basePort = process.env.E2E_PORT ? Number(process.env.E2E_PORT) : 0
const browsers = (process.env.BROWSERS ?? 'chromium,webkit').split(',')

const args = process.argv.slice(2), every = all().filter(s => browsers.includes(s.browser))
let todo
if (args[0] === '--changed') {
  const base = args[1] ?? 'origin/main', git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean)
  const files = [...new Set([...git('diff', '--name-only', git('merge-base', base, 'HEAD')[0]), ...git('diff', '--name-only', 'HEAD'), ...git('ls-files', '--others', '--exclude-standard')])]
  const { suites, why } = affected(files, every)
  console.log(why.join('\n') || `nothing changed since ${base}`)
  todo = suites
} else if (args.length) {
  todo = every.filter(s => args.some(a => s.id === a || s.id === `${a}@webkit` || (a.endsWith('/') && s.app === a.slice(0, -1))))
  const unknown = args.filter(a => !every.some(s => s.id === a || s.id === `${a}@webkit` || (a.endsWith('/') && s.app === a.slice(0, -1))))
  if (unknown.length) { console.log(`no such suite: ${unknown.join(', ')}`); process.exit(2) }
} else todo = every
todo = todo.map((s, i) => ({ ...s, port: basePort ? basePort + i : 0 }))

// Highlights' pilot is built apart from ./build.sh (apps/highlights/build.mjs).
if (todo.some(s => s.app === 'highlights')) execFileSync('node', ['apps/highlights/build.mjs'], { cwd: ROOT, stdio: 'ignore' })

const times = [], began = Date.now()
// What's left of them goes, however this ends.
const made = new Set()
process.on('exit', () => { for (const db of made) copies.drop(db) })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))

// Runs `s`; whether it passed, and what it said.
async function attempt(s) {
  const db = copies.named(s.id.replace(/[^a-z0-9]+/g, '_'), from)
  let said = ''
  made.add(copies.copy(db, from))
  const env = { ...process.env, DB: db, PORT: String(s.port || copies.port()) }
  if (s.browser === 'webkit') env.BROWSER = 'webkit'
  else delete env.BROWSER
  if (s.app) env.WEB_DIR ??= 'web/dist'
  const code = await new Promise(r => {
    const c = spawn('node', [path.join(ROOT, s.file)], { cwd: ROOT, env })
    for (const out of [c.stdout, c.stderr]) out.on('data', d => { said += d })
    c.on('exit', r)
  })
  copies.drop(db)
  made.delete(db)
  return { ok: code === 0, said }
}

async function one(s) {
  const start = Date.now()
  const first = await attempt(s)
  const waits = [...first.said.matchAll(/^ok .* \((\d+)ms\)/gm)].map(m => Number(m[1]))
  const row = { suite: s.id, seconds: Number(((Date.now() - start) / 1000).toFixed(1)), 'longest wait (ms)': Math.max(0, ...waits), result: first.ok ? 'good' : 'FAILED' }
  times.push(row)
  if (!first.ok) row.said = first.said
}

const run = (list, jobs) => Promise.all(Array.from({ length: jobs }, async () => { while (list.length) await one(list.shift()) }))
run([...todo], many).then(async () => {
  // Once more by itself, so a busy machine isn't taken for a broken suite. A flaky one says how it failed the first time.
  const failures = said => said.split('\n').filter(l => !l.startsWith('ok ')).join('\n')
  for (const row of times.filter(t => t.result === 'FAILED')) {
    const again = await attempt(todo.find(s => s.id === row.suite))
    if (again.ok) { row.result = 'flaky'; console.log(`== ${row.suite}, flaky; the first time:\n${failures(row.said)}`) }
    else console.log(`== ${row.suite}\n${failures(again.said)}`)
    delete row.said
  }
  console.table(times.sort((a, b) => b.seconds - a.seconds))
  const bad = times.filter(t => t.result === 'FAILED').length, flaky = times.filter(t => t.result === 'flaky').map(t => t.suite)
  console.log(`${todo.length} suites: ${bad ? `${bad} FAILED` : 'all good'}${flaky.length ? `, flaky: ${flaky.join(', ')}` : ''} in ${((Date.now() - began) / 1000).toFixed(1)}s`)
  process.exit(bad ? 1 : 0)
})
