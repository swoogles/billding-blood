// The stage in 3D: switched on from its corner, seen from any seat or from where you stand, with each dancer's path
// through the song as a ribbon, and a tap on a dancer picks them as on the flat stage.
const { run, sql, tap, until, tree, shot, check } = require('./harness.cjs')

const stage = { half_width: 7, half_depth: 5, wing: 2 }
const blocking = { stage, teams: { A: [1, 2], B: [3] }, sections: {
  first: { spots: { 1: [-2, 0], 2: [2, .2], 3: [0, -4] }, subs: [{ at: 4, spots: { 1: [2, 0], 2: [-2, .2], 3: [0, -4] } }] },
} }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'Start' }] }

run(async person => {
  const seed = (table, data) => sql(`INSERT INTO dance.${table}(piece,body,updated_by) VALUES ('uprising','${JSON.stringify(data)}','3d-fixture')`)
  seed('stage_blocking', blocking)
  seed('cue_sheets', sheet)
  const dancer = await person('dance', 'three@example.com')
  await dancer.reload()
  await until('the piece', async () => (await tree(dancer)).includes('Uprising'))
  await tap(dancer, 'Uprising')
  await until('its formations', async () => (await tree(dancer)).includes('View formations'))
  await tap(dancer, 'View formations')
  const dialog = dancer.locator('#formations[open]')
  await dialog.waitFor()

  await dialog.getByRole('button', { name: 'Stage in 3D' }).click()
  const canvas = dialog.locator('canvas.stage3d')
  await canvas.waitFor()
  check('drawn with WebGL', await canvas.evaluate(c => !!c.getContext('webgl2')))
  const where = id => dancer.evaluate(id => document.querySelector('#formations').view3d()?.where(id), id)
  await until('everyone stands on it', async () => !!(await where('1')))
  check('their numbers over them', await dialog.locator('.stage3d-tags span:not([hidden])').count() === 3)

  // A tap on a dancer picks them. (From above, since the device remembers the last seat.)
  await dialog.getByRole('group', { name: 'Camera' }).getByRole('button', { name: 'Top', exact: true }).click()
  await dancer.waitForTimeout(800)
  const one = await where('1'), box = await canvas.boundingBox()
  await dancer.mouse.click(box.x + one.x, box.y + one.y)
  await dialog.getByText('1 selected').waitFor()
  await until('and marks them', async () => await dialog.locator('.stage3d-tags span.picked').count() === 1)

  // Every seat moves the camera; dragging looks around freely.
  const seat = async name => { await dialog.getByRole('group', { name: 'Camera' }).getByRole('button', { name, exact: true }).click(); await dancer.waitForTimeout(700); return where('3') }
  const top = await seat('Top'), front = await seat('Front row')
  check('the front row sees them from another place than above', Math.abs(front.y - top.y) > 20 && front.deep < top.deep, JSON.stringify([top, front]))
  await shot(dancer, 'stage-3d-front')
  await dancer.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await dancer.mouse.down()
  await dancer.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 4 })
  await dancer.mouse.up()
  check('dragging leaves the seats', await dialog.locator('.cameras [aria-pressed=true]').count() === 0)

  // My view needs to know which one you are.
  await dialog.getByRole('group', { name: 'Camera' }).getByRole('button', { name: 'My view', exact: true }).click()
  await dialog.getByLabel('Which one are you?').selectOption('2')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await dialog.getByRole('group', { name: 'Camera' }).getByRole('button', { name: 'My view', exact: true }).click()
  await dancer.waitForTimeout(900)
  const mine = await where('2')
  check('just behind their own shoulders, themselves in the middle and near', mine && Math.abs(mine.x - box.width / 2) < 30 && mine.deep < 6, JSON.stringify(mine))
  await shot(dancer, 'stage-3d-mine')

  // Ribbons rise through the song, and Director plays it like a film.
  await dialog.getByLabel('Ribbons').check()
  await seat('Wings')
  await shot(dancer, 'stage-3d-ribbons')
  await seat('Director')
  await dialog.getByRole('button', { name: 'Play from here' }).click()
  await dialog.getByRole('button', { name: 'Stop playing' }).waitFor()
  await dancer.waitForTimeout(2600)
  await shot(dancer, 'stage-3d-director')
  await dialog.getByRole('button', { name: 'Stop playing' }).click()

  // A clip to send: recorded from the director's chair, saved as a video file.
  await dancer.evaluate(() => { navigator.canShare = () => false })
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByRole('button', { name: 'Record a clip' }).click()
  await dialog.locator('.clip-bar').waitFor()
  await until('recording', async () => (await dialog.locator('.clip-bar output').innerText()) !== '0:00', 4000)
  // Some test browsers can't encode video at all: they say so rather than hand over an empty file.
  const downloaded = dancer.waitForEvent('download', { timeout: 8000 }).catch(() => null)
  await dialog.locator('.clip-bar').getByRole('button', { name: 'Stop' }).click()
  const file = await Promise.race([downloaded, until('or says it could not', async () => /couldn't record/.test(await dialog.locator('header small').innerText()), 8000).then(() => null)])
  if (file) {
    const size = require('fs').statSync(await file.path()).size
    check('a video of it', /formations\.(webm|mp4)$/.test(file.suggestedFilename()) && size > 5000, `${file.suggestedFilename()} ${size}`)
  } else check('said it could not', !!process.env.BROWSER)
  await until('the bar goes', async () => !(await dialog.locator('.clip-bar').count()))

  // It stays 3D for next time, until switched back.
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await tap(dancer, 'View formations')
  await canvas.waitFor()
  await dialog.getByRole('button', { name: 'Flat stage' }).click()
  await until('flat again', async () => !(await canvas.count()) && await dialog.locator('main > svg').isVisible())
})
