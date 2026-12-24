// Mirror mode and the coach. In the mirror the floor is turned over left to right, and a tap, a nudge or a drag still
// goes the way it looks. The coach says where this person goes a moment before each walk, and counts the walk.
const { run, sql, tap, until, tree, shot, check } = require('./harness.cjs')

const stage = { half_width: 7, half_depth: 5, wing: 2 }
const blocking = { stage, teams: { A: [1, 2], B: [3] }, sections: {
  first: { spots: { 1: [-2, 0], 2: [2, .2], 3: [0, -4] }, subs: [{ at: 4, spots: { 1: [4, 3], 2: [-2, .2], 3: [0, -4] } }] },
} }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'Start' }] }

run(async person => {
  const seed = (table, data) => sql(`INSERT INTO dance.${table}(piece,body,updated_by) VALUES ('uprising','${JSON.stringify(data)}','coach-fixture')`)
  seed('stage_blocking', blocking)
  seed('cue_sheets', sheet)
  const p = await person('dance', 'admin@example.com', '/?show=music&piece=uprising')
  await until('formations', async () => (await tree(p)).includes('View formations'))
  await p.evaluate(() => {
    window.said = []
    // Some test browsers can't speak at all: a stand-in hears what would be said.
    window.SpeechSynthesisUtterance ??= function (text) { this.text = text }
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: u => window.said.push(u.text), cancel() {} } })
  })
  await tap(p, 'View formations')
  const dialog = p.locator('#formations[open]')
  await dialog.locator('.history').waitFor()
  const more = () => dialog.getByRole('button', { name: 'More…' }).click()
  const done = () => dialog.getByRole('button', { name: 'Done' }).click()
  const screenX = id => dialog.locator(`[data-dancer="${id}"] .disc`).evaluate(el => { const r = el.getBoundingClientRect(); return r.x + r.width / 2 })
  const one = dialog.locator('[data-dancer="1"]')

  // In the mirror, A1 (stage right, on the audience's left) shows on the right.
  const before = await screenX('1'), middle = (await dialog.locator('main svg').boundingBox())
  await more()
  await dialog.getByLabel('Mirror, as in the studio').check()
  await done()
  const after = await screenX('1')
  check('turned over', before < middle.x + middle.width / 2 && after > middle.x + middle.width / 2, JSON.stringify([before, after]))
  check('its words still read', await dialog.locator('[data-dancer="1"] text').evaluate(t => getComputedStyle(t).transform !== 'none'))
  // A tap where they show picks them.
  const disc = await dialog.locator('[data-dancer="1"] .disc').boundingBox()
  await p.mouse.click(disc.x + disc.width / 2, disc.y + disc.height / 2)
  await dialog.getByText('1 selected').waitFor()
  check('the one tapped', await one.evaluate(el => el.classList.contains('picked')))
  // A nudge to the right goes right on screen: to the stage's right, less x.
  await dialog.locator('.pad').press('ArrowRight')
  await until('nudged the way it looks', async () => await one.getAttribute('transform') === 'translate(-2.5 0)')
  await shot(p, 'stage-mirror')
  await dialog.getByRole('button', { name: 'Undo' }).click()
  await until('back', async () => await one.getAttribute('transform') === 'translate(-2 0)')

  // The coach, for A1: their walk to downstage left is called before it starts, then counted.
  await more()
  await dialog.getByLabel('Mirror, as in the studio').uncheck()
  await dialog.getByLabel('Which one are you?').selectOption('1')
  await dialog.getByLabel('Coach me while it plays').check()
  await done()
  await dialog.getByRole('button', { name: 'Play from here' }).click()
  await until('their walk called', () => p.evaluate(() => window.said.some(w => /^downstage left, \d+ counts$/.test(w))), 8000)
  await dialog.getByRole('button', { name: 'Stop playing' }).click()
  check('said once', await p.evaluate(() => window.said.filter(w => /counts/.test(w)).length) === 1, await p.evaluate(() => window.said))
})
