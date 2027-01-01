// Rehearsal videos (once e2e/dance_film.cjs, dance.cjs): a leader sends one, whole though the line was cut; a dancer's is said
// plainly when it's gone, slowed to half speed, a part of it shared as a link that opens at that part, and played from the device
// with the server gone, where they left off. The video is a made-up test picture.
const fs = require('fs'), path = require('path')
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, down, shot, ready, held, hold, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`, id = `${n}-film`, key = `local/dance/videos/${id}/video.webm`
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)
const said = p => p.innerText('#film')
const inFilm = (p, name) => p.locator('#film').getByRole('button', { name, exact: true }).click()
const open = p => p.getByRole('button', { name: new RegExp(`Walk on ${n}`) }).click()
const closed = async p => !(await p.locator('#film').count())
const dragEnd = (p, end) => p.locator('#film').getByRole('button', { name: `Drag the loop ${end}`, exact: true })

async function checkNudgeLabels(p, nudge) {
  for (const end of ['start', 'end']) {
    const handle = dragEnd(p, end)
    check(`the loop ${end} describes its ${nudge} s nudge`,
      await handle.getAttribute('aria-description') === `Arrow keys: 0.1 s. Shift + arrow keys: ${nudge} s.`)
  }
}

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  sql(`INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by) VALUES ('${id}', 'uprising', 'Walk on ${n}', 'x', '${key}', 9, 'ready', 'test'),
      ('${id}-2', 'uprising', 'Walk off ${n}', 'x', '${key}', 9, 'ready', 'test')`)
  // A leader sends a video through the page, a piece at a time, and the part that was turned away is sent again.
  const LEE = `lee@${n}.example.com`
  sql(`INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test')`)
  const lee = await person('dance', LEE, `${HOME}?show=videos&piece=uprising`)
  await until('a leader may add one', has(lee, 'Add a video'), LONG)
  await lee.getByRole('button', { name: 'Add a video', exact: true }).click()
  hold.refuse = 1
  await lee.setInputFiles('#form input[type=file]', { name: `turns-from_${n}.MOV`, mimeType: 'video/quicktime', buffer: Buffer.alloc(3_000_000, 7) })
  await lee.click('#form [value=ok]')
  const added = () => sql(`SELECT id || ' ' || state || ' ' || original_key FROM dance.videos WHERE title = 'turns from ${n}' AND added_by = '${LEE}'`).split(' ')
  await until('it gets there, to wait its turn', () => added()[1] === 'processing', LONG)
  check('all of it, where the server looks', held.get(added()[2])?.bytes.length === 3_000_000 && added()[2] === `local/dance/videos/${added()[0]}/original`, added())
  check('though it was cut off once', hold.refuse === 0)
  await until('on screen as being made', has(lee, `turns from ${n}`, 'Still being made'))
  const spinner = () => lee.locator('.making').first().evaluate(el => getComputedStyle(el, '::after').animationName)
  await lee.emulateMedia({ reducedMotion: 'no-preference' })
  check('processing spins', await spinner() === 'making')
  await lee.emulateMedia({ reducedMotion: 'reduce' })
  check('device reduced motion stops it', await spinner() === 'none')
  await lee.emulateMedia({ reducedMotion: 'no-preference' })
  await lee.evaluate(() => { document.documentElement.dataset.motion = 'Minimal' })
  check('Minimal stops it too', await spinner() === 'none')
  await lee.close()
  sql(`DELETE FROM dance.videos WHERE added_by = '${LEE}'; DELETE FROM dance.piece_leaders WHERE email = '${LEE}'`)

  const p = await person('dance', ANA, `${HOME}?show=videos`)
  await until('the video', has(p, `Walk on ${n}`), LONG)
  const recording = p.locator('[data-playback]', { hasText: `Walk on ${n}` })
  check('a placeholder before it is kept', await recording.locator('.placeholder').isVisible())
  await recording.evaluate(async row => {
    const { updateRecord } = await import('/next/files.js')
    const [, key, version] = row.dataset.playback.match(/^film (\S+) (.*)$/)
    const blank = document.createElement('canvas').toDataURL('image/jpeg')
    await updateRecord(['filmstrip', key], () => ({ version, duration: 20, frames: Array(5).fill(blank) }))
  })
  check('no file requested for a strip', await p.evaluate(() => !performance.getEntriesByType('resource').some(r => new URL(r.name).pathname.endsWith('/file'))))
  await ready(p)
  await open(p)
  await until("says so when it isn't there", async () => /isn't there any more/.test(await said(p)), LONG)
  await inFilm(p, 'Close')
  await until('closed', () => closed(p))

  held.set(key, { type: 'video/webm', bytes: fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm')) })
  // A seek can finish before the decoder has a picture to paint. Simulate
  // the first draw doing nothing at each new seek.
  await p.evaluate(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage
    const skipped = new WeakSet()
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
      if (source instanceof HTMLVideoElement && !skipped.has(source)) {
        skipped.add(source)
        source.addEventListener('seeking', () => skipped.delete(source), { once: true })
        return
      }
      return draw.call(this, source, ...args)
    }
  })
  // It grows out of its row in the list.
  await p.evaluate(() => { window.grew = null; const was = Element.prototype.animate; Element.prototype.animate = function (frames, o) { if (this.id === 'film' && frames.clipPath) window.grew = frames.clipPath[0]; return was.call(this, frames, o) } })
  await open(p)
  const row = await recording.boundingBox()
  const grew = await until('grown out of its row', () => p.evaluate(() => window.grew))
  check('from where its row is', grew.startsWith(`inset(${row.y}px`) || Math.abs(parseFloat(grew.slice(6)) - row.y) < 2, [grew, row])
  await until('it opens and plays', () => film(p, 'v.currentTime > .3 && !v.paused'), LONG)
  // The speed on the player's bar goes round: ¾, ½, and back.
  await inFilm(p, 'Speed 1×')
  await inFilm(p, 'Speed ¾×')
  check('slowly', await film(p, 'v.playbackRate') === .5)
  check('nothing for it under the video', !(await p.locator('#film').getByRole('group', { name: 'Speed' }).count()))
  await inFilm(p, 'Speed ½×')
  check('and back', await film(p, 'v.playbackRate') === 1)

  // Played to the end, ▶ starts it again from the start.
  await film(p, 'v.currentTime = v.duration - .3')
  await until('at the end, stopped', () => film(p, 'v.paused && v.currentTime > v.duration - .5'), LONG)
  await inFilm(p, 'Play')
  await until('from the start again', () => film(p, '!v.paused && v.currentTime < 3'), LONG)

  // A part, shared as a link, opens at that part for whoever it's sent to.
  await film(p, 'v.pause() ?? (v.currentTime = 6)')
  await until('there, and settled', () => film(p, 'Math.abs(v.currentTime - 6) < .05 && !v.seeking'))
  // With no counts, ⟲ on the player starts a part and ends it, outside full screen too, and nothing under the video does.
  check('no loop buttons under the video', !(await p.locator('#film').getByRole('button', { name: 'Loop from here' }).count()))
  await inFilm(p, 'Loop: start here')
  await until('waits for the end', async () => /Loop from 0:06/.test(await p.innerText('#film .loop-chip')))
  await film(p, 'v.currentTime = 7.2')
  await inFilm(p, 'Loop: end here')
  await until('the part is set, over the picture and gold on the bar', async () => /⟲ 0:06 – 0:07\.2 · 1\.2 s/.test(await p.innerText('#film .loop-chip')) && await p.locator('#film .controls .stretch').isVisible())
  await p.evaluate(() => { navigator.share = async it => { window.shared = it } })
  await inFilm(p, 'More')
  await inFilm(p, 'Share this part')
  const sent = await until('shared', () => p.evaluate(() => window.shared))
  check('a link to the part', sent.url.endsWith(`video=${id}&from=6&to=7.2`) && sent.text === `Walk on ${n} · 0:06–0:07.2`, sent)
  const bea = await person('dance', `bea@${n}.example.com`, new URL(sent.url).pathname + new URL(sent.url).search)
  await until('opens at that part', async () => /0:06[\s\S]*0:07\.2/.test(await said(bea)) && await film(bea, 'v.currentTime >= 5.9 && v.currentTime < 7.5'), LONG)
  await shot(bea, 'dance-film-shared')
  await checkNudgeLabels(bea, 0.5)
  await dragEnd(bea, 'start').press('Shift+ArrowLeft')
  await until('the default coarse start moves 0.5 s', () => bea.url().includes('from=5.5&to=7.2'))
  await dragEnd(bea, 'end').press('Shift+ArrowRight')
  await until('the default coarse end moves 0.5 s', () => bea.url().includes('from=5.5&to=7.7'))
  await bea.close()

  // The player is the whole screen, and a finger across the picture steps to the video beside it in the list, and back.
  const whole = await p.evaluate(() => { const r = document.querySelector('#film').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight })
  check('the whole screen', whole)
  const swipe = async dx => {
    const b = await p.locator('#film video').boundingBox()
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await p.mouse.down()
    await p.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 5 })
    await p.mouse.up()
  }
  const onward = await p.locator('#film .more-sheet button[aria-label=Next]').isEnabled()
  await swipe(onward ? -160 : 160)
  await until('the other video', async () => await p.locator('#film h2').textContent() === `Walk off ${n}` && p.url().includes(`video=${id}-2`), LONG)
  await until('it plays', () => film(p, 'v.readyState >= 2'), LONG)
  await swipe(onward ? 160 : -160)
  await until('and back', async () => await p.locator('#film h2').textContent() === `Walk on ${n}` && p.url().includes(`video=${id}`) && !p.url().includes(`${id}-2`), LONG)
  await until('it plays again', () => film(p, 'v.readyState >= 2'), LONG)
  await film(p, 'v.pause() ?? (v.currentTime = 6)')
  await inFilm(p, 'Loop: start here')
  await film(p, 'v.currentTime = 7.2')
  await inFilm(p, 'Loop: end here')
  await inFilm(p, 'Loop: stop')
  await until('the whole video again', async () => await p.locator('#film .loop-chip').isHidden() && await p.locator('#film').getByRole('button', { name: 'Loop: start here' }).count() === 1 && !/from=/.test(p.url()))
  await film(p, 'v.pause() ?? (v.currentTime = 9)')
  await until('there', () => film(p, 'v.currentTime === 9'))
  await p.evaluate(() => { window.grew = null })
  await inFilm(p, 'Close')
  await until('shrinks back into its row', () => p.evaluate(() => window.grew === 'inset(0px 0px 0px 0px round 0px)'))
  await until('closed, on the list', async () => await closed(p) && !p.url().includes('video=') && await has(p, `Walk on ${n}`)())
  await until('progress on the row', async () => await has(p, 'Left off at 0:09')() && await p.locator('[data-playback]', { hasText: `Walk on ${n}` }).locator('.played').isVisible())

  // From here on, the device's own copy.
  await until('frames kept by key and version', () => recording.evaluate(async row => {
    const { readRecord } = await import('/next/files.js')
    const [, key, version] = row.dataset.playback.match(/^film (\S+) (.*)$/)
    const strip = await readRecord(['filmstrip', key])
    return strip?.format === 2 && strip.version === version && strip.frames.length === 5
  }), LONG)
  held.clear()
  await down()
  await p.reload()
  await until('the list with the server gone', has(p, `Walk on ${n}`, 'Left off at 0:09'), LONG)
  await until('five cached frames offline', () => recording.locator('.frame').evaluateAll(bs =>
    bs.length === 5 && bs.every(b => getComputedStyle(b).backgroundImage.includes('data:image/jpeg'))), LONG)
  check('every displayed JPEG contains colour bars', await recording.locator('.frame').evaluateAll(async buttons => {
    for (const b of buttons) {
      const img = new Image()
      img.src = getComputedStyle(b).backgroundImage.match(/data:image\/jpeg;base64,[A-Za-z0-9+/=]+/)[0]
      await img.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(img, 0, 0, 32, 16)
      const data = ctx.getImageData(0, 0, 32, 16).data
      let blue = false, red = false
      for (let i = 0; i < data.length; i += 4) {
        blue ||= data[i + 2] > data[i] + 70
        red ||= data[i] > data[i + 2] + 70
      }
      if (!red || !blue) return false
    }
    return true
  }))
  await recording.locator('.frame').nth(3).click()
  await until('that frame with no loop', async () => p.url().includes('from=') && !p.url().includes('&to=') &&
    await film(p, 'Math.abs(v.currentTime - v.duration * .7) < 1') && await p.locator('#film .loop-chip').isHidden(), LONG)
  await film(p, 'v.pause() ?? (v.currentTime = 9)')
  await inFilm(p, 'Close')
  await until('back from the frame', () => closed(p))
  await open(p)
  await until('it plays from the device, where they left off', () => film(p, 'v.readyState >= 2 && v.currentTime >= 9 && v.currentTime < 12'), LONG)
  await shot(p, 'dance-film-offline')
  await film(p, 'v.currentTime = v.duration - .2')
  await until('finished', () => film(p, 'v.ended'))
  const duration = await film(p, 'v.duration')
  await p.goBack()
  await until('Back closes it', () => closed(p))
  await until('watched on this device', has(p, 'Watched'))

  // Open the kept test picture with a per-film override through the shared player's API.
  await recording.evaluate(async row => {
    const { films } = await import('/next/film.js')
    const [, key, version] = row.dataset.playback.match(/^film (\S+) (.*)$/)
    films({ moved: loop => { window.testLoop = loop }, saved: new Map(), closed() {} }).show({
      key, version, title: 'One-second nudges', nudge: 1, clip: { from: .2, to: 19.8 }
    })
  })
  await until('the configured player is ready', () => film(p, 'v.readyState >= 2'))
  await checkNudgeLabels(p, 1)
  const move = async (end, keys, from, to, what) => {
    await dragEnd(p, end).press(keys)
    const got = await p.evaluate(() => window.testLoop)
    check(what, got?.[0] === from && got?.[1] === to, got)
  }
  await move('start', 'Shift+ArrowRight', 1.2, 19.8, 'the configured start moves 1 s')
  await move('end', 'Shift+ArrowLeft', 1.2, 18.8, 'the configured end moves 1 s')
  await move('start', 'ArrowLeft', 1.1, 18.8, 'the fine start still moves 0.1 s')
  await move('end', 'ArrowRight', 1.1, 18.9, 'the fine end still moves 0.1 s')
  await move('start', 'Shift+ArrowLeft', .1, 18.9, 'the start moves back 1 s')
  await move('end', 'Shift+ArrowRight', .1, 19.9, 'the end moves forward 1 s')
  await move('start', 'Shift+ArrowLeft', 0, 19.9, 'the start stops at zero')
  await move('end', 'Shift+ArrowRight', 0, duration, 'the end stops at the duration')
})
