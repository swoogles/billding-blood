// Checks a branch the way AGENTS.md asks before shipping, and ships it: one at a time, however many agents are at it.
//   node tools/ship.mjs check          in a worktree with its work committed: rebase on origin/main, then the checks, with only the
//                                      browser suites the branch can break (`e2e/all.cjs --changed`). Pushes nothing.
//   node tools/ship.mjs check --all    the same, with every browser suite.
//   node tools/ship.mjs ship [--all]   the checks (--all: every browser suite), holding the shipping lock, then push to main, deploy,
//                                      and see it live.
//   node tools/ship.mjs queue [--all]  what's shipping, waiting to, passed its checks, or committed in a worktree in the last three
//                                      days (--all: ever) and not on main. Read-only. `/ship-queue` runs main's copy from any session.
//   node tools/ship.mjs ship <branch>…  ships several reviewed branches as one: their commits, in that order, on the newest main,
//                                      checked and deployed once. If that fails its checks, each is shipped by itself.
// Every ship checks in one worktree that stays (../bb-ship): Blood keeps its build and test caches by the worktree's path, so a
// worktree of its own each time would build and test everything from cold (about five minutes) where this takes under one.
// Checks: nothing uncommitted, no secrets or real addresses added, `blood test`, `./build.sh`, and `node e2e/all.cjs` on a database
// of its own, where only the suites in ALLOWED_TO_FAIL may fail. The lock is a directory in the repository's shared .git, so two
// worktrees can't ship at once; while waiting for it, main may move, and the checks run again on the newest main.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [how, ...rest] = process.argv.slice(2)
const every = rest.includes('--all')
const branches = how === 'ship' ? rest.filter(a => a !== '--all') : []
if ((how !== 'check' && how !== 'ship' && how !== 'queue') || (how !== 'ship' && rest.some(a => a !== '--all'))) {
  console.error('node tools/ship.mjs check [--all] | ship [branch…] | queue')
  process.exit(2)
}

const BLOOD = path.join(process.env.HOME, '.blood/bin/blood')
// Failing on main for reasons of its own. Take a suite off this list as soon as it's fixed.
const ALLOWED_TO_FAIL = new Set([])
const env = {
  ...process.env,
  PLAYWRIGHT: process.env.PLAYWRIGHT || '/Users/bfrasure/Repositories/bb-blood-web/out/browser-tests/node_modules/playwright',
  MCP_CLIENT: process.env.MCP_CLIENT || '/Users/bfrasure/Repositories/blood-foundation/out/mcp-client/node_modules/@modelcontextprotocol/client',
}
delete env.BROWSER

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', env }).trim()
const say = text => console.log(`ship: ${text}`)

// What every worktree can see, in the repository's shared .git: the lock, with who holds it and the step it's at; who is
// waiting for it, by pid; and each branch that passed `check`, at the commit that did.
const common = path.resolve(git('rev-parse', '--git-common-dir'))
const lock = path.join(common, 'ship.lock'), WAITING = path.join(common, 'ship.waiting'), READY = path.join(common, 'ship.ready')
const branch = () => git('rev-parse', '--abbrev-ref', 'HEAD')
const note = (dir, name, what) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, encodeURIComponent(name)), JSON.stringify({ ...what, at: Date.now() })) }
const notes = dir => fs.existsSync(dir) ? fs.readdirSync(dir).map(f => { try { return { file: path.join(dir, f), ...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) } } catch { return null } }).filter(Boolean) : []
let holding = false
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
  if (holding) fs.writeFileSync(`${lock}/step`, JSON.stringify({ name, at: Date.now() }))
  // Straight into the file: through a pipe, a program that exits just after printing a lot can lose the end of it.
  const fd = fs.openSync(log, 'w')
  const r = spawnSync(cmd, args, { env: { ...env, ...extra }, stdio: ['ignore', fd, fd] })
  fs.closeSync(fd)
  return { ok: r.status === 0, out: fs.readFileSync(log, 'utf8'), log }
}

