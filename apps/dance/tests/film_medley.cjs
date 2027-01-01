// A video lined up with a medley whose songs go at their own speeds (once e2e/dance_film_medley.cjs, dance_film_song.cjs): it
// says which part of the song it is, a dancer sees a bouncing ball and no stage, an admin's stage moves in step, the counts start again at 1 when the next song begins, and a
// leader moves the 1 of the song playing, and only that one. The video is a made-up test picture.
const fs = require('fs'), path = require('path')
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, held, LONG } = require('../../../e2e/harness.cjs')
const { blocking } = require('../../../e2e/stage-reference.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`, id = `${n}-medley`, key = `local/dance/videos/${id}/video.webm`
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)

// The first song is 120 a minute with a 1 at 0.5 s; from 10 s, the second is 100 a minute with a 1 at 10.3 s. The video is the
// song from 0:01, so the song's time is the video's and a second.
const SHEET = { bpm: 120, firstBeat: 0.5, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'First song' }, { id: 'last', at: 10, name: 'Second song' }],
  speeds: [{ at: 10, bpm: 100, firstBeat: 10.3 }] }
const count = p => p.locator('#film .counts text').first().textContent()
// The count at song time `t`, and the words around it, once the picture is there.
async function at(p, t) {
  await film(p, `v.pause() ?? (v.currentTime = ${t - 1})`)
  await p.waitForFunction(t => Math.abs(document.querySelector('#film video').currentTime - t) < .01 && !document.querySelector('#film video').seeking, t - 1)
  return [await count(p), await p.locator('#film .counts').innerHTML()]
}
const speeds = () => sql(`SELECT (body->>'firstBeat')::float || ' ' || (body->'speeds'->0->>'firstBeat')::float FROM dance.cue_sheets WHERE piece = 'uprising'`)

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  sql(`DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(SHEET)}', 'test');
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test') ON CONFLICT (piece) DO UPDATE SET body = excluded.body;
    INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by, song_offset, seconds)
      VALUES ('${id}', 'uprising', 'Medley ${n}', 'x', '${key}', 9, 'ready', 'test', 1, 20)`)
  held.set(key, { type: 'video/webm', bytes: fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm')) })
  const p = await person('dance', ANA, `${HOME}?show=videos`)
  // Its length is the server's, so the list gives where it ends before it's ever opened here.
  await until('the video and both parts it covers', has(p, `Medley ${n}`, 'First song → Second song'), LONG)
  check('one part begins inside the strip', await p.locator('[data-playback]', { hasText: `Medley ${n}` }).locator('.strip .tick').count() === 1)
  // What they chose before is put aside: a dancer always sees the ball.
  await p.evaluate(() => localStorage.setItem('film.counts', '{"style":"phrase","place":"section"}'))
  await p.getByRole('button', { name: new RegExp(`Medley ${n}`) }).click()
  await until('it plays', () => film(p, 'v.currentTime > .2'), LONG)
  await until('says which part of the song it is, over the picture', async () => /First song/.test(await p.innerText('#film .hops')) && await p.locator('#film .along .tick').count() === 1)
  await until('counts as a bouncing ball, in its eight', async () => { const [, w] = await at(p, 9.6); return /<circle/.test(w) && /3rd 8/.test(w) })
  check('no choosing how', !(await p.locator('#film').getByRole('combobox', { name: 'Counts', exact: true }).count()))
  check('no stage beside the video', !(await p.locator('#film .film-stage').count()) && !(await p.locator('#film').getByRole('button', { name: 'Open formations' }).count()))
  await shot(p, 'dance-film-medley')
  check("a dancer can't move the counts", !(await p.locator('#film .counts-pick button').count()))
  await p.locator('#film').getByRole('button', { name: 'Close', exact: true }).click()
  await until('the row counts from the song offset', has(p, 'Left off at 0:08 · 3rd 8'))

  // An admin chooses how the counts look, and sees the stage in step.
  const lead = await person('dance', 'admin@example.com', `${HOME}?show=videos&video=${id}`)
  await lead.evaluate(() => localStorage.setItem('film.counts', '{"style":"phrase","place":"section"}'))
  await lead.reload()
  await until("the admin's video", () => film(lead, 'v.currentTime > .2'), LONG)
  await until('with the stage, in step', async () => await lead.locator('#film .film-stage [data-dancer="7"]').count() === 1, LONG)
  // 9.6 s is 18 beats and a bit after 0.5 s: count 3 of the 3rd eight.
  await until('the first song at its speed', async () => { const [c, w] = await at(lead, 9.6); return c === '3' && /3rd 8/.test(w) })
  // Between where the second song begins and its first 1, it counts in.
  await until('counting in to the second song', async () => { const [c, w] = await at(lead, 10.1); return c === '8' && /1st 8/.test(w) })
  await until('the second song from 1, at its speed', async () => { const [c, w] = await at(lead, 10.35); return c === '1' && /1st 8/.test(w) })

  // A leader hears the second song's 1 two beats later than measured: moving it leaves the first song's alone.
  await until('the 3 they hear as a 1', async () => (await at(lead, 12))[0] === '3')
  await lead.locator('#film').getByRole('button', { name: 'More', exact: true }).click()
  await lead.locator('#film').getByRole('button', { name: 'Counts off?' }).click()
  await lead.locator('#film').getByRole('button', { name: 'The 1 a beat later' }).click()
  await lead.locator('#film').getByRole('button', { name: 'The 1 a beat later' }).click()
  await until('moved as they watch', async () => (await count(lead)) === '1' && /2 beats later/.test(await lead.innerText('#film .recount')))
  await lead.locator('#film').getByRole('button', { name: 'Save for everyone' }).click()
  await until("kept for everyone, in the second song only", () => speeds() === '0.5 11.5')
  await until('the first song counts as it did', async () => (await at(lead, 9.6))[0] === '3')
  sql(`DELETE FROM dance.cue_sheets WHERE piece = 'uprising'; DELETE FROM dance.stage_blocking WHERE updated_by = 'test'`)
})
