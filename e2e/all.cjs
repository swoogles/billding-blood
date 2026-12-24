// Every app in a browser, after ./build.sh and ./local-db.sh: several at once, each with a server and a copy of the database
// of its own. `node e2e/all.cjs dance lists` runs just those. Says what failed, then how long each took.
const { spawn, execFileSync } = require('child_process'), path = require('path')
const SUITES = ['release', 'trouble', 'feasts', 'home', 'help', 'santa_organize', 'lists', 'sayings', 'trmnl', 'santa', 'dance_music', 'dance', 'dance_film', 'dance_film_song', 'discuss', 'openspaces', 'display', 'at_once', 'stage', 'stage_play', 'stage_paths', 'stage_names', 'stage_start', 'stage_3d', 'install', 'lines', 'bus', 'traffic', 'highway', 'physics', 'highlights', 'school']
const from = process.env.DB ?? 'billding_blood', many = Number(process.env.JOBS ?? 5)
const basePort = Number(process.env.E2E_PORT ?? 8101)
const asked = process.argv.slice(2), todo = (asked.length ? asked : SUITES).map((name, i) => ({ name, port: basePort + i }))
const times = [], began = Date.now()

async function one({ name, port }) {
  const db = `${from}_e2e_${name}`, start = Date.now()
  let said = ''
  execFileSync('dropdb', ['--if-exists', '--force', db], { stdio: 'ignore' })
  execFileSync('createdb', ['-T', from, db])
  const code = await new Promise(r => {
    const c = spawn('node', [path.join(__dirname, `${name}.cjs`)], { env: { ...process.env, DB: db, PORT: String(port) } })
    for (const s of [c.stdout, c.stderr]) s.on('data', d => { said += d })
    c.on('exit', r)
  })
  execFileSync('dropdb', ['--force', db])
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