// Runs several steps at once, each as `step` does, and waits for them all.
function together(steps) {
  fs.mkdirSync('out', { recursive: true })
  say(`${steps.map(s => s[0]).join(' and ')}…`)
  if (holding) fs.writeFileSync(`${lock}/step`, JSON.stringify({ name: steps.map(s => s[0]).join('+'), at: Date.now() }))
  const logs = steps.map(([name]) => `out/ship-${name}.log`)
  const line = steps.map(([, cmd, args], i) => `(${[cmd, ...args].map(a => `'${a}'`).join(' ')} > '${logs[i]}' 2>&1; echo $? > '${logs[i]}.code') &`).join(' ')
  spawnSync('bash', ['-c', `${line} wait`], { env, stdio: 'ignore' })
  return logs.map(log => ({ ok: fs.readFileSync(`${log}.code`, 'utf8').trim() === '0', out: fs.readFileSync(log, 'utf8'), log }))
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

  // Both at once: neither needs the other, and together they take little longer than the build alone.
  const [tests, build] = together([['blood-test', BLOOD, ['test']], ['build', './build.sh', []]])
  if (!tests.ok || !/failed=0 /.test(tests.out) || !/refused=0/.test(tests.out)) stop(`blood test failed; see ${tests.log}:\n${tests.out.split('\n').filter(l => /fail|refused|rejected/.test(l)).slice(0, 20).join('\n')}`)
  say(tests.out.trim().split('\n').pop())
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

if (how === 'queue') process.exit(queue())

if (how === 'check') {
  checks()
  note(READY, branch(), { branch: branch(), sha: git('rev-parse', 'HEAD'), dir: process.cwd(), every })
  say(`READY: ${git('rev-parse', '--short', 'HEAD')} passes ${every ? 'every check' : "every check, with the browser suites it can break"}. \`node tools/ship.mjs ship\` ships it.`)
  process.exit(0)
}

// Shipping: one at a time.
const began = Date.now()
const waiting = path.join(WAITING, String(process.pid))
process.on('exit', () => fs.rmSync(waiting, { force: true }))
for (;;) {
  try { fs.mkdirSync(lock); break } catch {}
  if (!fs.existsSync(waiting)) note(WAITING, String(process.pid), { branch: branch(), dir: process.cwd(), pid: process.pid, since: began })
  const who = fs.existsSync(`${lock}/who`) ? fs.readFileSync(`${lock}/who`, 'utf8') : '?'
  const age = (Date.now() - fs.statSync(lock).mtimeMs) / 60000
  if (age > 90) { say(`the lock is ${age.toFixed(0)} minutes old (${who}); taking it`); fs.rmSync(lock, { recursive: true, force: true }); continue }
  if (Date.now() - began > 120 * 60000) stop(`waited two hours for the shipping lock (${who}).`)
  say(`waiting for the shipping lock (${who})…`)
  spawnSync('sleep', ['30'])
}
fs.rmSync(waiting, { force: true })
fs.writeFileSync(`${lock}/who`, `${branch()} in ${process.cwd()}, pid ${process.pid}`)
fs.writeFileSync(`${lock}/ship.json`, JSON.stringify({ branch: branch(), dir: process.cwd(), pid: process.pid, branches, at: Date.now() }))
holding = true
// Once only: after a batch hands its branches on, the lock may be another's.
let held = true
const unlock = () => { if (held) fs.rmSync(lock, { recursive: true, force: true }); held = false; holding = false }
process.on('exit', unlock)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130))

