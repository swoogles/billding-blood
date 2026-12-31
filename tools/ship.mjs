// Checks a branch the way AGENTS.md asks before shipping, and ships it: one at a time, however many agents are at it.
//   node tools/ship.mjs check          in a worktree with its work committed: rebase on origin/main, then the checks, with only the
//                                      browser suites the branch can break (`e2e/all.cjs --changed`). Pushes nothing.
//   node tools/ship.mjs check --all    the same, with every browser suite.
//   node tools/ship.mjs ship           every check, holding the shipping lock, then push to main, deploy, and see it live.
//   node tools/ship.mjs ship <branch>…  ships several reviewed branches as one: their commits, in that order, on the newest main in a
//                                      worktree of its own, checked and deployed once. If that fails its checks, each is shipped by
//                                      itself, from its own worktree, as `ship` does.
// Checks: nothing uncommitted, no secrets or real addresses added, `blood test`, `./build.sh`, and `node e2e/all.cjs` on a database
// of its own, where only the suites in ALLOWED_TO_FAIL may fail. The lock is a directory in the repository's shared .git, so two
// worktrees can't ship at once; while waiting for it, main may move, and the checks run again on the newest main.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [how, ...rest] = process.argv.slice(2)
const every = how === 'ship' || rest.includes('--all')
const branches = how === 'ship' ? rest : []
if ((how !== 'check' && how !== 'ship') || (how === 'check' && rest.some(a => a !== '--all'))) {
  console.error('node tools/ship.mjs check [--all] | ship [branch…]')
  process.exit(2)
}

const BLOOD = path.join(process.env.HOME, '.blood/bin/blood')
// Failing on main for reasons of its own: dance needs the Scala app's data. Take a suite off this list as soon as it's fixed.
const ALLOWED_TO_FAIL = new Set(['dance'])
const env = {
  ...process.env,
  PLAYWRIGHT: process.env.PLAYWRIGHT || '/Users/bfrasure/Repositories/bb-blood-web/out/browser-tests/node_modules/playwright',
  MCP_CLIENT: process.env.MCP_CLIENT || '/Users/bfrasure/Repositories/blood-foundation/out/mcp-client/node_modules/@modelcontextprotocol/client',
}
delete env.BROWSER

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', env }).trim()
const say = text => console.log(`ship: ${text}`)
// What to do instead of stopping, while a batch is still only being checked: ship its branches one at a time.
let instead = null
const stop = text => {
  console.log(`ship: STOPPED: ${text}`)
  if (instead) { const then = instead; instead = null; process.exit(then()) }
  process.exit(1)
}

// Runs a command with its output in out/ship-<name>.log, and says how it ended.
function step(name, cmd, args, extra = {}) {
  fs.mkdirSync('out', { recursive: true })
  const log = `out/ship-${name}.log`
  say(`${name}…`)
  // Straight into the file: through a pipe, a program that exits just after printing a lot can lose the end of it.
  const fd = fs.openSync(log, 'w')
  const r = spawnSync(cmd, args, { env: { ...env, ...extra }, stdio: ['ignore', fd, fd] })
  fs.closeSync(fd)
  return { ok: r.status === 0, out: fs.readFileSync(log, 'utf8'), log }
}

function rebase() {
  git('fetch', '-q', 'origin', 'main')
  const r = spawnSync('git', ['rebase', 'origin/main'], { encoding: 'utf8' })
  if (r.status !== 0) {
    spawnSync('git', ['rebase', '--abort'])
    stop(`rebasing on origin/main conflicts; rebase by hand, then run this again.\n${r.stdout}${r.stderr}`)
  }
}

// What this branch adds that main doesn't have.
function added() {
  const diff = git('diff', 'origin/main...HEAD')
  return diff.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++'))
}

function scan() {
  const lines = added()
  if (!lines.length) stop('nothing to ship: this branch has no commits beyond origin/main.')
  const bad = []
  for (const l of lines) {
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|\bFlyV1 |\bghp_[A-Za-z0-9]{20}|\bsk-[A-Za-z0-9]{20}|AKIA[0-9A-Z]{16}/.test(l)) bad.push(`a secret? ${l.slice(0, 120)}`)
    for (const m of l.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)) {
      if (!/(^|\.)example\.(com|org|net)$|^billdingsoftware\.com$|^users\.noreply\.github\.com$/.test(m[1])) bad.push(`a real address? ${m[0]}`)
    }
  }
  if (bad.length) stop(`the diff adds what may be secrets or real people (AGENTS.md):\n  ${bad.join('\n  ')}`)
}

