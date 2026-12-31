// More of a leader's formation editing: two dancers swapped; the pair turned and spread with two fingers on the pad; one
// dancer copied from the formation after; a formation started later, the next moving with it; and one removed for
// everyone, once they've said so, and brought back by Undo. The formations are the Scala reference's, with the song's
// second cue later.
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, ready, LONG } = require('../../../e2e/harness.cjs')
const { blocking, sheet } = require('../../../e2e/stage-reference.cjs')

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6)

run(async person => {
  const cues = { ...sheet, cues: [{ id: 'first', at: 0, name: 'Start' }, { id: 'last', at: 16, name: 'Finish' }] }
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(cues)}', 'test')`)
  const first = () => JSON.parse(sql("SELECT body FROM dance.stage_blocking WHERE piece = 'uprising'")).sections.first
  const p = await person('dance', 'admin@example.com', `${HOME}?show=music&piece=uprising`)
  const panel = p.locator('#formations[open]')
  await ready(p)
  await until('the formations to open', has(p, 'View formations'), LONG)
  await p.getByRole('button', { name: 'View formations', exact: true }).click()
  await panel.locator('.history').waitFor()
  const btn = name => panel.getByRole('button', { name, exact: true })
  const letter = l => panel.getByRole('group', { name: 'Section formations' }).getByRole('button', { name: new RegExp(`^${l}`) })
  const dancer = id => panel.locator(`main [data-dancer="${id}"]`)
  const saved = async () => { await panel.getByText('Saved', { exact: true }).waitFor(); return first() }
  await panel.getByText('Start', { exact: true }).first().click()
  await letter('A').click()

  // Swap: there for two picked, not one, and it trades their places.
  await dancer('7').click()
  await panel.getByText('1 selected').waitFor()
  check('no Swap for one', await panel.locator('.swap').isHidden())
  await dancer('12').click()
  await panel.getByText('2 selected').waitFor()
  await panel.locator('.swap').click()
  await until('swapped, for everyone', () => same(first().spots['7'], [2, -3]) && same(first().spots['12'], [0, 1.5]))
  check('the others where they were', same(first().spots['2'], [-9, 0]))

  // Two fingers on the pad: a quarter turn of the pair about their middle, then spread half as far again, unsnapped. The
  // page can't make real touches, so these are the pointer events a phone sends.
  await btn('More…').click()
  await btn('Pad settings').click()
  await p.getByLabel('Snap after turning or pinching').uncheck()
  await p.locator('.pad-settings button').click()
  const pad = panel.locator('.pad')
  await pad.waitFor()
  // Each is [type, finger, [x, y] from the middle of the pad]; the first finger stays put.
  const touch = events => pad.evaluate((el, events) => {
    el.setPointerCapture = () => {}
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2
    for (const [type, id, [x, y]] of events) el.dispatchEvent(new PointerEvent(type, { pointerId: id, isPrimary: id === 11, pointerType: 'touch', button: 0, clientX: cx + x, clientY: cy + y, bubbles: true }))
  }, events)
  const fingers = path => [['pointerdown', 11, [-50, 0]], ['pointerdown', 12, path[0]], ...path.slice(1).map(at => ['pointermove', 12, at])]
  const lift = path => [['pointerup', 12, path[path.length - 1]]]
  const quarter = [...Array(10)].map((_, i) => { const a = i / 9 * Math.PI / 2; return [-50 + 100 * Math.cos(a), 100 * Math.sin(a)] })
  await touch(fingers(quarter))
  await until('the turn shown as it goes', async () => /Turn 90°/.test(await pad.textContent()))
  check('nothing saved yet', same(first().spots['7'], [2, -3]))
  await touch(lift(quarter))
  await until('turned, for everyone', () => near(first().spots['7'], [3.25, .25]) && near(first().spots['12'], [-1.25, -1.75]))
  await saved()
  const apart = [...Array(6)].map((_, i) => [50 + i * 10, 0])
  await touch([...fingers(apart), ...lift(apart)])
  await until('spread, for everyone', () => near(first().spots['7'], [4.375, .75]) && near(first().spots['12'], [-2.375, -2.25]))
  await saved()
  await shot(p, 'dance-stage-twist')

  // Copy next: only Sky, to where they stand in B.
  await panel.locator('.picked-count').getByRole('button', { name: 'Clear' }).click()
  await panel.getByText('0 selected').waitFor()
  await dancer('7').click()
  await panel.getByText('1 selected').waitFor()
  await btn('Formation…').click()
  const copy = p.locator('dialog.copy-positions[open]')
  await copy.getByText('Copy positions: 1 selected').waitFor()
  await copy.getByRole('button', { name: /^Copy next · Start, count 4/ }).click()
  await until('Sky copied from B', () => same(first().spots['7'], [2, 0]) && near(first().spots['12'], [-2.375, -2.25]))
  await saved()

  // B starts four counts later, and C after it moves with it.
  await letter('B').click()
  await btn('Formation…').click()
  await copy.getByLabel('Start at count').fill('8')
  await copy.getByRole('button', { name: 'Apply timing' }).click()
  await until('B later, for everyone, and C with it', () => first().subs[0].at === 8 && first().subs[1].at === 20)
  await until('and shown so', async () => /Count 8/.test(await letter('B').textContent()) && /Count 20/.test(await letter('C').textContent()))
  await saved()

  // C goes, once they've said so; saying no keeps it.
  await letter('C').click()
  let asked = ''
  p.once('dialog', d => { asked = d.message(); d.dismiss() })
  await btn('Formation…').click()
  await copy.getByRole('button', { name: 'Remove formation C' }).click()
  await until('asked first', () => asked === 'Remove Start, count 20 for everyone? Undo can restore it.')
  check('kept when they say no', first().subs.length === 2)
  p.once('dialog', d => d.accept())
  await btn('Formation…').click()
  await copy.getByRole('button', { name: 'Remove formation C' }).click()
  await until('removed, for everyone', () => first().subs.length === 1 && first().subs[0].at === 8)
  await until('and from the letters', async () => await letter('C').count() === 0)
  await saved()
  await btn('Undo').click()
  await until('Undo brings it back', () => first().subs.length === 2 && first().subs[1].at === 20)
  await until('with its letter', async () => await letter('C').count() === 1)
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising'`)
})