// What's shipped: the branches' commits, in order, on the newest main, in the worktree that stays (../bb-ship), reset each time
// but never removed, so what it built and tested last time is still there. `ship` by itself ships the branch it's run in.
const worktrees = () => new Map(git('worktree', 'list', '--porcelain').split('\n\n').map(w => [/^branch refs\/heads\/(.+)$/m.exec(w)?.[1], /^worktree (.+)$/m.exec(w)?.[1]]))
const taken = []
const alone = !branches.length
if (alone && git('status', '--porcelain')) stop('there are uncommitted changes; commit them (or remove them) first.')
if (alone) branches.push(branch())
{
  const repo = path.dirname(common), home = path.join(repo, '..', 'bb-ship')
  git('fetch', '-q', 'origin', 'main')
  // Made again if it's gone, or was never one (someone may remove it, leaving it registered but missing).
  if (spawnSync('git', ['-C', home, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout?.trim() !== home) {
    fs.rmSync(home, { recursive: true, force: true })
    git('worktree', 'prune')
    git('worktree', 'add', '-q', '-f', '--detach', home, 'origin/main')
  }
  process.chdir(home)
  spawnSync('git', ['cherry-pick', '--abort'])
  git('checkout', '-q', '-f', '--detach', 'origin/main')
  // Untracked files go, but not ignored ones: out/ is what's warm.
  git('clean', '-q', '-fd')
  for (const b of branches) {
    // Only what isn't in the batch yet: a branch made on top of another in it carries that one's commits too.
    const own = git('rev-list', '--reverse', '--no-merges', '--right-only', '--cherry-pick', `HEAD...${b}`).split('\n').filter(Boolean)
    if (!own.length) { say(`left out ${b}: nothing in it that isn't on main or in the batch already.`); continue }
    const picked = spawnSync('git', ['cherry-pick', ...own], { encoding: 'utf8' })
    if (picked.status === 0) { taken.push(b); continue }
    spawnSync('git', ['cherry-pick', '--abort'])
    say(`left out ${b}: its commits don't go onto the others cleanly (or are already on main); ship it by itself.\n${picked.stderr.trim()}`)
  }
  if (!taken.length) stop(alone ? `${branches[0]} has nothing that isn't on main, or doesn't go onto it cleanly; rebase it by hand.` : 'none of those branches had anything to put on main.')
  if (!alone) say(`batch: ${taken.join(', ')}`)
  if (!alone) instead = () => {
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
// The repository's own checkout follows main, when it's on main: only forward, and never over changes of its own there.
{
  const repo = path.dirname(common), on = spawnSync('git', ['-C', repo, 'symbolic-ref', '-q', '--short', 'HEAD'], { encoding: 'utf8' }).stdout?.trim()
  if (on === 'main' && spawnSync('git', ['-C', repo, 'merge', '-q', '--ff-only', sha], { encoding: 'utf8' }).status !== 0) say(`${repo} stays where it was: it has changes of its own in the way`)
}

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
say(`SHIPPED ${sha.slice(0, 7)}${alone ? '' : ` (${taken.join(', ')})`} as ${latest.trim().split(/\s+/)[0]}; health 200`)

// What's shipping, waiting to, passed its checks, or is committed somewhere and not on main. Reads only, and takes no lock.
function queue() {
  try { git('fetch', '-q', 'origin', 'main') } catch { console.log('(couldn\'t fetch; origin/main may be behind)') }
  const ago = at => { const m = Math.round((Date.now() - at) / 60000); return m < 1 ? 'just now' : m < 90 ? `${m} min ago` : `${(m / 60).toFixed(1)} h ago` }
  const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
  // Commits on `ref` whose changes aren't on main, so a branch rebased and shipped counts as none.
  const unshipped = ref => { try { return git('rev-list', '--right-only', '--cherry-pick', '--no-merges', `origin/main...${ref}`).split('\n').filter(Boolean) } catch { return [] } }
  const subject = sha => git('log', '-1', '--format=%s', sha)
  console.log(`main: ${git('log', '-1', '--format=%h %s (%cr)', 'origin/main')}\n`)

  console.log('Shipping now:')
  if (!fs.existsSync(lock)) console.log('  nothing')
  else {
    let s = {}
    try { s = JSON.parse(fs.readFileSync(`${lock}/ship.json`, 'utf8')) } catch {}
    let st = null
    try { st = JSON.parse(fs.readFileSync(`${lock}/step`, 'utf8')) } catch {}
    const who = s.branch ? `${s.branches?.length ? `batch ${s.branches.join(', ')}` : s.branch} in ${s.dir}` : (fs.existsSync(`${lock}/who`) ? fs.readFileSync(`${lock}/who`, 'utf8') : 'someone')
    const dead = s.pid && !alive(s.pid) ? ' (its process has ended: the lock is left over, and the next ship takes it after 90 minutes)' : ''
    console.log(`  ${who}, since ${ago(s.at ?? fs.statSync(lock).mtimeMs)}${st ? `; at ${st.name}, since ${ago(st.at)}` : ''}${dead}`)
  }

  console.log('\nWaiting for the lock:')
  const queued = notes(WAITING).filter(w => alive(w.pid) || (fs.rmSync(w.file, { force: true }), false)).sort((a, b) => a.since - b.since)
  if (!queued.length) console.log('  nobody')
  for (const w of queued) console.log(`  ${w.branch} in ${w.dir}, since ${ago(w.since)}`)

  const where = new Map(git('worktree', 'list', '--porcelain').split('\n\n').filter(Boolean).map(w => [/^worktree (.+)$/m.exec(w)?.[1], { branch: /^branch refs\/heads\/(.+)$/m.exec(w)?.[1], head: /^HEAD (\w+)$/m.exec(w)?.[1] }]))
  console.log('\nPassed its checks, not on main:')
  let ready = 0
  for (const r of notes(READY).sort((a, b) => a.at - b.at)) {
    let now = null
    try { now = git('rev-parse', '--verify', '-q', `refs/heads/${r.branch}`) } catch {}
    if (!unshipped(r.sha).length) { fs.rmSync(r.file, { force: true }); continue }
    ready++
    const moved = now && now !== r.sha ? ` (the branch has moved on to ${now.slice(0, 7)} since: check it again)` : !now ? ' (the branch is gone)' : ''
    console.log(`  ${r.branch} at ${r.sha.slice(0, 7)} "${subject(r.sha)}", ${r.every ? 'every suite' : 'the suites it can break'}, checked ${ago(r.at)}${moved}`)
  }
  if (!ready) console.log('  none')

  // Old worktrees whose work reached main as other commits would bury today's, so only recent ones unless asked.
  console.log(`\nCommitted in a worktree, not on main${every ? '' : ', in the last three days'}:`)
  let some = 0, older = 0
  const found = []
  for (const [dir, w] of where) {
    if (!w.head || !fs.existsSync(dir)) continue
    const own = unshipped(w.head)
    if (own.length) found.push({ dir, w, own, at: Number(git('log', '-1', '--format=%ct', own[0])) * 1000 })
  }
  for (const { dir, w, own, at } of found.sort((a, b) => b.at - a.at)) {
    if (!every && Date.now() - at > 3 * 86400000) { older++; continue }
    some++
    let dirty = ''
    try { dirty = execFileSync('git', ['-C', dir, 'status', '--porcelain', '-uno'], { encoding: 'utf8' }).trim() ? ', with uncommitted changes' : '' } catch {}
    console.log(`  ${w.branch ?? `(detached at ${w.head.slice(0, 7)})`}: ${own.length} commit${own.length === 1 ? '' : 's'}, newest "${subject(own[0])}" (${ago(at)})${dirty}\n    ${dir}`)
  }
  if (!some) console.log('  none')
  if (older) console.log(`  and ${older} older; \`queue --all\` lists them`)
  return 0
}
