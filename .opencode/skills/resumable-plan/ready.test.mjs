import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const tool = fileURLToPath(new URL('./ready.mjs', import.meta.url))
const plan = `| ID | State | Needs | Role | Areas | Owner/branch | Evidence or next action |
|---|---|---|---|---|---|---|
| A1 | OPEN | - | lead | api | - | Define |
| A2 | OPEN | A1 | worker | api | - | Build |
| A3 | OPEN | - | human | phone | - | Verify |
| A4 | OPEN | A3 | worker | ui | - | Finish |

### A1 — Define
### A2 — Build
### A3 — Verify
### A4 — Finish`

test('successive invocations use published progress and honor human gates', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'billd-'))
  t.after(() => rmSync(cwd, {recursive: true, force: true}))
  const run = (cmd, ...args) => execFileSync(cmd, args, {cwd, encoding: 'utf8', stdio: 'pipe'}).trim()
  const ready = mode => run(process.execPath, tool, mode)
  const write = (file, text) => writeFileSync(join(cwd, file), text)
  const publish = () => {
    run('git', 'add', '.')
    run('git', '-c', 'user.name=Test', '-c', 'user.email=fixture', 'commit', '--no-gpg-sign', '-m', 'progress')
    run('git', 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  }
  run('git', 'init')
  write('BILLD_QUEUE.txt', '# priority\nfirst.md\nsecond.md\n')
  write('first.md', plan)
  write('second.md', plan)
  publish()
  const next = plan.replace('A1 | OPEN', 'A1 | DONE')
  write('first.md', next)
  assert.equal(ready('--main'), 'first.md A1 (lead) Define\nsecond.md A1 (lead) Define')
  assert.equal(ready('--queue'), 'first.md A2 (worker) Build\nsecond.md A1 (lead) Define')
  publish()
  assert.equal(ready('--main'), ready('--queue'))
  for (const state of ['DONE', 'BLOCKED', 'CLAIMED', 'REVIEW']) {
    write('first.md', next.replace('A2 | OPEN', `A2 | ${state}`).replace('- | Build', 'branch | Build'))
    assert.equal(ready('--queue'), 'second.md A1 (lead) Define')
  }
  write('first.md', plan.replace('A1 | OPEN | -', 'A1 | OPEN | A2'))
  assert.throws(() => ready('--queue'), /cycle/)
  write('BILLD_QUEUE.txt', 'first.md\nfirst.md')
  assert.throws(() => ready('--queue'), /Duplicate tracker/)
})
