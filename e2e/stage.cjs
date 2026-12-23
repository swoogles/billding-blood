const { run, sql } = require('./harness.cjs')
const { upload, sheet, blocking } = require('./stage-reference.cjs')
const assert = require('node:assert/strict')

run(async person => {
  const endpoint = '/api/dance/stage/uprising'
  const guest = await person('dance')
  assert.equal((await guest.api('GET', endpoint)).status(), 401)
  const dancer = await person('dance', 'viewer@example.com')
  const admin = await person('dance', 'admin@example.com')
  const read = async p => {
    const r = await p.api('GET', endpoint)
    assert.equal(r.status(), 200)
    return r.json()
  }
  assert.equal((await dancer.api('GET', '/api/dance/stage/unknown')).status(), 404)
  const seed = (table, data) => sql(`INSERT INTO dance.${table}(piece,body,updated_by)
    VALUES ('uprising','${JSON.stringify(data)}','stage-fixture')`)
  try {
    seed('stage_plans', upload)
    seed('stage_blocking', blocking)
    const initial = await read(dancer)
    assert.equal(initial.canEdit, false)
    assert.equal(initial.plan.formations[0].note, 'Keep')
    seed('cue_sheets', sheet)
    const result = await read(admin)
    assert.equal(result.canEdit, true)
    assert.deepEqual(result.plan.formations.map(f => [f.name, f.hold, f.transition]),
      [['Start', 2, 1], ['Start', 5, 4], ['Finish', 0, 0]])
    assert.equal(result.plan.names['7'], 'Sky')
    assert.equal(result.blocking.sections.first.subs.length, 2)
    assert.equal((await dancer.api('PUT', endpoint, blocking)).ok(), false)
  } finally {
    for (const table of ['stage_plans', 'stage_blocking', 'cue_sheets'])
      sql(`DELETE FROM dance.${table} WHERE piece='uprising' AND updated_by='stage-fixture'`)
  }
})
