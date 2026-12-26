// Databases of one's own, copied from the local one, so a test or an experiment never meets anyone else's: other
// agents run theirs at the same time, on the same Postgres. Each name has a part made fresh for each run, so two at
// once never take each other's, and nothing is written to the local database itself.
//
//   node e2e/copies.cjs make [what]   makes one, and says its name and DATABASE_URL
//   node e2e/copies.cjs drop <name>   drops it
//   node e2e/copies.cjs port          a port nothing is listening on
const { execFileSync } = require('child_process'), crypto = require('crypto')

// What's copied. Set DB_FROM to copy another.
const FROM = process.env.DB_FROM ?? 'billding_blood'
const fresh = () => crypto.randomBytes(3).toString('hex')
// A name of its own for `what`, ending as `_e2e_<what>` does for a test.
const named = (what, from = FROM) => `${from}_${fresh()}_e2e_${what}`.slice(0, 63)
const wait = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

// Copies `from` to `to`. Postgres copies only a database nobody is connected to, and a server listening to the
// local one looks in every few seconds, so it tries again for up to half a minute.
function copy(to, from = FROM) {
  for (let turn = 1; ; turn++) {
    try {
      execFileSync('createdb', ['-T', from, to], { stdio: 'pipe' })
      return to
    } catch (err) {
      const why = String(err.stderr ?? err).trim()
      if (!/being accessed by other users/.test(why) || turn >= 60) throw Error(`couldn't copy ${from} to ${to}: ${why}`)
      wait(200 + Math.random() * 600)
    }
  }
}

const drop = name => execFileSync('dropdb', ['--if-exists', '--force', name], { stdio: 'ignore' })

// A port nothing is listening on, found at once, for a server of its own.
const port = () => execFileSync(process.execPath, ['-e', "const s = require('net').createServer().listen(0, '127.0.0.1', () => { console.log(s.address().port); s.close() })"], { encoding: 'utf8' }).trim()

const url = name => `postgres://${process.env.PGUSER ?? process.env.USER}@127.0.0.1:${process.env.PGPORT ?? 5432}/${name}?sslmode=disable`

module.exports = { FROM, named, copy, drop, port, url }

if (require.main === module) {
  const [what, arg] = process.argv.slice(2)
  if (what === 'make') {
    const name = copy(named(arg || 'mine'))
    console.log(`${name}\nDATABASE_URL="${url(name)}"`)
  } else if (what === 'drop' && arg) drop(arg)
  else if (what === 'port') console.log(port())
  else { console.error('node e2e/copies.cjs make [what] | drop <name> | port'); process.exit(2) }
}
