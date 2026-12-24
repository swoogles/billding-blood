// The live floor: the phone's camera on the rehearsal floor, its four corners tapped, and everyone's spot drawn where
// they stand, stepping and playing with the formations. Chromium's made-up camera stands in for a phone's.
const { run, sql, tap, until, tree, shot, check } = require('./harness.cjs')

const stage = { half_width: 7, half_depth: 5, wing: 2 }
const blocking = { stage, teams: { A: [1, 2], B: [3] }, sections: {
  first: { spots: { 1: [-2, 0], 2: [2, .2], 3: [0, -4] }, subs: [{ at: 4, spots: { 1: [2, 0], 2: [-2, .2], 3: [0, -4] } }] },
} }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'Start' }] }

run(async person => {
  if (process.env.BROWSER) return // only Chromium has a made-up camera
  const seed = (table, data) => sql(`INSERT INTO dance.${table}(piece,body,updated_by) VALUES ('uprising','${JSON.stringify(data)}','live-fixture')`)
  seed('stage_blocking', blocking)
  seed('cue_sheets', sheet)
  const dancer = await person('dance', 'live@example.com')
  await dancer.reload()
  await until('the piece', async () => (await tree(dancer)).includes('Uprising'))
  await tap(dancer, 'Uprising')
  await until('its formations', async () => (await tree(dancer)).includes('View formations'))
  await tap(dancer, 'View formations')
  const dialog = dancer.locator('#formations[open]')
  await dialog.waitFor()
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByLabel('Which one are you?').selectOption('2')
  await dialog.getByRole('button', { name: 'Live floor' }).click()
  const live = dancer.locator('.live-floor[open]')
  await live.waitFor()
  await until('the camera', () => live.locator('video').evaluate(v => v.videoWidth > 0))

  // Asked for the corners straight away, the first time.
  const spots = live.locator('.film-spots')
  await until('the picture to tap on', async () => (await spots.boundingBox())?.width > 100)
  const pic = await spots.boundingBox()
  for (const [k, [u, v]] of [[.3, .35], [.7, .35], [.92, .85], [.08, .85]].entries()) {
    await until(`asks for corner ${k + 1}`, async () => (await live.locator('.film-lineup').innerText()).includes(`${k + 1} of 4`))
    await dancer.mouse.click(pic.x + pic.width * u, pic.y + pic.height * v)
  }
  await until('everyone on the floor', async () => await spots.locator('polygon').count() === 4)
  const meAt = () => dancer.evaluate(() => { const t = [...document.querySelectorAll('.live-floor .film-spots text')].find(t => t.textContent === 'A2'); const r = t?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y } })
  const first = await meAt()
  check('who they are, by name, on the floor', first && first.x > pic.x + pic.width * .55, JSON.stringify([first, pic]))
  check('which formation', /Start/.test(await live.locator('header').innerText()))
  await shot(dancer, 'live-floor')

  // The next formation: they cross to the other side.
  await live.getByRole('button', { name: 'Next formation' }).click()
  await until('and walk across', async () => { const now = await meAt(); return now && now.x < pic.x + pic.width * .45 })
  await live.getByRole('button', { name: 'Play from here' }).click()
  await live.getByRole('button', { name: 'Stop playing' }).waitFor()
  await live.getByRole('button', { name: 'Stop playing' }).click()

  // Kept for the next time; closing lets go of the camera.
  await live.getByRole('button', { name: 'Close' }).click()
  await until('closed', async () => !(await dancer.locator('.live-floor').count()))
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByRole('button', { name: 'Live floor' }).click()
  await until('lined up already', async () => await live.locator('.film-spots polygon').count() === 4)
  check('without asking again', await live.locator('.film-lineup').isHidden())
})
