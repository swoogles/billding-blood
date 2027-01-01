// A video lined up with its song, for watching closely: the counts drawn another way, in another corner, and kept on the
// device; hopping between the song's parts; repeating the eight playing, then adding the next; full screen with all of it
// over the picture; following a dancer on the stage beside it; and opening the whole editor at the formation danced then.
// The video is a made-up test picture.
const fs = require('fs'), path = require('path')
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, held, LONG } = require('../../../e2e/harness.cjs')
const { blocking } = require('../../../e2e/stage-reference.cjs')

const n = String(Date.now()).slice(-6), id = `${n}-counts`, key = `local/dance/videos/${id}/video.webm`
// 120 a minute with a 1 at 0.5 s, so the eights start at 0.5, 4.5, 8.5 and 12.5. The video is the song from 0:01.
const SHEET = { bpm: 120, firstBeat: 0.5, leadIn: 8, cues: [{ id: 'first', at: 2, name: 'Start' }, { id: 'middle', at: 6, name: 'Middle' }, { id: 'last', at: 10, name: 'End' }] }
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)
const inFilm = (p, name) => p.locator('#film').getByRole('button', { name, exact: true })
// Paused at the video's own time `t`, once the picture is there.
async function at(p, t) {
  await film(p, `v.pause() ?? (v.currentTime = ${t})`)
  await p.waitForFunction(t => { const v = document.querySelector('#film video'); return Math.abs(v.currentTime - t) < .01 && !v.seeking }, t)
}
const now = p => film(p, 'v.currentTime')

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  sql(`DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(SHEET)}', 'test');
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test') ON CONFLICT (piece) DO UPDATE SET body = excluded.body;
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by, song_offset)
      VALUES ('${id}', 'uprising', 'Counts ${n}', 'x', '${key}', 9, 'ready', 'test', 1)`)
  held.set(key, { type: 'video/webm', bytes: fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm')) })
  const p = await person('dance', 'admin@example.com', `${HOME}?show=videos`)
  // Where WebGL is turned off, the stage beside the video stays flat.
  await p.addInitScript(() => {
    if (!localStorage.getItem('test.flat')) return
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest) }
  })
  await p.evaluate(() => { localStorage.setItem('test.flat', '1'); localStorage.setItem('film.counts', '{"style":"phrase","place":"section","corner":"tr"}') })
  await p.reload()
  await until('the video', has(p, `Counts ${n}`), LONG)
  const open = async () => {
    await p.getByRole('button', { name: `Counts ${n}` }).click()
    await until('it plays', () => film(p, 'v.currentTime > .2 && v.readyState >= 2'), LONG)
  }
  await open()
  const box = p.locator('#film .counts'), screen = p.locator('#film .screen')

  // Another way of drawing them, with the part of the song and its eight.
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Sweep ring')
  await at(p, 5.5)
  await until('the sweep ring, in Middle', async () => !(await box.getAttribute('class')).includes('tall') && /Middle[\s\S]*1st 8/.test(await box.textContent()))
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Strip')
  await until('the strip, across the picture', async () => (await box.getAttribute('class')).includes('wide'))
  check('offering only top or bottom', JSON.stringify(await p.locator('#film').getByLabel('Which corner').locator('option').allTextContents()) === '["Across the top","Across the bottom"]')
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Sweep ring')
  // From the top right to the left. A phone's picture has no room under it; full screen does.
  const right = await box.boundingBox(), s = await screen.boundingBox()
  check('in the top right corner', right.y - s.y < 20 && s.x + s.width - right.x - right.width < 20, [right, s])
  await p.locator('#film').getByLabel('Which corner').selectOption('Bottom left')
  await until('on the left', async () => (await box.boundingBox()).x - s.x < 20)
  check('kept on the device', JSON.parse(await p.evaluate(() => localStorage.getItem('film.counts'))).style === 'sweep')
  await shot(p, 'dance-film-counts')
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('No counts')
  await until('none at all', async () => await box.isHidden() && await p.locator('#film').getByLabel('Which corner').isHidden())
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Sweep ring')

  // The song's clock keeps its width as it runs, whole seconds or not, so the buttons beside it don't shuffle. The video
  // begins at song 0:01.
  const clockAt = async (t, says) => { await film(p, `v.pause() ?? (v.currentTime = ${t})`); await until(`the clock at ${says}`, async () => await p.locator('#film .within strong').textContent() === `Song ${says}`); return (await p.locator('#film .within strong').boundingBox()).width }
  const [whole, tenth] = [await clockAt(2, '0:03.0'), await clockAt(2.4, '0:03.4')]
  check('as wide at a whole second as between', Math.abs(whole - tenth) < .5, { whole, tenth })

  // Hopping between the song's parts, which the video reaches.
  await at(p, 1.5)
  await until('in Start, with nothing before it in the video', async () => /Start/.test(await p.locator('#film .within .mark').first().textContent()) && await inFilm(p, 'The part of the song before').isDisabled())
  await inFilm(p, 'The next part of the song').click()
  await until('on to Middle', async () => Math.abs(await now(p) - 5) < .05)
  await inFilm(p, 'The next part of the song').click()
  await until('on to End', async () => Math.abs(await now(p) - 9) < .05)
  await at(p, 12)
  await inFilm(p, 'The part of the song before').click()
  await until('back to the start of End, well into it', async () => Math.abs(await now(p) - 9) < .05)
  await inFilm(p, 'The part of the song before').click()
  await until('and just after it starts, to Middle', async () => Math.abs(await now(p) - 5) < .05)

  // Repeating the eight playing: song 6.5 is in the eight from 4.5 to 8.5, the video's 3.5 to 7.5.
  await at(p, 5.5)
  await inFilm(p, 'Repeat this 8').click()
  // The part's times in the song's time (the video begins at song 0:01), above the bar, and what can be done with it.
  const part = async () => `${await p.locator('#film .span').innerText()} ${await p.locator('#film .part').innerText()}`
  await until('that eight, going round', async () => /0:04\.5 – 0:08\.5 · 4 s/.test(await part()) && await inFilm(p, 'Stop looping').count() === 1)
  await until('playing in it', () => film(p, '!v.paused && v.currentTime >= 3.4 && v.currentTime < 7.6'))
  await inFilm(p, 'Add the next 8').click()
  await until('and the next', async () => /0:04\.5 – 0:12\.5 · 8 s/.test(await part()))
  await inFilm(p, 'Clear').click()
  await until('the whole video again', async () => await inFilm(p, 'Loop from here').count() === 1)

  // A counter that goes across, as dancers have it, is the whole width in every view: over the top of the picture, or
  // just above it where there's room.
  const pick = (name, value) => p.locator('#film').getByRole('combobox', { name, exact: true }).selectOption(value)
  await pick('Counts', 'Bouncing ball')
  await pick('Which corner', 'Across the top')
  const pictureTop = () => p.evaluate(() => {
    const v = document.querySelector('#film video'), r = v.getBoundingClientRect(), k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight)
    return { top: r.top + (r.height - v.videoHeight * k) / 2 }
  })
  const across = async where => {
    const b = await box.boundingBox(), s = await screen.boundingBox(), { top } = await pictureTop()
    // Inside the screen, as far from one side as from the other.
    const even = b.x >= s.x && b.x + b.width <= s.x + s.width && Math.abs((b.x - s.x) - (s.x + s.width - b.x - b.width)) < 2
    return await box.isVisible() && even && b.height >= 20 && b.width >= s.width - 20 && (where === 'over' ? Math.abs(b.y - top) < 2 : b.y + b.height <= top + 1 && b.y + b.height >= top - 6)
  }
  await until('the whole width, over the top of the picture', () => across('over'))
  await inFilm(p, 'Full screen').click()
  await until('upright in full screen, just above it', () => across('above'))
  await p.setViewportSize({ width: 860, height: 400 })
  await until('sideways, over its top', () => across('over'))
  await p.setViewportSize({ width: 400, height: 860 })
  await inFilm(p, 'Leave full screen').click()
  await until('out of full screen', async () => !/\bfull\b/.test(await screen.getAttribute('class')))
  await pick('Counts', 'Sweep ring')
  await pick('Which corner', 'Bottom left')

  // Full screen keeps the counts and the parts over the picture, and repeating in the band under it.
  await at(p, 5.5)
  await inFilm(p, 'Full screen').click()
  await until('full screen', async () => /\bfull\b/.test(await screen.getAttribute('class')) && await inFilm(p, 'Leave full screen').count() === 1)
  const over = p.locator('#film .in-full')
  // In the browser's own full screen, its notice about leaving takes the bottom for a few seconds: the controls stand above it.
  if (await p.evaluate(() => !!document.fullscreenElement)) {
    const gap = async () => { const c = await p.locator('#film .controls').boundingBox(), s = await screen.boundingBox(); return s.y + s.height - c.y - c.height }
    check('the controls above the notice', await gap() > 80, await gap())
    await until('then back down', async () => await gap() < 2, LONG * 2)
  }
  await until('the part of the song over it', async () => await over.isVisible() && /Middle/.test(await over.innerText()))
  check('nothing about looping over the top', !/Repeat|Loop/.test(await over.innerText()))
  const band = p.locator('#film .band'), dock = p.locator('#film .controls'), chip = p.locator('#film .loop-chip')
  await band.getByRole('button', { name: 'Repeat this 8' }).click()
  await until('repeating, from the band', async () => await band.getByRole('button', { name: 'Stop looping' }).count() === 1 && /0:04\.5 – 0:08\.5/.test(await part()))
  // Upright, the band under it is the loop's, so they're in the picture's bottom left.
  await until('the counts in the bottom left, just above the band', async () => {
    const b = await box.boundingBox(), s = await screen.boundingBox(), under = await p.locator('#film .band').boundingBox()
    return await box.isVisible() && under && b.x >= s.x && b.x + b.width / 2 < s.x + s.width / 2 && b.y + b.height <= under.y && b.y + b.height > under.y - 40
  })
  await shot(p, 'dance-film-full-screen')
  await band.getByRole('button', { name: 'Clear', exact: true }).click()
  await until('stopped', async () => await inFilm(p, 'Loop from here').count() === 1)
  // The loop in full screen. Upright, the band under the picture has the part's buttons, and the speeds.
  await until('the band, with the speeds', async () => await band.isVisible() && await band.getByRole('group', { name: 'Speed' }).isVisible() && await band.getByRole('button', { name: 'Loop from here' }).isVisible())
  // ⟲ starts a part and ends it, and it's on the bar, with an end to drag either way.
  await at(p, 2)
  await dock.getByRole('button', { name: 'Loop: start here' }).click()
  await at(p, 5)
  await dock.getByRole('button', { name: 'Loop: end here' }).click()
  await until('the part, in the band and on the bar', async () => /0:03 – 0:06 · 3 s/.test(await band.innerText()) && await dock.locator('.stretch').isVisible())
  await shot(p, 'dance-film-loop-upright')
  // Sideways there's no band: the part's times are over the bar.
  await p.setViewportSize({ width: 860, height: 400 })
  await until('no band, and the times over the bar', async () => await band.isHidden() && /⟲ 0:03 – 0:06 · 3 s/.test(await chip.innerText()))
  const end = dock.getByRole('button', { name: 'Drag the loop end' }), e = await end.boundingBox()
  await p.mouse.move(e.x + e.width / 2, e.y + e.height / 2)
  await p.mouse.down()
  await p.mouse.move(e.x + e.width / 2 + 80, e.y + e.height / 2, { steps: 4 })
  await p.mouse.up()
  await until('a longer part', async () => /⟲ 0:03 – 0:0[7-9]/.test(await chip.innerText()))
  await dock.getByRole('button', { name: 'Loop: stop' }).click()
  await until('no longer going round', async () => await chip.getByRole('button', { name: 'Again', exact: true }).count() === 1)
  await chip.getByRole('button', { name: 'Clear the loop' }).click()
  await until('cleared', async () => await chip.isHidden() && await dock.getByRole('button', { name: 'Loop: start here' }).count() === 1)
  // The bar is always the whole width, however many buttons there are: sideways, and upright on a phone too short for
  // the band, where Repeat this 8 is beside ⟲.
  const wide = async () => { const a = await dock.locator('.along').boundingBox(), s = await screen.boundingBox(); return a.width >= s.width - 40 }
  await until('the whole width, sideways', wide)
  await p.setViewportSize({ width: 400, height: 700 })
  await until('upright with no band', async () => await band.isHidden() && await dock.getByRole('button', { name: 'Repeat this 8' }).isVisible())
  await until('the whole width, upright', wide)
  await shot(p, 'dance-film-short-phone')
  await p.setViewportSize({ width: 860, height: 400 })
  // Starting one, the chip says how to end it, in full.
  await dock.getByRole('button', { name: 'Loop: start here' }).click()
  await until('how to end it', async () => /^Loop from 0:\d\d(\.\d)?\. Tap ⟲ again where it ends\.$/.test(await chip.locator('span').innerText()))
  const words = await chip.locator('span').evaluate(s => s.scrollWidth <= s.clientWidth + 1)
  check('none of it cut off', words)
  await chip.getByRole('button', { name: 'Cancel the loop' }).click()
  // Repeating the eight is beside ⟲ sideways, and the chip then adds the next.
  await at(p, 5.5)
  await dock.getByRole('button', { name: 'Repeat this 8' }).click()
  await until('the eight, over the bar', async () => /⟲ 0:04\.5 – 0:08\.5/.test(await chip.innerText()) && await dock.getByRole('button', { name: 'Repeat this 8' }).isHidden())
  await chip.getByRole('button', { name: 'Add the next 8' }).click()
  await until('and the next', async () => /⟲ 0:04\.5 – 0:12\.5/.test(await chip.innerText()))
  await shot(p, 'dance-film-loop-sideways')
  await chip.getByRole('button', { name: 'Clear the loop' }).click()
  await p.setViewportSize({ width: 400, height: 860 })
  await inFilm(p, 'Leave full screen').click()
  await until('out of full screen', async () => !/\bfull\b/.test(await screen.getAttribute('class')) && await over.isHidden())
  // The controls are ours, not the browser's, so there's no full screen of the bare video to land in by mistake.
  check("none of the browser's own", !(await film(p, 'v.controls')))
  await at(p, 3)
  const controls = p.locator('#film .controls')
  await until('where it is, and how long', async () => /^0:03 \/ 0:20$/.test(await controls.locator('output').textContent()))
  await controls.getByRole('button', { name: 'Play', exact: true }).click()
  await until('playing, with a way to pause', async () => !(await film(p, 'v.paused')) && await controls.getByRole('button', { name: 'Pause', exact: true }).count() === 1)
  await controls.getByRole('button', { name: 'Pause', exact: true }).click()
  await until('paused', () => film(p, 'v.paused'))
  await controls.getByRole('slider', { name: 'Where in the video' }).fill('8')
  await until('moved along', async () => Math.abs(await now(p) - 8) < .2)
  check('full screen is among them', await controls.getByRole('button', { name: 'Full screen', exact: true }).count() === 1)
  // Two quick taps on the picture's right hop ahead 5 s, and each tap after them 5 more; on its left, back. Paused stays paused.
  const picture = p.locator('#film video'), pic = await picture.boundingBox()
  // A moment apart, as people tap, so each set of taps is its own.
  const taps = async (x, clickCount) => { await p.waitForTimeout(400); await picture.click({ position: { x: pic.width * x, y: pic.height / 2 }, clickCount }) }
  await at(p, 4)
  await taps(.9, 2)
  await until('5 s ahead', async () => Math.abs(await now(p) - 9) < .2 && /5 s »/.test(await p.locator('#film .hopped').textContent()))
  await taps(.9, 3)
  await until('10 s more', async () => Math.abs(await now(p) - 19) < .3)
  // Beside the counts, which are on the left here.
  await taps(.29, 2)
  await until('5 s back', async () => Math.abs(await now(p) - 14) < .3)
  check('and still paused', await film(p, 'v.paused'))
  // One tap plays it, once no second has come.
  await taps(.5, 1)
  await until('one tap plays', async () => !(await film(p, 'v.paused')))
  await controls.getByRole('button', { name: 'Pause', exact: true }).click()

  // Following Sky on the stage beside it: picked, named, and remembered for the piece.
  const sky = p.locator('#film .film-stage [data-dancer="7"]')
  await sky.waitFor()
  await sky.click()
  await until('Sky followed, by name', async () => /\bpicked\b/.test(await sky.getAttribute('class')) && /Sky/.test(await p.locator('#film .film-stage').textContent()))
  check('the others faded', await p.locator('#film .film-stage [data-dancer="2"]').evaluate(d => d.style.opacity) === '0.55')
  await inFilm(p, 'Close').click()
  await p.locator('#film').waitFor({ state: 'detached' })
  await p.evaluate(() => localStorage.removeItem('test.flat'))
  await p.reload()
  await until('the list again', has(p, `Counts ${n}`), LONG)
  await open()
  await until('in 3D, still following Sky', async () => await p.locator('#film .film-stage.in-3d .stage3d-tags span.picked').textContent() === '7', LONG)
  check('the counts as they were left', await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).inputValue() === 'sweep')

  // The whole editor, at the formation danced now: song 5, in Start (from 0:02) after its B, four counts in.
  await at(p, 4)
  await inFilm(p, 'Open formations').click()
  const editor = p.locator('#formations[open]')
  await editor.locator('.history').waitFor()
  const current = group => editor.getByRole('group', { name: group }).locator('[aria-current=true]').innerText()
  await until('on the formation danced then', async () => /^Start/.test(await current('Song sections')) && /^B/.test(await current('Section formations')))
  check('with the video waiting', await film(p, 'v.paused'))
  await shot(p, 'dance-film-editor')
  await editor.getByRole('button', { name: 'Close', exact: true }).click()
  await until('back to the video', async () => await p.locator('#formations[open]').count() === 0 && await p.locator('#film[open]').count() === 1)
  sql(`DELETE FROM dance.cue_sheets WHERE piece = 'uprising'; DELETE FROM dance.stage_blocking WHERE updated_by = 'test'; DELETE FROM dance.videos WHERE id = '${id}'`)
})
