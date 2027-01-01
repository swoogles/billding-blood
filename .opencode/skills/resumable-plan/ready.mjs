import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const mode = process.argv[2]
const queue = mode === '--queue' || mode === '--main'
const read = path => mode === '--main'
  ? execFileSync('git', ['show', `origin/main:${path}`], { encoding: 'utf8' })
  : readFileSync(path, 'utf8')
const assert = (ok, message) => { if (!ok) throw Error(message) }
const list = s => s === '-' ? [] : s.split(',').map(x => x.trim())
const paths = queue ? read('BILLD_QUEUE.txt').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#')) : [mode]
assert(new Set(paths).size === paths.length, 'Duplicate tracker in BILLD_QUEUE.txt')
const output = []
for (const path of paths) {
  if (queue) assert(/^(?:[\w.-]+\/)*[\w.-]+\.md$/.test(path) && !path.split('/').includes('..'), `Invalid tracker path: ${path}`)
  try {
    output.push(...candidates(read(path), path))
  } catch (err) {
    throw new Error(`${path}: ${err.message}`)
  }
}
for (const line of output) console.log(line)

function candidates(text, path) {
  const result = []
  const rows = new Map()
  const lines = text.split(/\r?\n/)
  const start = lines.indexOf('| ID | State | Needs | Role | Areas | Owner/branch | Evidence or next action |')
  assert(start >= 0, 'Missing task table')
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break
    const fields = line.split('|').slice(1, -1).map(s => s.trim())
    const [id, state, needs, role, areas, owner, note] = fields
    assert(fields.length === 7 && fields.every(Boolean), line)
    assert(/^[A-Z]+\d+$/.test(id) && !rows.has(id), `Invalid or duplicate ID ${id}`)
    assert(lines.some(l => l.startsWith(`### ${id} — `)), `Missing brief ${id}`)
    assert(['OPEN','CLAIMED','REVIEW','BLOCKED','DONE'].includes(state), line)
    assert(['worker','lead','human'].includes(role) && areas !== '-', line)
    if (['CLAIMED','REVIEW'].includes(state)) assert(owner !== '-', line)
    if (state !== 'OPEN') assert(note !== '-', line)
    rows.set(id, { id, state, needs: list(needs), role, areas: list(areas), owner, note })
  }
  assert(rows.size, 'Empty task table')
  const checked = new Set()
  function visit(id, trail = []) {
    if (checked.has(id)) return
    assert(rows.has(id) && !trail.includes(id), `Unknown dependency or cycle: ${[...trail,id].join(' -> ')}`)
    const row = rows.get(id)
    for (const dep of row.needs) {
      visit(dep, [...trail,id])
      if (['DONE','CLAIMED','REVIEW'].includes(row.state)) assert(rows.get(dep).state === 'DONE', `${id} needs ${dep}`)
    }
    checked.add(id)
  }
  const busy = new Set()
  for (const row of rows.values()) {
    visit(row.id)
    if (['CLAIMED','REVIEW'].includes(row.state) || (row.state === 'BLOCKED' && row.owner !== '-')) {
      for (const area of row.areas) {
        assert(!busy.has(area), `Conflicting claim: ${area}`)
        busy.add(area)
      }
    }
  }
  for (const {id, state, needs, role, areas, note} of rows.values()) {
    if (state !== 'OPEN' || needs.some(dep => rows.get(dep).state !== 'DONE')) continue
    if (areas.some(area => busy.has(area))) continue
    if (queue) {
      // These are alternatives for one invocation. Only parallel batches reserve each area.
      if (role !== 'human') result.push(`${path} ${id} (${role}) ${note}`)
      continue
    }
    result.push(`${role}: ${id}`)
    for (const area of areas) busy.add(area)
  }
  return result
}
