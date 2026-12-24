// Playing the formations: the dots walk on the song's clock, silently when there's no song on the page, the strips
// follow, and stopping leaves the formation danced then on screen.
const { run, sql, tap, until, tree, shot, check } = require('./harness.cjs')
const { sheet, blocking } = require('./stage-reference.cjs')

run(async person => {
  const seed = (table, data) => sql(`INSERT INTO dance.${table}(piece,body,updated_by) VALUES ('uprising','${JSON.stringify(data)}','play-fixture')`)
  seed('stage_blocking', blocking)
  seed('cue_sheets', sheet)
  const dancer = await person('dance', 'player@example.com')
  await dancer.reload()
  await until('the piece', async () => (await tree(dancer)).includes('Uprising'))
  await tap(dancer, 'Uprising')
  await until('its formations', async () => (await tree(dancer)).includes('View formations'))
  await tap(dancer, 'View formations')
  const dialog = dancer.locator('#formations[open]')
  await dialog.waitFor()
  const sky = dialog.locator('[data-dancer="7"]')
  const small = () => dialog.locator('nav small').innerText()
  const play = dialog.getByRole('button', { name: 'Play from here' })

  // From the first formation, the walk to its B is between 2 and 3 s into the song.
  await play.click()
  await dialog.getByRole('button', { name: 'Stop playing' }).waitFor()
  await until('they walk to B', async () => /walking to Start B/.test(await small()), 6000)
  const moving = await sky.getAttribute('transform')
  check('somewhere in between', moving !== 'translate(0 1.5)' && moving !== 'translate(2 0)', moving)
  await until('the strip follows', async () =>
    /BCount 4/.test(await dialog.getByRole('group', { name: 'Section formations' }).locator('[aria-current]').textContent()), 6000)
  await shot(dancer, 'stage-playing')
  await dialog.getByRole('button', { name: 'Stop playing' }).click()
  await until('stopped on B, to edit', async () => /2 of 3/.test(await small()) && await sky.getAttribute('transform') === 'translate(2 0)')

  // Closing while it plays stops it.
  await play.click()
  await dialog.getByRole('button', { name: 'Stop playing' }).waitFor()
  await dancer.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
})
