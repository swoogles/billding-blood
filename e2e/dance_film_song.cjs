// A video lined up with its piece's song: where in the song it is, the cues it reaches, and everyone's spots in step.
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
    ${seed('cue_sheets', { ...sheet, cues: [...sheet.cues, { id: 'outro', at: 40, name: 'Outro' }] })}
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

  // Song 2.5 s: halfway through the walk from Start to its B, between 2 and 3 s.
  await film(p, 'v.pause() ?? (v.currentTime = 1.5)')
  await until('everyone halfway there', async () => await spot(p, 7) === 'translate(1 0.75)' && /Start → Start B/.test(await said(p)))
  check('the song time and its cue', /Song 0:02\.5\s+Start/.test(await said(p)), await said(p))
  await shot(p, 'film-song')

  // Only the cues the video reaches are offered, and each goes to its place in the song.
  const marks = await p.locator('#film .marks button').allInnerTexts()
  check('the cues in the video', marks.join() === 'Finish', marks)
  await p.locator('#film .marks').getByRole('button', { name: 'Finish, song 0:08' }).click()
  await until('at the cue', () => film(p, 'v.currentTime >= 7 && v.currentTime < 7.6'))
  await film(p, 'v.pause() ?? (v.currentTime = 8)')
  await until('on its way to Finish', async () => /Start B → Finish/.test(await said(p)))

  // The whole editor opens on the formation danced now, over the paused video, and closes back to it.
  await p.locator('#film').getByRole('button', { name: 'Open formations', exact: true }).click()
  const editor = p.locator('#formations[open]')
  await editor.waitFor()
  check('on the formation danced now', /2 of 3/.test(await editor.locator('nav small').innerText()), await editor.locator('nav small').innerText())
  check('the video waits', await film(p, 'v.paused'))
  await editor.getByText('Close').click()
  await until('back at the video', async () => !(await p.locator('#formations').count()) && await p.locator('#film .film-stage svg').count() === 1)

  // Following one dancer is remembered for the piece.
  await p.locator('#film [data-dancer="7"]').click()
  await until('followed', async () => (await p.locator('#film [data-dancer="7"]').getAttribute('class')) === 'picked')
  check('their name shows', /Sky/.test(await p.locator('#film .film-stage').innerHTML()))

  await p.evaluate(() => { navigator.share = async it => { window.shared = it } })
  await film(p, 'v.currentTime = 4')
  await nap(100)
  await p.locator('#film').getByRole('button', { name: 'Repeat from here', exact: true }).click()
  await p.locator('#film').getByRole('button', { name: 'Share this part', exact: true }).click()
  const sent = await p.evaluate(() => window.shared)
  check('the link says where in the song', sent.text === `Lined up ${n} · from 0:04 (song 0:05)`, sent)

  await p.locator('#film').getByRole('button', { name: 'Close', exact: true }).click()
  await until('closed', async () => !(await p.locator('#film').count()))
  await until('and the list knows where it ends in the song', has(p, 'Song 0:01–0:'))
  await tap(p, `Lined up ${n}`)
  await until('still following', async () => (await p.locator('#film [data-dancer="7"]').getAttribute('class')) === 'picked', LONG)
})
