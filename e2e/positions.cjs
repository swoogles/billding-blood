// Dedicated copy only: the concurrency checks replace synthetic sections.
const { run, sql } = require('./harness.cjs')
const { blocking, sheet } = require('./stage-reference.cjs')
const assert = require('node:assert/strict')

run(async person => {
  assert.ok(process.env.DB?.endsWith('_e2e_positions') && process.env.PGHOST === '127.0.0.1',
    'Run via PGHOST=127.0.0.1 node e2e/all.cjs positions')
  const path = '/api/dance/stage/uprising'
  const seed = structuredClone(blocking)
  sheet.cues.push({ id: 'encore', name: 'Encore', at: 16 })
  seed.sections.first.subs[0].extra = 'Scala extension'
  sql(`INSERT INTO dance.stage_blocking (piece,body,updated_by) VALUES ('uprising','${JSON.stringify(seed)}','test');
       INSERT INTO dance.cue_sheets (piece,body,updated_by) VALUES ('uprising','${JSON.stringify(sheet)}','test');
       INSERT INTO dance.piece_leaders (piece,email,added_by) VALUES ('uprising','lee@example.com','test')`)
  const admin = await person('dance', 'admin@example.com')
  const lee = await person('dance', 'lee@example.com')
  const guest = await person('dance', 'viewer@example.com')
  const read = async () => (await (await admin.api('GET', path)).json()).blocking
  const write = async (p, body) => {
    const r = await p.api('PUT', path + '/positions', body)
    if (r.status() >= 500) throw Error(await r.text())
    return r.status()
  }
  const edit = (b, cue, at, x, owner = 'admin@example.com') => {
    const expected = b.sections[cue]
    const [u, v] = (at ? expected.subs.find(s => s.at === at) : expected).spots['7']
    return { owner, expected, stage: b.stage, teams: b.teams, cueTime: sheet.cues.find(c => c.id === cue).at,
      movement: { cue, at, steps: [{ id: '7', before: { x: u, y: v }, after: { x, y: v } }] } }
  }
  const base = await read()
  const first = edit(base, 'first', 4, 4)
  const remove = { ...first, movement: { cue: 'first', at: 4, steps: [], removing: true, part: base.sections.first.subs[0] } }
  assert.equal(await write(admin, remove), 409, 'never drop an unfamiliar Scala field')
  const create = { ...first, cueTime: 16, movement: { cue: 'encore', at: 0, steps: [],
    created: { counts: 4, subs: [], spots: base.sections.first.spots } } }
  const partial = structuredClone(create)
  delete partial.movement.created.spots['7']
  assert.equal(await write(admin, partial), 400)
  assert.equal(await write(admin, create), 204)
  assert.equal(await write(admin, create), 204)
  const competing = structuredClone(create)
  competing.movement.created.spots['7'] = [4, 0]
  assert.equal(await write(admin, competing), 409)
  sql(`UPDATE dance.stage_blocking SET body=jsonb_set(body,'{sections,encore,extra}','true') WHERE piece='uprising'`)
  create.movement.removing = true
  assert.equal(await write(admin, create), 409)
  assert.equal(sql("SELECT body#>>'{sections,encore,extra}' FROM dance.stage_blocking WHERE piece='uprising'"), 'true')
  const last = edit(base, 'last', 0, 3, 'lee@example.com')
  assert.equal(await write(guest, { ...first, owner: 'viewer@example.com' }), 403)
  assert.equal(await write(lee, first), 403)
  assert.equal(await write(admin, edit(base, 'first', 4, 10)), 400)
  assert.equal(await write(admin, { ...first, cueTime: 3 }), 409)
  assert.equal(await write(admin, edit(base, 'first', 16, 2)), 409)
  assert.deepEqual(await Promise.all([write(admin, first), write(lee, last)]), [204, 204])
  const stamp = () => sql("SELECT updated_at FROM dance.stage_blocking WHERE piece='uprising'")
  const saved = stamp()
  assert.equal(await write(admin, first), 204)
  assert.equal(stamp(), saved)
  assert.equal(sql("SELECT body#>>'{sections,first,subs,0,extra}' FROM dance.stage_blocking WHERE piece='uprising'"), 'Scala extension')
  const now = await read()
  assert.deepEqual(now.sections.last.spots['7'], [3, 1.5])
  assert.deepEqual(now.sections.first.subs[0].spots['7'], [4, 0])
  assert.deepEqual(now.names, base.names)
  assert.equal(await write(admin, edit(base, 'first', 4, 5)), 409)
  const race = await Promise.all([write(admin, edit(now, 'last', 0, 6)), write(lee, edit(now, 'last', 0, 7, 'lee@example.com'))])
  assert.deepEqual(race.sort(), [204, 409])
  // The same jsonb_set operation as Scala, without a Blood revision number.
  sql(`UPDATE dance.stage_blocking SET body=jsonb_set(body,'{sections,first,spots,2}','[0,0]') WHERE piece='uprising'`)
  assert.equal(await write(admin, edit(now, 'first', 4, 5)), 409)
  const refreshed = await read()
  sql(`UPDATE dance.stage_blocking SET body=jsonb_set(body,'{teams,A}','[2]') WHERE piece='uprising'`)
  assert.equal(await write(admin, edit(refreshed, 'first', 4, 5)), 409)
})
