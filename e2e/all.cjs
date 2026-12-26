// Every app in a browser, after ./build.sh and ./local-db.sh: several at once, each with a server and a copy of the database
// of its own. `node e2e/all.cjs dance lists` runs just those. Says what failed, then how long each took.
const { spawn } = require('child_process'), path = require('path')
const SUITES = ['release', 'trouble', 'feasts', 'turning', 'home', 'help', 'hali', 'santa_organize', 'lists', 'sayings', 'trmnl', 'santa', 'dance_music', 'dance', 'dance_film', 'dance_film_song', 'dance_google', 'discuss', 'openspaces', 'display', 'at_once', 'stage', 'stage_play', 'stage_paths', 'stage_names', 'stage_start', 'stage_3d', 'stage_live', 'stage_coach', 'install', 'lines', 'bus', 'traffic', 'highway', 'physics', 'highlights', 'school']
SUITES.push('mcp', 'store_locations', 'discuss_making', 'openspaces_entities', 'openspaces_live', 'school_read', 'openspaces_apex', 'alias_domain')
SUITES.push('dance_film_medley')
SUITES.push('mcp_openspaces')
// Each run's copies and ports are its own (copies.cjs), so another run at the same time, by anyone, is no trouble.
const copies = require('./copies.cjs')
const from = process.env.DB ?? copies.FROM, many = Number(process.env.JOBS ?? 5)
const basePort = process.env.E2E_PORT ? Number(process.env.E2E_PORT) : 0
const asked = process.argv.slice(2), todo = (asked.length ? asked : SUITES).map((name, i) => ({ name, port: basePort ? basePort + i : 0 }))
const times = [], began = Date.now()
// What's left of them goes, however this ends.
const made = new Set()
process.on('exit', () => { for (const db of made) copies.drop(db) })
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))

async function one({ name, port }) {
  const db = copies.named(name, from), start = Date.now()
  let said = ''
  made.add(copies.copy(db, from))
  const code = await new Promise(r => {
    const c = spawn('node', [path.join(__dirname, `${name}.cjs`)], { env: { ...process.env, DB: db, PORT: String(port || copies.port()) } })
    for (const s of [c.stdout, c.stderr]) s.on('data', d => { said += d })
    c.on('exit', r)
  })
  copies.drop(db)
  made.delete(db)
  const waits = [...said.matchAll(/^ok .* \((\d+)ms\)/gm)].map(m => Number(m[1]))
  times.push({ suite: name, seconds: Number(((Date.now() - start) / 1000).toFixed(1)), 'longest wait (ms)': Math.max(0, ...waits), result: code ? 'FAILED' : 'good' })
  if (code) console.log(`== ${name}\n${said.split('\n').filter(l => !l.startsWith('ok ')).join('\n')}`)
}

Promise.all(Array.from({ length: many }, async () => { while (todo.length) await one(todo.shift()) })).then(() => {
  console.table(times.sort((a, b) => b.seconds - a.seconds))
  const bad = times.filter(t => t.result !== 'good').length
  console.log(`${bad ? `${bad} FAILED` : 'all good'} in ${((Date.now() - began) / 1000).toFixed(1)}s`)
  process.exit(bad ? 1 : 0)
})
