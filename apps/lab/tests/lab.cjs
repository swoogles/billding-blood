// Lab: someone not let in is turned away; steps tick and stay ticked; a runner's key is made once; and a real runner
// (`out/billding lab-runner`) runs the commands in its own file for the page, refuses any other, and loses a job when it starts again.
//   node apps/lab/build.mjs && PLAYWRIGHT=… node apps/lab/tests/lab.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, words, has, press } = require('../../../e2e/next.cjs')('lab')
const { run, sql, check, until, shot, nap, serverErrors, PORT } = require('../../../e2e/harness.cjs')
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path')

const n = String(Date.now()).slice(-6)
const runners = []
// A runner on this machine with `commands`, and its key.
function runner(key, commands, extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-runner-'))
  const file = path.join(dir, 'runner.json')
  fs.writeFileSync(file, JSON.stringify({ server: `http://lab.localhost:${PORT}`, commands }))
  const r = spawn('./out/billding', ['lab-runner', ...extra], { env: { ...process.env, LAB_RUNNER_CONFIG: file, LAB_RUNNER_KEY: key }, stdio: ['ignore', 'ignore', 'pipe'] })
  r.said = ''
  r.stderr.on('data', d => { r.said += d })
  runners.push(r)
  return r
}
const stopped = r => new Promise(done => { if (r.exitCode !== null || r.signalCode !== null) return done(); r.on('exit', done); r.kill() })
const COMMANDS = [
  { name: 'hello', device: 'build-01', title: 'Say hello', run: ['sh', '-c', 'echo hello from the lab'] },
  { name: 'fails', device: 'build-01', title: 'Fail', run: ['sh', '-c', 'echo nope >&2; exit 3'] },
  { name: 'wipe', device: 'kvm-01', title: 'Wipe everything', confirm: true, run: ['echo', 'pretend', 'wipe'] },
  { name: 'slow', title: 'Sleep', run: ['sleep', '30'] },
  { name: 'alive', device: 'build-01', title: 'Alive', every: 30, timeout: 5, run: ['true'] },
  { name: 'answers', device: 'kvm-01', title: 'Answers', every: 30, timeout: 5, run: ['sh', '-c', 'echo no route to host; exit 2'] },
]

