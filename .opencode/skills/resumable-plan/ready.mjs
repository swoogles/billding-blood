import { readFileSync } from 'node:fs'

const text = readFileSync(process.argv[2], 'utf8')
const assert = (ok, message) => { if (!ok) throw Error(message) }
const list = s => s === '-' ? [] : s.split(',').map(x => x.trim())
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
  rows.set(id, { id, state, needs: list(needs), role, areas: list(areas), owner })
}
assert(rows.size, 'Empty task table')
const checked = new Set()
function visit(id, path = []) {
  if (checked.has(id)) return
  assert(rows.has(id) && !path.includes(id), `Unknown dependency or cycle: ${[...path,id].join(' -> ')}`)
  const row = rows.get(id)
  for (const dep of row.needs) {
    visit(dep, [...path,id])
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
for (const {id, state, needs, role, areas} of rows.values()) {
  if (state !== 'OPEN' || needs.some(dep => rows.get(dep).state !== 'DONE')) continue
  if (areas.some(area => busy.has(area))) continue
  console.log(`${role}: ${id}`)
  for (const area of areas) busy.add(area)
}
