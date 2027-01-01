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
  { name: 'alive', device: 'build-01', title: 'Alive', step: 'reach', every: 30, timeout: 5, run: ['true'] },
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
  await until('the lab', has(p, 'Lab', '0 of 20 steps done', 'Next', 'Back up the desktop', 'Now, by hand · 0 of 8', 'OpenCode on build-01 · 0 of 4', 'Before the gear arrives · 0 of 2'))
  // A step can say what to paste in Terminal on the Mac, with a button to copy it.
  check('what to paste for a step', await p.locator('.stage .paste pre').filter({ hasText: 'tools/opencode-remote.command build-01' }).count() === 1)
  check('with its button', await p.getByRole('button', { name: 'Copy: ~/Repositories/billding-blood/tools/opencode-remote.command build-01' }).count() === 1)
  await shot(p, 'lab-steps')
  await p.getByRole('checkbox', { name: 'Back up the desktop' }).first().click()
  await until('ticked', has(p, '1 of 20 steps done', 'Now, by hand · 1 of 8'))
  await until('saved by whom', async () => sql(`SELECT done_by FROM lab.steps WHERE id = 'backup' AND done_at IS NOT NULL`) === 'admin@example.com')
  check('the next step moves on', (await words(p)).match(/Next\s+Download and verify a Linux installer/) !== null)
  await p.reload()
  await until('still ticked after reloading', has(p, '1 of 20 steps done'))
  check('and says so to a screen reader', await p.getByRole('checkbox', { name: 'Back up the desktop' }).getAttribute('aria-checked') === 'true')
  await p.getByRole('checkbox', { name: 'Back up the desktop' }).click()
  await until('unticked', async () => sql(`SELECT count(*) FROM lab.steps WHERE done_at IS NOT NULL`) === '0')

  // The guide: with no runner, its first part is open, and its button makes the Mac's key.
  await until('the guide, at its first part', has(p, 'No runner yet.', 'Connect the Mac', 'Make its key', 'Start it on the Mac', 'Keep it running', 'Give it a check'))
  await press(p, 'Make the key for mac')
  await until('the key', async () => (await p.locator('pre.key').count()) === 1)
  const key = (await p.locator('pre.key').innerText()).trim()
  check('a key of its own, of which only the hash is kept', /^lab_[A-Za-z0-9_-]{43}$/.test(key) && sql(`SELECT count(*) FROM lab.runners WHERE name = 'mac' AND key_hash <> '${key}'`) === '1', key)
  // On a Mac, it says what to paste in Terminal, with a button to copy each, and takes this device to be the runner's.
  await until('what to paste, on to the next part', has(p, "mac's key, shown only now", 'Then paste this in Terminal', 'tools/lab-runner.command', 'tail -n 20 ~/Library/Logs/billding-lab-runner.log'))
  check('the first part is ticked', await p.locator('.part.done').count() === 1 && (await p.locator('.part.now .title').innerText()) === 'Start it on the Mac')
  await until('this device is the runner', has(p, 'This device is mac, whose runner is stopped'))
  if (!process.env.BROWSER) {
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await p.getByRole('button', { name: 'Copy: ~/Repositories/billding-blood/tools/lab-runner.command' }).click()
    await until('copied', has(p, 'Copied'))
    check('what was copied', await p.evaluate(() => navigator.clipboard.readText()) === '~/Repositories/billding-blood/tools/lab-runner.command')
  }
  await shot(p, 'lab-key')
  await p.reload()
  await until('shown only once', has(p, "mac's key was shown once"))
  check('not again', await p.locator('pre.key').count() === 0)
  await until('and this device is still the runner', has(p, 'This device is mac'))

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
  // With a check going, the guide is done; the runner starting ticked its step; and a step shows the checks that are about it.
  check('the guide is done', !(await words(p)).includes('Connect the Mac'))
  check('the step of starting it ticked itself', sql(`SELECT done_by FROM lab.steps WHERE id = 'runner' AND done_at IS NOT NULL`) === 'mac')
  check('a step shows its check', (await p.locator('.stage .for-step .command').filter({ hasText: 'Alive' }).innerText()).includes('Passed'))
  const me = await p.request.get(`${p.site}/runner/me`, { headers: { Authorization: `Bearer ${key}` } })
  check('a key says whose it is', me.status() === 200 && (await me.json()).name === 'mac', me.status())
  // ?this= says which runner this device is; none, here, and then the runner's own button says it is.
  await p.goto(`${p.site}${HOME}?this=laptop`)
  await until('the page again', has(p, 'Runners', 'Alive'))
  check('is not the runner', !(await words(p)).includes('This device is mac,') && !p.url().includes('this='), p.url())
  await p.getByRole('button', { name: 'This device is mac' }).click()
  await until('is now', has(p, 'This device is mac, whose runner is running', 'on mac, this device'))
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
  await p.getByRole('textbox', { name: 'Its name' }).fill('The Mac')
  await press(p, 'Make its key')
  await until('a bad name', has(p, 'Name it with a-z, 0-9 and -'))
  await p.getByRole('textbox', { name: 'Its name' }).fill('mac')
  await press(p, 'Make its key')
  await until('a new key', async () => (await p.locator('pre.key').count()) === 1)
  const old = runner(key, COMMANDS, ['--once'])
  await new Promise(done => old.on('exit', done))
  check('the old key is refused', old.said.includes('refused the key'), old.said)

  for (const r of runners) await stopped(r)
  check('no server errors', serverErrors().length === 0, serverErrors())
})