run(async person => {
  sql(`UPDATE lab.steps SET done_at = NULL, done_by = '', note = ''; DELETE FROM lab.runners`)

  // Only the lab group and admins get in.
  const pal = await person('lab', `pal@${n}.example.com`, HOME)
  await until('sent to ask to be let in', has(pal, 'Ask to use Lab'))
  const refused = await pal.request.get(`${pal.site}/api/lab`)
  check('and so is the API', refused.status() === 403, refused.status())

  // Steps: the next one, ticked at once, kept by the server, and unticked.
  const p = await person('lab', 'admin@example.com', HOME)
  await until('the lab', has(p, 'Lab', '0 of 15 steps done', 'Next', 'Back up the desktop', 'Before delivery · 0 of 5'))
  await shot(p, 'lab-steps')
  await p.getByRole('checkbox', { name: 'Back up the desktop' }).first().click()
  await until('ticked', has(p, '1 of 15 steps done', 'Before delivery · 1 of 5'))
  await until('saved by whom', async () => sql(`SELECT done_by FROM lab.steps WHERE id = 'backup' AND done_at IS NOT NULL`) === 'admin@example.com')
  check('the next step moves on', (await words(p)).match(/Next\s+Check HDMI at boot/) !== null)
  await p.reload()
  await until('still ticked after reloading', has(p, '1 of 15 steps done'))
  check('and says so to a screen reader', await p.getByRole('checkbox', { name: 'Back up the desktop' }).getAttribute('aria-checked') === 'true')
  await p.getByRole('checkbox', { name: 'Back up the desktop' }).click()
  await until('unticked', async () => sql(`SELECT count(*) FROM lab.steps WHERE done_at IS NOT NULL`) === '0')

  // A runner's key: shown once; a bad name is caught first.
  await until('no runner yet', has(p, 'No runner yet.'))
  await press(p, 'Connect a runner')
  await p.getByRole('textbox', { name: 'Its name' }).fill('The Mac')
  await press(p, 'Make its key')
  await until('a bad name', has(p, 'Name it with a-z, 0-9 and -'))
  await p.getByRole('textbox', { name: 'Its name' }).fill('mac')
  await press(p, 'Make its key')
  await until('the key', async () => (await p.locator('pre.key').count()) === 1)
  const key = (await p.locator('pre.key').innerText()).trim()
  check('a key of its own, of which only the hash is kept', /^lab_[A-Za-z0-9_-]{43}$/.test(key) && sql(`SELECT count(*) FROM lab.runners WHERE name = 'mac' AND key_hash <> '${key}'`) === '1', key)
  await shot(p, 'lab-key')
  await press(p, 'Done')
  await until('shown only once', async () => (await p.locator('pre.key').count()) === 0)

  // Anything but the key is refused before anything is asked.
  for (const bad of ['', 'Bearer lab_nope', `Bearer ${key}x`]) {
    const r = await p.request.post(`${p.site}/runner/next`, { headers: bad ? { Authorization: bad } : {}, data: {} })
    check(`"${bad}" is refused`, r.status() === 401, r.status())
  }

  // The runner says what it offers, and the page shows each device's commands.
  let mac = runner(key, COMMANDS)
  await until('the runner says hello', async () => sql(`SELECT jsonb_array_length(commands) FROM lab.runners`) === '6', 15000)
  await p.reload()
  await until('the runner offers its commands', has(p, 'build-01', 'Say hello', 'kvm-01', 'Wipe everything', 'Other', 'Sleep', 'on mac'))
  check('and never what they run', !sql(`SELECT commands::text FROM lab.runners`).includes('echo'))
  await until('it shows as running', has(p, 'Running · 6 commands'))
  // Checks run by themselves as the runner starts: a device is up when they pass, and says which failed when not.
  await until('checked', async () => sql(`SELECT string_agg(command || ' ' || exit, ',' ORDER BY command) FROM lab.checks`) === 'alive 0,answers 2', 15000)
  await p.reload()
  await until('up and down', has(p, 'Up · checked', 'Down: Answers failed · checked'))
  check('what a check printed is kept', sql(`SELECT output FROM lab.checks WHERE command = 'answers'`).includes('no route to host'))
  const stray = await p.request.post(`${p.site}/runner/check`, { headers: { Authorization: `Bearer ${key}` }, data: { command: 'hello', exit: 0 } })
  check('a command that is not a check is not kept as one', stray.status() === 404 && sql(`SELECT count(*) FROM lab.checks`) === '2', stray.status())
  await shot(p, 'lab-commands')

  // Run one: it waits, runs, and says what it printed.
  await p.getByRole('button', { name: 'Run Say hello' }).click()
  await until('it ran', has(p, 'Say hello · build-01', 'Done'), 15000)
  await press(p, 'Output')
  await until('what it printed', has(p, 'hello from the lab'))
  check('asked by whom', sql(`SELECT asked_by || ' ' || state || ' ' || exit FROM lab.jobs WHERE command = 'hello'`) === 'admin@example.com done 0')

  // One that fails says its exit and its errors.
  await p.getByRole('button', { name: 'Run Fail' }).click()
  await until('it failed', has(p, 'Failed (exit 3)'), 15000)
  check('with its errors', sql(`SELECT output FROM lab.jobs WHERE command = 'fails'`).includes('nope'))

  // One that asks is pressed twice; Cancel leaves it.
  await p.getByRole('button', { name: 'Run Wipe everything' }).click()
  await until('asks again', has(p, 'Press again to run'))
  await press(p, 'Cancel')
  await nap(300)
  check('nothing ran', sql(`SELECT count(*) FROM lab.jobs WHERE command = 'wipe'`) === '0')
  await p.getByRole('button', { name: 'Run Wipe everything' }).click()
  await p.getByRole('button', { name: 'Run Wipe everything' }).click()
  await until('ran after the second press', async () => sql(`SELECT state FROM lab.jobs WHERE command = 'wipe'`) === 'done', 15000)

  // A runner started again with fewer commands: what it was running is lost, and a job for a command it no longer has is refused.
  await p.getByRole('button', { name: 'Run Sleep' }).click()
  await until('running', async () => sql(`SELECT state FROM lab.jobs WHERE command = 'slow'`) === 'running', 15000)
  await stopped(mac)
  sql(`INSERT INTO lab.jobs (id, runner, command, asked_by) VALUES ('old-${n}', 'mac', 'hello', 'admin@example.com')`)
  mac = runner(key, COMMANDS.filter(c => c.name !== 'hello'))
  await until('lost', has(p, 'Lost: mac stopped while running it'), 15000)
  await until('refused', has(p, "Refused: not in mac's file"), 15000)
  const asked = await p.request.post(`${p.site}/api/lab/jobs`, { data: { runner: 'mac', command: 'hello' } })
  check('the page can no longer ask for it', asked.status() === 400 && (await asked.text()).includes("doesn't offer that command"), asked.status())
  await shot(p, 'lab-runs')

  // --once asks once and stops; a new key stops the old one.
  await stopped(mac)
  await press(p, 'Connect a runner')
  await press(p, 'Make its key')
  await until('a new key', async () => (await p.locator('pre.key').count()) === 1)
  const old = runner(key, COMMANDS, ['--once'])
  await new Promise(done => old.on('exit', done))
  check('the old key is refused', old.said.includes('refused the key'), old.said)

  for (const r of runners) await stopped(r)
  check('no server errors', serverErrors().length === 0, serverErrors())
})
