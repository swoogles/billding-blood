// A video lined up with its piece's song: where in the song it is, the parts it reaches, the counts over it, and
// everyone's spots in step.
// The video is a made-up test picture; the formations are the Scala reference's.
const fs = require('fs'), path = require('path')
const { held, nap, run, sql, check, until, tree, tap, shot, ready, LONG } = require('./harness.cjs')
const { sheet, blocking } = require('./stage-reference.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`, id = `${n}-song`, key = `local/dance/videos/${id}/video.webm`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)
const said = p => p.innerText('#film')
const spot = (p, who) => p.locator(`#film [data-dancer="${who}"]`).getAttribute('transform')

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  const seed = (table, data) => `INSERT INTO dance.${table}(piece,body,updated_by) VALUES ('uprising','${JSON.stringify(data)}','film-fixture');`
  // The song is 1 s in at the video's start, so the video is the song from 0:01 to 0:21.
  sql(`INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    ${seed('stage_blocking', blocking)}
    ${seed('cue_sheets', { ...sheet, firstBeat: .5, cues: [...sheet.cues, { id: 'outro', at: 40, name: 'Outro' }] })}
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by, song_offset)
      VALUES ('${id}', 'uprising', 'Lined up ${n}', 'x', '${key}', 9, 'ready', 'test', 1)`)
  held.set(key, { type: 'video/webm', bytes: fs.readFileSync(path.join(__dirname, 'colour-bars.webm')) })
  const p = await person('dance', ANA)
  await ready(p)
  await until('home', has(p, 'Videos'))
  await tap(p, 'Videos')
  await until('the video, and where in the song it begins', has(p, `Lined up ${n}`, 'Song from 0:01 · Start'))
  await tap(p, `Lined up ${n}`)
  await until('it plays', () => film(p, 'v.currentTime > .2'), LONG)
  await until('says which part of the song it is', async () => /This video is 0:01–0:21 of the song/.test(await said(p)))
  await until('the stage, in step', async () => await p.locator('#film .film-stage svg').count() === 1)
  // Always in 3D, so whoever a link is sent to sees it that way, and nothing else to set up on this page.
  await p.locator('#film canvas.stage3d').waitFor()
  check('no buttons for the stage', !(await p.locator('#film').getByRole('button', { name: 'Stage in 3D' }).count()) && !(await p.locator('#film').getByRole('button', { name: 'Line up the stage' }).count()))
  await shot(p, 'film-3d')

  // Song 2.5 s: halfway through the walk from Start to its B, between 2 and 3 s. The beat is every half second from 0.5 s,
  // so it's the 5th count of the 1st eight.
  await film(p, 'v.pause() ?? (v.currentTime = 1.5)')
  await until('everyone halfway there', async () => await spot(p, 7) === 'translate(1 0.75)')
  check('the song time and its part, said once', /Song 0:02\.5/.test(await said(p)) && await p.locator('#film .within .mark').innerText() === 'Start' && !(await p.locator('#film .marks').count()), await said(p))
  const counts = p.locator('#film .counts')
  await film(p, 'v.currentTime = 1.6')
  await until('the count over the picture', async () => /1st 8/.test(await counts.innerHTML()) && (await counts.locator('text').first().textContent()) === '5')
  await shot(p, 'film-song')

  // Another way of drawing it, with the part of the song, is kept on the device.
  await p.locator('#film select[aria-label="Counts"]').selectOption('strip')
  await p.locator('#film select[aria-label="Where in the song"]').selectOption('section')
  await until('drawn that way', async () => /Start · 1st 8/.test(await counts.innerHTML()))
  check('and kept', await p.evaluate(() => localStorage.getItem('film.counts')) === '{"style":"strip","place":"section","corner":"tr"}')
  // In whichever corner of the picture they choose, with the buttons over it in the other top corner.
  const where = sel => p.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom } }, sel)
  await p.locator('#film select[aria-label="Counts"]').selectOption('ripple')
  await p.locator('#film select[aria-label="Which corner"]').selectOption('bl')
  await until('bottom left', async () => { const c = await where('#film .counts'), v = await where('#film video'); return c.x - v.x < 20 && c.bottom > v.y + (v.bottom - v.y) / 2 })
  await p.locator('#film select[aria-label="Which corner"]').selectOption('tl')
  await until('top left, and the buttons top right', async () => { const c = await where('#film .counts'), b = await where('#film .full-screen'), v = await where('#film video'); return c.x - v.x < 20 && c.y - v.y < 20 && v.right - b.right < 20 })
  await p.locator('#film select[aria-label="Which corner"]').selectOption('tr')
  // The long ones stretch across the top of the picture instead, in its middle unless the full screen button is in the way.
  await p.locator('#film select[aria-label="Counts"]').selectOption('strip')
  check('top or bottom for them', (await p.locator('#film select[aria-label="Which corner"] option').allInnerTexts()).join() === 'Across the top,Across the bottom')
  await until('across the middle, in one thin row beside the full screen button', async () => { const c = await where('#film .counts'), v = await where('#film video'), b = await where('#film .full-screen'); return Math.abs((c.x + c.right) - (v.x + v.right)) < 12 && c.bottom - c.y <= 45 && c.y < b.bottom && c.x > b.right })
  await shot(p, 'film-across')
  check("a dancer can't move the counts", !(await p.locator('#film').getByRole('button', { name: 'Counts off?' }).count()))

  // Either side of the part's name, buttons hop to the parts the video reaches.
  const hops = p.locator('#film .within')
  await hops.getByRole('button', { name: 'The next part of the song' }).click()
  await until('at the next part', () => film(p, 'v.currentTime >= 7 && v.currentTime < 7.2'))
  await until('which is Finish', async () => await p.locator('#film .within .mark').innerText() === 'Finish')
  check('Start is before the video', await hops.getByRole('button', { name: 'The part of the song before' }).isDisabled())
  await film(p, 'v.currentTime = 11')
  await until('well into Finish', async () => !(await hops.getByRole('button', { name: 'The part of the song before' }).isDisabled()))
  await hops.getByRole('button', { name: 'The part of the song before' }).click()
  await until('back to its start', () => film(p, 'v.currentTime >= 7 && v.currentTime < 7.2'))

  // An eight repeats by itself, and grows by the next.
  await film(p, 'v.pause() ?? (v.currentTime = 1.5)')
  await nap(100)
  await p.locator('#film .part').getByRole('button', { name: 'Repeat this 8' }).click()
  await until('the eight, from where the video begins', async () => (await p.locator('#film .part .nudge output').allInnerTexts()).join() === '0:00,0:03.5')
  await p.locator('#film').getByRole('button', { name: 'Add the next 8' }).click()
  await until('and the next', async () => (await p.locator('#film .part .nudge output').allInnerTexts()).join() === '0:00,0:07.5')
  await p.locator('#film .part').getByRole('button', { name: 'Clear' }).click()

  // Full screen takes the counts and the hops with it.
  await p.locator('#film').getByRole('button', { name: 'Full screen' }).click()
  await until('full screen', async () => await p.locator('#film .screen.full').count() === 1)
  check('with the part and its hops over the picture', await p.locator('#film .screen .in-full .mark').isVisible() && await counts.isVisible())
  // Upright, the picture is a strip across the middle: the counts sit just above it, across its middle, under the buttons.
  const strip = await p.evaluate(() => { const v = document.querySelector('#film video'), k = Math.min(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight); return { top: (v.clientHeight - v.videoHeight * k) / 2, middle: v.clientWidth / 2 } })
  await until('just above the picture', async () => { const c = await where('#film .counts'), b = await where('#film .over'); return c.bottom <= strip.top && strip.top - c.bottom < 20 && Math.abs((c.x + c.right) / 2 - strip.middle) < 3 && b.bottom <= c.y })
  await shot(p, 'film-full-across')
  // On its side, the row goes beside the buttons, in their row.
  await p.setViewportSize({ width: 860, height: 400 })
  await until('in the row of buttons', async () => { const c = await where('#film .counts'), b = await where('#film .over button:last-child'); return c.x > b.right && c.y < b.bottom && c.bottom > b.y && c.bottom - c.y <= 56 })
  await shot(p, 'film-full-side')
  await p.setViewportSize({ width: 400, height: 860 })
  await p.locator('#film select[aria-label="Counts"]').evaluate(s => { s.value = 'phrase'; s.dispatchEvent(new Event('change')) })
  await until('a round one at the right edge', async () => { const c = await where('#film .counts'); return c.bottom <= strip.top && strip.top - c.bottom < 20 && c.right > strip.middle * 1.5 })
  await shot(p, 'film-full')
  await p.locator('#film').getByRole('button', { name: 'Leave full screen' }).click()
  await until('back', async () => await p.locator('#film .screen.full').count() === 0)

  // The whole editor opens on the formation danced now, below the stage, over the paused video, and closes back to it.
  await film(p, 'v.pause() ?? (v.currentTime = 8)')
  await p.locator('#film').getByRole('button', { name: 'Open formations', exact: true }).click()
  const editor = p.locator('#formations[open]')
  await editor.waitFor()
  check('on the formation danced now', /2 of 3/.test(await editor.locator('nav small').innerText()), await editor.locator('nav small').innerText())
  check('the video waits', await film(p, 'v.paused'))
  await editor.getByText('Close').click()
  await until('back at the video', async () => !(await p.locator('#formations').count()) && await p.locator('#film .film-stage svg').count() === 1)

  // Following one dancer is remembered for the piece.
  await p.locator('#film [data-dancer="7"]').dispatchEvent('click')
  await until('followed', async () => (await p.locator('#film [data-dancer="7"]').getAttribute('class')) === 'picked')
  check('their name shows', /Sky/.test(await p.locator('#film .film-stage').innerHTML()))

  await p.evaluate(() => { navigator.share = async it => { window.shared = it } })
  await film(p, 'v.pause() ?? (v.currentTime = 4)')
  await nap(100)
  await p.locator('#film').getByRole('button', { name: 'Loop from here', exact: true }).click()
  await p.locator('#film').getByRole('button', { name: 'Share this part', exact: true }).click()
  const sent = await p.evaluate(() => window.shared)
  check('the link says where in the song', sent.text === `Lined up ${n} · from 0:04 (song 0:05)`, sent)

  await p.locator('#film').getByRole('button', { name: 'Close', exact: true }).click()
  await until('closed', async () => !(await p.locator('#film').count()))
  await until('and the list knows where it ends in the song', has(p, 'Song 0:01–0:'))
  await tap(p, `Lined up ${n}`)
  await until('still following', async () => (await p.locator('#film [data-dancer="7"]').getAttribute('class')) === 'picked', LONG)

  // A leader hears the 1 two beats later than measured: they move it, seeing it on the picture, and keep it for everyone.
  const lead = await person('dance', 'admin@example.com', `/?show=videos&video=${id}`)
  await until("the leader's video", () => film(lead, 'v.currentTime > .2'), LONG)
  await film(lead, 'v.pause() ?? (v.currentTime = 1.6)')
  const theirs = lead.locator('#film .counts')
  await until('the 5 they hear as a 3', async () => (await theirs.locator('text').first().textContent()) === '5')
  await lead.locator('#film').getByRole('button', { name: 'Counts off?' }).click()
  await lead.locator('#film').getByRole('button', { name: 'The 1 a beat later' }).click()
  await lead.locator('#film').getByRole('button', { name: 'The 1 a beat later' }).click()
  await until('moved as they watch', async () => (await theirs.locator('text').first().textContent()) === '3' && /2 beats later/.test(await lead.innerText('#film .recount')))
  await shot(lead, 'film-recount')
  await lead.locator('#film').getByRole('button', { name: 'Save for everyone' }).click()
  await until('kept for everyone', () => sql(`SELECT body->>'firstBeat' FROM dance.cue_sheets WHERE piece = 'uprising'`) === '1.5')
  check('the cues as they were', sql(`SELECT jsonb_array_length(body->'cues') FROM dance.cue_sheets WHERE piece = 'uprising'`) === '3')
  await p.evaluate(() => localStorage.setItem('film.counts', '{"style":"phrase","place":"eight"}'))
  // A page opens what it kept first, so a dancer sees the move the next time they open the video.
  await p.reload()
  await until('the video after a reload', () => film(p, 'v.currentTime > .2'), LONG)
  await nap(500)
  await p.locator('#film').getByRole('button', { name: 'Close', exact: true }).click()
  await tap(p, `Lined up ${n}`)
  await until('a dancer counts from there too', async () => await film(p, '!!v && (v.pause() ?? (v.currentTime = 1.6) ?? true)') && (await p.locator('#film .counts text').first().textContent()) === '3', LONG)
})
