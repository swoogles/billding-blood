// More of the 3D stage: My view, which asks who you are first and then stands where you stand, so you're the nearest;
// ribbons, each dancer's path through the song rising over the floor, drawn and taken away; and a clip of it recorded
// from the director's chair, handed on to be shared. There's no song, so the clip is silent and says so.
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, LONG } = require('../../../e2e/harness.cjs')

const stage = { half_width: 7, half_depth: 5, wing: 2 }
const blocking = { stage, teams: { A: [1, 2], B: [3] }, sections: {
  first: { spots: { 1: [-2, 0], 2: [2, .2], 3: [0, -4] }, subs: [{ at: 4, spots: { 1: [4, 3], 2: [-2, .2], 3: [0, -4] } }] },
} }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'Start' }] }

run(async person => {
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising'; DELETE FROM dance.piece_songs WHERE piece = 'uprising';
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(sheet)}', 'test')`)
  const p = await person('dance', 'admin@example.com', `${HOME}?show=music&piece=uprising`)
  // What WebGL is asked to draw each frame, as "mode count"; and what's handed on to share, in place of the phone's sheet.
  await p.addInitScript(() => {
    window.drawn = new Set()
    const draw = WebGL2RenderingContext.prototype.drawArrays
    WebGL2RenderingContext.prototype.drawArrays = function (mode, first, count) { window.drawn.add(`${mode} ${count}`); return draw.call(this, mode, first, count) }
    navigator.canShare = () => true
    navigator.share = async ({ files, title }) => { window.shared = { name: files[0].name, type: files[0].type, size: files[0].size, title } }
  })
  await p.evaluate(() => localStorage.setItem('dance.3d', '1'))
  await p.reload()
  const dialog = p.locator('#formations[open]')
  await until('the formations to open', has(p, 'View formations'), LONG)
  await p.getByRole('button', { name: 'View formations', exact: true }).click()
  const canvas = dialog.locator('canvas.stage3d')
  await canvas.waitFor()
  const where = id => p.evaluate(id => document.querySelector('#formations').view3d()?.where(id), id)
  await until('everyone stands on it', async () => !!(await where('3')))
  const cameras = dialog.getByRole('group', { name: 'Camera' })

  // My view asks who they are first.
  await cameras.getByRole('button', { name: 'My view' }).click()
  await dialog.getByText('Choose which one you are first').waitFor()
  await dialog.getByLabel('Which one are you?').selectOption('3')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await cameras.getByRole('button', { name: 'My view' }).click()
  await until('their view chosen, and kept', async () => await cameras.getByRole('button', { name: 'My view' }).getAttribute('aria-pressed') === 'true' && await p.evaluate(() => localStorage.getItem('dance.camera')) === 'My view')
  // Number 3 stands upstage, behind the others: from where they stand, they're the nearest, and the others are ahead.
  let last
  const settled = await until('standing where they stand', async () => {
    const all = await Promise.all(['1', '2', '3'].map(where)), still = last && all.every((a, i) => a && last[i] && Math.abs(a.x - last[i].x) < .5 && Math.abs(a.y - last[i].y) < .5)
    last = all
    return still && all
  }, LONG)
  const [one, two, three] = settled
  check('they are the nearest', three.deep < one.deep && three.deep < two.deep, settled)
  check('the others ahead, facing the audience: 1, stage right, on their right', one.x > two.x && Math.abs(one.y - two.y) < 40 && three.y > one.y, settled)
  await shot(p, 'dance-stage-my-view')
  await cameras.getByRole('button', { name: 'Balcony' }).click()

  // Ribbons: one more thing drawn, a lot of it, and gone again when they're turned off.
  const frames = async () => { await p.evaluate(() => new Promise(r => { window.drawn.clear(); requestAnimationFrame(() => requestAnimationFrame(r)) })); return p.evaluate(() => [...window.drawn]) }
  const without = await frames()
  await cameras.getByLabel('Ribbons').check()
  const ribbon = await until('ribbons drawn', async () => (await frames()).find(d => !without.includes(d) && d.startsWith(`${4} `) && Number(d.split(' ')[1]) > 100))
  await shot(p, 'dance-stage-ribbons')
  await cameras.getByLabel('Ribbons').uncheck()
  await until('and taken away', async () => !(await frames()).includes(ribbon))

  // A clip from the director's chair, from the formation on screen; stopped after a second, and handed on to share.
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByRole('button', { name: 'Record a clip' }).click()
  const bar = dialog.locator('.clip-bar')
  await until('recording', async () => /Recording 0:01/.test(await bar.innerText()), LONG)
  await shot(p, 'dance-stage-recording')
  await bar.getByRole('button', { name: 'Stop' }).click()
  const shared = await until('handed on to share', () => p.evaluate(() => window.shared), LONG)
  check('a video of the piece', /^Uprising formations\.(webm|mp4)$/.test(shared.name) && /^video\//.test(shared.type) && shared.size > 1000 && shared.title === 'Uprising formations', shared)
  await dialog.getByText('Clip made, without the song').waitFor()
  check('the bar gone', await bar.count() === 0)
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising'`)
})
