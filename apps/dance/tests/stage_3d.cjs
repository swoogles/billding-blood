// The stage in 3D and the coach (once e2e/stage_3d.cjs, stage_coach.cjs): drawn with WebGL, seen from another seat, a tap on a
// dancer picks them, and it stays 3D until switched back. In the mirror the floor turns over and a nudge goes the way it looks;
// the coach says where someone goes before each walk.
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, LONG } = require('../../../e2e/harness.cjs')

const stage = { half_width: 7, half_depth: 5, wing: 2 }
const blocking = { stage, teams: { A: [1, 2], B: [3] }, sections: {
  first: { spots: { 1: [-2, 0], 2: [2, .2], 3: [0, -4] }, subs: [{ at: 4, spots: { 1: [4, 3], 2: [-2, .2], 3: [0, -4] } }] },
} }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'Start' }] }

run(async person => {
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(sheet)}', 'test')`)
  const p = await person('dance', 'admin@example.com', `${HOME}?show=music&piece=uprising`)
  // Some test browsers can't speak: a stand-in hears what would be said.
  await p.addInitScript(() => {
    window.said = []
    window.SpeechSynthesisUtterance ??= function (text) { this.text = text }
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: u => window.said.push(u.text), cancel() {} } })
  })
  await p.reload()
  const dialog = p.locator('#formations[open]')
  const open = async () => {
    await until('the formations to open', has(p, 'View formations'), LONG)
    await p.getByRole('button', { name: 'View formations', exact: true }).click()
    await dialog.locator('.history').waitFor()
  }
  const more = () => dialog.getByRole('button', { name: 'More…' }).click()
  const done = () => dialog.getByRole('button', { name: 'Done' }).click()
  await open()

  // The mirror: A1, stage right, shows on the audience's right, and a nudge right goes right on screen, to less x.
  const one = dialog.locator('[data-dancer="1"]')
  const x = async () => { const r = await one.locator('.disc').boundingBox(); return r.x + r.width / 2 }
  const floor = await dialog.locator('main svg').boundingBox(), middle = floor.x + floor.width / 2
  check('A1 on the left', await x() < middle)
  await more()
  await dialog.getByLabel('Mirror, as in the studio').check()
  await done()
  await until('turned over', async () => await x() > middle)
  const disc = await one.locator('.disc').boundingBox()
  await p.mouse.click(disc.x + disc.width / 2, disc.y + disc.height / 2)
  await dialog.getByText('1 selected').waitFor()
  await dialog.locator('.pad').press('ArrowRight')
  await until('nudged the way it looks', async () => await one.getAttribute('transform') === 'translate(-2.5 0)')
  await shot(p, 'dance-stage-mirror')
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click()
  await until('and back', async () => await one.getAttribute('transform') === 'translate(-2 0)')

  // The coach, for A1: their walk to downstage left is called before it starts, once.
  await more()
  await dialog.getByLabel('Mirror, as in the studio').uncheck()
  await dialog.getByLabel('Which one are you?').selectOption('1')
  await dialog.getByLabel('Coach me while it plays').check()
  await done()
  await dialog.getByRole('button', { name: 'Play from here' }).click()
  await until('their walk called', () => p.evaluate(() => window.said.some(w => /^downstage left, \d+ counts$/.test(w))), LONG)
  await dialog.getByRole('button', { name: 'Stop playing' }).click()
  check('said once', await p.evaluate(() => window.said.filter(w => /counts/.test(w)).length) === 1, await p.evaluate(() => window.said))

  // In 3D.
  await dialog.getByRole('button', { name: 'Stage in 3D' }).click()
  const canvas = dialog.locator('canvas.stage3d')
  await canvas.waitFor()
  check('drawn with WebGL', await canvas.evaluate(c => !!c.getContext('webgl2')))
  const where = id => p.evaluate(id => document.querySelector('#formations').view3d()?.where(id), id)
  await until('everyone stands on it', async () => !!(await where('3')))
  check('their numbers over them', await dialog.locator('.stage3d-tags span:not([hidden])').count() === 3)
  const cameras = dialog.getByRole('group', { name: 'Camera' })
  // Where dancer 3 is once the camera has settled in a seat.
  const seat = async name => {
    await cameras.getByRole('button', { name, exact: true }).click()
    let last
    return until(`seen from ${name}`, async () => {
      const now = await where('3'), still = last && Math.abs(now.x - last.x) < .5 && Math.abs(now.y - last.y) < .5
      last = now
      return still && now
    }, LONG)
  }
  const top = await seat('Top')
  await dialog.locator('.picked-count').getByRole('button', { name: 'Clear' }).click()
  await until('nobody picked', async () => await dialog.locator('.stage3d-tags span.picked').count() === 0)
  const box = await canvas.boundingBox(), three = await where('3')
  await p.mouse.click(box.x + three.x, box.y + three.y)
  await until('a tap picks them', async () => await dialog.locator('.stage3d-tags span.picked').count() === 1)
  const front = await seat('Front row')
  check('the front row sees them from somewhere else than above', Math.abs(front.y - top.y) > 20 && front.deep < top.deep, [top, front])
  await shot(p, 'dance-stage-3d')

  // It stays 3D for next time, until switched back.
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await p.getByRole('button', { name: 'View formations', exact: true }).click()
  await canvas.waitFor()
  await dialog.getByRole('button', { name: 'Flat stage' }).click()
  await until('flat again', async () => !(await canvas.count()) && await dialog.locator('main > svg').isVisible())
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising'`)
})
