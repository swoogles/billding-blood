// Paths and close passes: the walk into a formation drawn from where each dancer was, and a warning when two come
// close on the way, which picks them out or can be put away.
const { run, sql, tap, until, tree, shot, check } = require('./harness.cjs')

const stage = { half_width: 7, half_depth: 5, wing: 2 }
const blocking = { stage, teams: { A: [1, 2], B: [3] }, sections: {
  first: { spots: { 1: [-2, 0], 2: [2, .2], 3: [0, -4] }, subs: [{ at: 4, spots: { 1: [2, 0], 2: [-2, .2], 3: [0, -4] } }] },
} }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'Start' }] }

run(async person => {
  const seed = (table, data) => sql(`INSERT INTO dance.${table}(piece,body,updated_by) VALUES ('uprising','${JSON.stringify(data)}','paths-fixture')`)
  seed('stage_blocking', blocking)
  seed('cue_sheets', sheet)
  const dancer = await person('dance', 'paths@example.com')
  await dancer.reload()
  await until('the piece', async () => (await tree(dancer)).includes('Uprising'))
  await tap(dancer, 'Uprising')
  await until('its formations', async () => (await tree(dancer)).includes('View formations'))
  await tap(dancer, 'View formations')
  const dialog = dancer.locator('#formations[open]')
  await dialog.waitFor()
  const warning = dialog.locator('.close-passes')
  check('nothing close where they start', await warning.isHidden())
  await dancer.keyboard.press('ArrowRight')
  check('they walk there rather than jump', await dialog.locator('[data-dancer="1"] .body').evaluate(el => el.getAnimations().length) > 0)
  await until('the crossing is said', async () => /A1 \(#1\) and A2 \(#2\) pass 0\.2 apart/.test(await warning.innerText()))
  check('and marked where it happens', await dialog.locator('.warned circle').count() === 1)

  await dialog.getByText('Paths').click()
  check('a path for each who walks', await dialog.locator('.trails line').count() === 2)
  check('and where each was', await dialog.locator('.trails circle').count() === 3)
  await shot(dancer, 'stage-paths')
  await warning.getByRole('button', { name: 'Select them' }).click()
  await dialog.getByText('2 selected').waitFor()
  check('only the selected walks', await dialog.locator('.trails line').count() === 2 && await dialog.locator('.trails circle').count() === 2)
  await warning.getByRole('button', { name: 'Hide this warning' }).click()
  await until('put away', () => warning.isHidden())
  // A swipe to the right across the stage goes back one.
  const floor = await dialog.locator('main svg').boundingBox()
  await dancer.mouse.move(floor.x + floor.width * .3, floor.y + floor.height / 2)
  await dancer.mouse.down()
  await dancer.mouse.move(floor.x + floor.width * .7, floor.y + floor.height / 2, { steps: 5 })
  await dancer.mouse.up()
  await until('back on the first', async () => /1 of 2/.test(await dialog.locator('nav small').innerText()))
  check('no path into the first', await dialog.locator('.trails line').count() === 0)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await tap(dancer, 'View formations')
  await dialog.waitFor()
  check('paths stay on', await dialog.getByLabel('Paths').isChecked())

  // On paper: every formation, with who's who.
  check('the song time of each', /1 of 2 · 0:00/.test(await dialog.locator('nav small').innerText()), await dialog.locator('nav small').innerText())
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByRole('button', { name: 'Print', exact: true }).click()
  const printed = await dancer.waitForFunction(() => {
    const doc = document.querySelector('#formations iframe')?.contentDocument
    return doc?.querySelectorAll('section').length ? [doc.querySelectorAll('section svg').length, doc.querySelector('h2').textContent, doc.querySelector('ul').textContent] : null
  })
  const [maps, first, roster] = await printed.jsonValue()
  check('a map for each formation', maps === 2 && /^Start/.test(first), first)
  check("and who's who", /A1/.test(roster) && /B1/.test(roster), roster)

  // Which one they are stands out, on every visit.
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByLabel('Which one are you?').selectOption('2')
  await dialog.getByRole('button', { name: 'Done' }).click()
  check('their dot stands out', await dialog.locator('[data-dancer="2"]').getAttribute('class') === 'me')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await tap(dancer, 'View formations')
  await dialog.waitFor()
  check('and still does', await dialog.locator('[data-dancer="2"]').getAttribute('class') === 'me')
})
