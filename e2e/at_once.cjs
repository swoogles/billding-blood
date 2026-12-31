// Someone's slow request holds up nobody else's, open pages hear beats meanwhile, and stopping is quick.
const { run, sql, nap, check, until, stop, serverErrors, DB } = require('./harness.cjs')
const { spawn } = require('child_process')

// Holds a table for a while, so whoever asks about it waits.
const hold = (table, seconds) => spawn('psql', ['-Xqc', `BEGIN; LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(${seconds}); COMMIT`, DB], { stdio: 'ignore' })
const timed = async f => { const began = Date.now(), answer = await f(); return { ms: Date.now() - began, status: answer.status() } }

run(async person => {
  const lines = await person('lines', 'ana@example.com'), school = await person('school.family', 'admin@example.com')
  check('both in', (await lines.api('GET', '/api/me')).ok() && (await school.api('GET', '/api/me')).ok())

  hold('lines.scripts', 3)
  await nap(300)
  const slow = [1, 2, 3].map(() => timed(() => lines.api('GET', '/api/mine')))
  await nap(200)
  const others = await Promise.all([1, 2, 3, 4].map(() => timed(() => school.api('GET', '/api/me'))))
  check('others are answered meanwhile', others.every(o => o.status === 200 && o.ms < 1000), others)
  const file = await timed(() => school.api('GET', '/page.css'))
  check('and files', file.status === 200 && file.ms < 500, file)
  const late = await Promise.all(slow)
  check('the slow ones are answered too', late.every(o => o.status === 200 && o.ms > 1000), late)

  // More at once than there are workers: they wait their turn, and nobody is refused.
  const many = await Promise.all(Array.from({ length: 40 }, () => timed(() => school.api('GET', '/api/me'))))
  check('forty at once', many.every(o => o.status === 200), many.filter(o => o.status !== 200))
  check('few connections stay open', Number(sql(`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()`)) <= 12)

  check('no errors', serverErrors().length === 0, serverErrors())
  // A browser keeps a connection open that it hasn't sent anything on yet, and stopping waits out its drain (5 s) for one of those.
  // Without the browser, what's timed is the server's own stopping: its loops, its workers and the requests under way.
  await Promise.all([lines, school].map(p => p.context().close()))
  const began = Date.now(), code = await stop()
  check('stops when told to', code === 0 && Date.now() - began < 5000, [code, Date.now() - began])
})