function checks() {
  if (git('status', '--porcelain')) stop('there are uncommitted changes; commit them (or remove them) first.')
  rebase()
  scan()
  const head = git('rev-parse', '--short', 'HEAD')
  say(`checking ${head} on ${git('rev-parse', '--short', 'origin/main')}`)

  const tests = step('blood-test', BLOOD, ['test'])
  if (!tests.ok || !/failed=0 /.test(tests.out) || !/refused=0/.test(tests.out)) stop(`blood test failed; see ${tests.log}:\n${tests.out.split('\n').filter(l => /fail|refused|rejected/.test(l)).slice(0, 20).join('\n')}`)
  say(tests.out.trim().split('\n').pop())

  const build = step('build', './build.sh', [])
  if (!build.ok) stop(`./build.sh failed; see ${build.log}:\n${build.out.split('\n').slice(-25).join('\n')}`)

  const db = `bb_ship_${process.pid}`
  // On every way out, stopping included: `stop` exits, which skips a `finally`.
  process.on('exit', () => spawnSync('node', ['e2e/copies.cjs', 'drop', db], { env }))
  const made = step('db', './local-db.sh', [db])
  if (!made.ok) stop(`couldn't make the test database; see ${made.log}`)
  {
    const e2e = step('e2e', 'node', ['e2e/all.cjs', ...(every ? [] : ['--changed'])], { DB: db })
    const failed = [...e2e.out.matchAll(/'([^']+)'\s*│[^│]*│[^│]*│\s*'FAILED'/g)].map(m => m[1])
    const summary = e2e.out.split('\n').filter(l => / suites: /.test(l)).pop() || '(no summary)'
    if (!/ suites: /.test(e2e.out)) stop(`node e2e/all.cjs didn't finish; see ${e2e.log}`)
    // A few suites fail now and then for reasons of their own (BLOOD_WEB_TASKS.md has them as tasks): one that passes twice
    // more, by itself, is flaky rather than broken.
    const real = failed.filter(s => !ALLOWED_TO_FAIL.has(s)).filter(s => {
      for (let i = 0; i < 2; i++) {
        const again = step(`e2e-again-${s.replace(/\W/g, '_')}`, 'node', ['e2e/all.cjs', s], { DB: db })
        if (!again.ok) return true
      }
      say(`${s} failed once and passed twice by itself: flaky`)
      return false
    })
    if (real.length) stop(`browser suites failed: ${real.join(', ')} (${summary}); see ${e2e.log}. Run one with \`DB_FROM=<db> node <its file>\` to see why.`)
    say(summary)
  }
  spawnSync('node', ['e2e/copies.cjs', 'drop', db], { env })
  return git('rev-parse', 'HEAD')
}

if (how === 'check') {
  checks()
  say(`READY: ${git('rev-parse', '--short', 'HEAD')} passes ${every ? 'every check' : "every check, with the browser suites it can break"}. \`node tools/ship.mjs ship\` ships it.`)
  process.exit(0)
}

// Shipping: one at a time.
const lock = path.join(git('rev-parse', '--git-common-dir'), 'ship.lock')
const began = Date.now()
for (;;) {
  try { fs.mkdirSync(lock); break } catch {}
  const who = fs.existsSync(`${lock}/who`) ? fs.readFileSync(`${lock}/who`, 'utf8') : '?'
  const age = (Date.now() - fs.statSync(lock).mtimeMs) / 60000
  if (age > 90) { say(`the lock is ${age.toFixed(0)} minutes old (${who}); taking it`); fs.rmSync(lock, { recursive: true, force: true }); continue }
  if (Date.now() - began > 120 * 60000) stop(`waited two hours for the shipping lock (${who}).`)
  say(`waiting for the shipping lock (${who})…`)
  spawnSync('sleep', ['30'])
}
fs.writeFileSync(`${lock}/who`, `${git('rev-parse', '--abbrev-ref', 'HEAD')} in ${process.cwd()}, pid ${process.pid}`)
// Once only: after a batch hands its branches on, the lock may be another's.
let held = true
const unlock = () => { if (held) fs.rmSync(lock, { recursive: true, force: true }); held = false }
process.on('exit', unlock)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130))

