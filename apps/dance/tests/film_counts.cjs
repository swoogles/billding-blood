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
  // The picture as high as it goes, and the title under the controls.
  check('the picture at the top, the title under the controls', await p.evaluate(() => {
    const v = document.querySelector('#film video').getBoundingClientRect(), c = document.querySelector('#film .controls').getBoundingClientRect(), h = document.querySelector('#film > header').getBoundingClientRect()
    return v.top < 20 && h.top >= c.bottom - 1
  }))
  // How they're drawn is chosen under ⋯.
  const sheet = p.locator('#film .more-sheet')
  const sheetOpen = async () => { if (await sheet.isHidden()) await inFilm(p, 'More').click() }
  const sheetShut = async () => { if (await sheet.isVisible()) await inFilm(p, 'More').click() }

  // Another way of drawing them, with the part of the song and its eight.
  await sheetOpen()
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Sweep ring')
  await at(p, 5.5)
  await until('the sweep ring, in Middle', async () => !(await box.getAttribute('class')).includes('tall') && /Middle[\s\S]*1st 8/.test(await box.textContent()))
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Strip')
  await until('the strip, across the picture', async () => (await box.getAttribute('class')).includes('wide'))
  check('offering only top or bottom', JSON.stringify(await p.locator('#film').getByLabel('Which corner').locator('option').allTextContents()) === '["Across the top","Across the bottom"]')
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Sweep ring')
  // From the top right to the left.
  const right = await box.boundingBox(), s = await screen.boundingBox()
  check('in the top right corner', right.y < s.y + s.height / 2 && s.x + s.width - right.x - right.width < 20, [right, s])
  await p.locator('#film').getByLabel('Which corner').selectOption('Bottom left')
  await until('on the left', async () => (await box.boundingBox()).x - s.x < 20)
  check('kept on the device', JSON.parse(await p.evaluate(() => localStorage.getItem('film.counts'))).style === 'sweep')
  await shot(p, 'dance-film-counts')
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('No counts')
  await until('none at all', async () => await box.isHidden() && await p.locator('#film').getByLabel('Which corner').isHidden())
  await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).selectOption('Sweep ring')
  await sheetShut()

  // Nothing about the song under the video: where it is is over the picture, and the parts are ticks on the bar.
  check('no song block under it', !(await p.locator('#film .within').count()) && !/This video is/.test(await p.innerText('#film')))
  await until('a tick where Start, Middle and End begin', async () => await p.locator('#film .along .tick').count() === 3)

  // Hopping between the song's parts, which the video reaches.
  await at(p, 1.5)
  await until('in Start, with nothing before it in the video', async () => /Start/.test(await p.locator('#film .hops .mark').first().textContent()) && await inFilm(p, 'The part of the song before').isDisabled())
  await inFilm(p, 'The next part of the song').click()
  await until('on to Middle', async () => Math.abs(await now(p) - 5) < .05)
  await inFilm(p, 'The next part of the song').click()
  await until('on to End', async () => Math.abs(await now(p) - 9) < .05)
  await at(p, 12)
  await inFilm(p, 'The part of the song before').click()
  await until('back to the start of End, well into it', async () => Math.abs(await now(p) - 9) < .05)
  await inFilm(p, 'The part of the song before').click()
  await until('and just after it starts, to Middle', async () => Math.abs(await now(p) - 5) < .05)

  // ⟲ on the player repeats the eight playing: song 6.5 is in the eight from 4.5 to 8.5, the video's 3.5 to 7.5. The chip
  // over the picture calls it by its eights, and adds the next.
  const chip = p.locator('#film .loop-chip'), dock = p.locator('#film .controls')
  const loopIs = (from, to) => p.url().includes(`from=${from}&to=${to}`)
  check('no loop buttons under the video', !(await inFilm(p, 'Repeat this 8').count()) && !(await inFilm(p, 'Loop from here').count()))
  await at(p, 5.5)
  await inFilm(p, 'Loop: repeat this 8').click()
  await until('that eight, going round', async () => /⟲ 2nd 8/.test(await chip.innerText()) && loopIs(3.5, 7.5) && await dock.locator('.stretch').isVisible())
  await until('playing in it', () => film(p, '!v.paused && v.currentTime >= 3.4 && v.currentTime < 7.6'))
  check('the loop and the part of the song on one row, just above the title', await p.evaluate(() => {
    const row = document.querySelector('#film .info')
    return !!row.querySelector('.loop-chip') && !!row.querySelector('.hops') && row.nextElementSibling === document.querySelector('#film > header')
  }))
  check('and nothing to add on the chip: the dashed 8s on the bar do that', !(await chip.getByRole('button').count()))
  await dock.getByRole('button', { name: 'Add the 8 after' }).click()
  await until('and the next', async () => /⟲ 2nd–3rd 8/.test(await chip.innerText()) && loopIs(3.5, 11.5))
  // An end let go of goes to the nearest eight.
  const end = dock.getByRole('button', { name: 'Drag the loop end' }), e = await end.boundingBox()
  await p.mouse.move(e.x + e.width / 2, e.y + e.height / 2)
  await p.mouse.down()
  await p.mouse.move(e.x + e.width / 2 - 20, e.y + e.height / 2, { steps: 3 })
  await p.mouse.up()
  await until('back to a whole eight', async () => /⟲ 2nd(–3rd)? 8/.test(await chip.innerText()) && (loopIs(3.5, 7.5) || loopIs(3.5, 11.5)))
  // The eight before waits dashed on the bar too.
  await dock.getByRole('button', { name: 'Add the 8 before' }).click()
  await until('and the one before', () => p.url().includes('from=0&'))
  await shot(p, 'dance-film-loop')
  await dock.getByRole('button', { name: 'Loop: stop' }).click()
  await until('the whole video again', async () => await chip.isHidden() && await inFilm(p, 'Loop: repeat this 8').count() === 1 && !p.url().includes('from='))
  // A loop drawn on the picture with a finger loops the eight playing, and another lets it go.
  const circle = async () => {
    const b = await p.locator('#film video').boundingBox(), cx = b.x + b.width / 2, cy = b.y + Math.min(b.height, b.width * .75) / 2, r = Math.min(b.width, b.height) / 5
    await p.mouse.move(cx + r, cy)
    await p.mouse.down()
    for (let a = 0; a <= Math.PI * 2; a += .25) await p.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a))
    await p.mouse.up()
  }
  await at(p, 5.5)
  await circle()
  await until('a loop drawn', async () => /⟲ 2nd 8/.test(await chip.innerText()) && loopIs(3.5, 7.5))
  await circle()
  await until('and drawn away', async () => await chip.isHidden() && !p.url().includes('from='))

  // A counter that goes across, as dancers have it, is the whole width in every view: over the top of the picture, or
  // just above it where there's room.
  const pick = async (name, value) => { await sheetOpen(); await p.locator('#film').getByRole('combobox', { name, exact: true }).selectOption(value) }
  await pick('Counts', 'Bouncing ball')
  await pick('Which corner', 'Across the top')
  const pictureTop = () => p.evaluate(() => {
    // At the top of the video's box outside full screen, in the middle of it in full screen.
    const v = document.querySelector('#film video'), r = v.getBoundingClientRect(), k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight)
    return { top: r.top + (r.height - v.videoHeight * k) * parseFloat(getComputedStyle(v).objectPosition.split(' ')[1]) / 100 }
  })
  const across = async where => {
    const b = await box.boundingBox(), s = await screen.boundingBox(), { top } = await pictureTop()
    // Inside the screen, as far from one side as from the other.
    const even = b.x >= s.x && b.x + b.width <= s.x + s.width && Math.abs((b.x - s.x) - (s.x + s.width - b.x - b.width)) < 2
    return await box.isVisible() && even && b.height >= 20 && b.width >= s.width - 20 && (where === 'over' ? Math.abs(b.y - top) < 2 : b.y + b.height <= top + 1 && b.y + b.height >= top - 6)
  }
  await sheetShut()
  // The player is the whole screen, so upright there's room just above the picture.
  await until('the whole width, just above the picture', () => across('above'))
  await inFilm(p, 'Full screen').click()
  await until('upright in full screen, just above it', () => across('above'))
  await p.setViewportSize({ width: 860, height: 400 })
  await until('sideways, over its top', () => across('over'))
  await p.setViewportSize({ width: 400, height: 860 })
  await inFilm(p, 'Leave full screen').click()
  await until('out of full screen', async () => await inFilm(p, 'Full screen').count() === 1)
  await pick('Counts', 'Sweep ring')
  await pick('Which corner', 'Bottom left')
  await sheetShut()

  // Full screen keeps the counts, the parts and the loop over the picture.
  await at(p, 5.5)
  await inFilm(p, 'Full screen').click()
  await until('full screen', async () => await inFilm(p, 'Leave full screen').count() === 1)
  const over = p.locator('#film .over')
  // In the browser's own full screen, its notice about leaving takes the bottom for a few seconds: the controls stand above it.
  if (await p.evaluate(() => !!document.fullscreenElement)) {
    const gap = async () => { const c = await p.locator('#film .controls').boundingBox(), s = await screen.boundingBox(); return s.y + s.height - c.y - c.height }
    await until('the controls above the notice', async () => await gap() > 80)
    await until('then back down', async () => await gap() < 2, LONG * 2)
  }
  await until('the part of the song over it', async () => await over.isVisible() && /Middle/.test(await over.innerText()))
  check('nothing about looping over the top', !/Repeat|Loop/.test(await over.innerText()))
  await dock.getByRole('button', { name: 'Loop: repeat this 8' }).click()
  await until('repeating, over the picture', async () => /⟲ 2nd 8/.test(await chip.innerText()) && await chip.isVisible() && await p.locator('#film .screen .loop-chip').count() === 1 && await dock.locator('.stretch').isVisible())
  // Upright, the counts are in the bottom left, under the picture where there's room.
  await until('the counts in the bottom left', async () => {
    const b = await box.boundingBox(), s = await screen.boundingBox()
    return await box.isVisible() && b.x >= s.x && b.x + b.width / 2 < s.x + s.width / 2 && b.y > s.y + s.height / 2
  })
  await shot(p, 'dance-film-full-screen')
  await p.setViewportSize({ width: 860, height: 400 })
  await until('sideways, the loop over the bar', async () => /⟲ 2nd 8/.test(await chip.innerText()))
  await dock.getByRole('button', { name: 'Add the 8 after' }).click()
  await until('and the next', async () => /⟲ 2nd–3rd 8/.test(await chip.innerText()))
  await shot(p, 'dance-film-loop-sideways')
  await dock.getByRole('button', { name: 'Loop: stop' }).click()
  await until('cleared', async () => await chip.isHidden() && await dock.getByRole('button', { name: 'Loop: repeat this 8' }).count() === 1)
  // The bar is always the whole width, in full screen or not: sideways, and upright on a short phone.
  const wide = async () => { const a = await dock.locator('.along').boundingBox(), s = await screen.boundingBox(); return a.width >= s.width - 40 }
  await until('the whole width, sideways', wide)
  await inFilm(p, 'Leave full screen').click()
  await until('the whole width, out of full screen', wide)
  await inFilm(p, 'Full screen').click()
  await p.setViewportSize({ width: 400, height: 700 })
  await until('upright on a short phone', async () => await dock.getByRole('button', { name: 'Loop: repeat this 8' }).isVisible())
  await until('the whole width, upright', wide)
  await shot(p, 'dance-film-short-phone')
  await p.setViewportSize({ width: 400, height: 860 })
  await inFilm(p, 'Leave full screen').click()
  await until('out of full screen', async () => await inFilm(p, 'Full screen').count() === 1)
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
  check('the counts as they were left', await p.locator('#film select[aria-label=Counts]').inputValue() === 'sweep')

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