// A batch: its branches' commits, in order, on the newest main, in a worktree of its own beside this repository's.
const worktrees = () => new Map(git('worktree', 'list', '--porcelain').split('\n\n').map(w => [/^branch refs\/heads\/(.+)$/m.exec(w)?.[1], /^worktree (.+)$/m.exec(w)?.[1]]))
const taken = []
if (branches.length) {
  const repo = path.dirname(path.resolve(git('rev-parse', '--git-common-dir'))), home = path.join(repo, '..', 'bb-ship-batch')
  const away = () => { process.chdir(repo); spawnSync('git', ['worktree', 'remove', '--force', home]) }
  if (fs.existsSync(home)) away()
  git('fetch', '-q', 'origin', 'main')
  git('worktree', 'add', '-q', '--detach', home, 'origin/main')
  process.chdir(home)
  process.on('exit', away)
  for (const b of branches) {
    // Only what isn't in the batch yet: a branch made on top of another in it carries that one's commits too.
    const own = git('rev-list', '--reverse', '--no-merges', '--right-only', '--cherry-pick', `HEAD...${b}`).split('\n').filter(Boolean)
    if (!own.length) { say(`left out ${b}: nothing in it that isn't on main or in the batch already.`); continue }
    const picked = spawnSync('git', ['cherry-pick', ...own], { encoding: 'utf8' })
    if (picked.status === 0) { taken.push(b); continue }
    spawnSync('git', ['cherry-pick', '--abort'])
    say(`left out ${b}: its commits don't go onto the others cleanly (or are already on main); ship it by itself.\n${picked.stderr.trim()}`)
  }
  if (!taken.length) stop('none of those branches had anything to put on main.')
  say(`batch: ${taken.join(', ')}`)
  instead = () => {
    say(`the batch failed; shipping ${taken.join(', ')} one at a time`)
    unlock()
    const where = worktrees()
    let bad = 0
    for (const b of taken) {
      if (!where.get(b)) { say(`${b} has no worktree; ship it from one`); bad++; continue }
      bad += spawnSync('node', ['tools/ship.mjs', 'ship'], { cwd: where.get(b), env, stdio: 'inherit' }).status === 0 ? 0 : 1
    }
    return bad ? 1 : 0
  }
}

let sha
for (let tries = 0; ; tries++) {
  sha = checks()
  const pushed = spawnSync('git', ['push', 'origin', 'HEAD:main'], { encoding: 'utf8' })
  if (pushed.status === 0) break
  // Someone outside this lock pushed meanwhile: check again on top of theirs.
  if (tries >= 2) stop(`couldn't push to main after three tries:\n${pushed.stderr}`)
  say('main moved while checking; checking again on top of it')
}
instead = null
say(`pushed ${sha.slice(0, 7)} to main`)

const linux = step('linux', './linux.sh', [])
if (!linux.ok) stop(`pushed, but ./linux.sh failed, so production still runs the previous release; see ${linux.log}`)
const deploy = step('deploy', 'fly', ['deploy', '--local-only', '--ha=false'])
if (!deploy.ok) stop(`pushed, but fly deploy failed, so production still runs the previous release; see ${deploy.log}`)
const releases = step('releases', 'fly', ['releases', '-a', 'billding-blood'])
const latest = releases.out.split('\n').find(l => /^\s*v\d+/.test(l)) || ''
if (!/complete/.test(latest)) stop(`deployed, but the newest release isn't complete: ${latest.trim()}`)
let health = 0
for (let i = 0; i < 10 && health !== 200; i++) {
  health = Number(execFileSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', 'https://billdingsoftware.com/__health'], { encoding: 'utf8' }))
  if (health !== 200) spawnSync('sleep', ['6'])
}
if (health !== 200) stop(`deployed ${latest.trim()}, but https://billdingsoftware.com/__health says ${health}.`)
say(`SHIPPED ${sha.slice(0, 7)}${taken.length ? ` (${taken.join(', ')})` : ''} as ${latest.trim().split(/\s+/)[0]}; health 200`)
