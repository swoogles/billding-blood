// A video of a medley whose songs go at their own speeds: the counts over it start again at 1 when the next song
// begins, count in to its 1, and a leader moves the 1 of the song playing, and only that one.
// The video is a made-up test picture.
const fs = require('fs'), path = require('path')
const { held, run, sql, check, until, tree, tap, ready, LONG } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`, id = `${n}-medley`, key = `local/dance/videos/${id}/video.webm`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)

// The first song is 120 a minute with a 1 at 0.5 s; from 10 s, the second is 100 a minute with a 1 at 10.3 s. The
// video is the song from 0:01, so the song's time is the video's and a second.
const SHEET = { bpm: 120, firstBeat: 0.5, leadIn: 8, cues: [{ id: 'a', at: 0, name: 'First song' }, { id: 'b', at: 10, name: 'Second song' }],
  speeds: [{ at: 10, bpm: 100, firstBeat: 10.3 }] }
const count = p => p.locator('#film .counts text').first().textContent()
const words = p => p.locator('#film .counts').innerHTML()
// The count at song time `t`, once the picture is there.
const at = async (p, t) => { await film(p, `v.pause() ?? (v.currentTime = ${t - 1})`); await new Promise(r => setTimeout(r, 150)); return [await count(p), await words(p)] }

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  sql(`DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(SHEET)}', 'test');
    INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by, song_offset)
      VALUES ('${id}', 'uprising', 'Medley ${n}', 'x', '${key}', 9, 'ready', 'test', 1)`)
  held.set(key, { type: 'video/webm', bytes: fs.readFileSync(path.join(__dirname, 'colour-bars.webm')) })
  const p = await person('dance', ANA)
  await ready(p)
  await p.evaluate(() => localStorage.setItem('film.counts', '{"style":"phrase","place":"section"}'))
  await until('home', has(p, 'Videos'))
  await tap(p, 'Videos')
  await until('the video', has(p, `Medley ${n}`))
  await tap(p, `Medley ${n}`)
  await until('it plays', () => film(p, 'v.currentTime > .2'), LONG)

  // 9.6 s is 18 beats and a bit after 0.5 s: count 3 of the 3rd eight.
  await until('the first song at its speed', async () => { const [c, w] = await at(p, 9.6); return c === '3' && /3rd 8/.test(w) })
  // Between where the second song begins and its first 1, it counts in.
  await until('counting in to the second song', async () => { const [c, w] = await at(p, 10.1); return c === '8' && /1st 8/.test(w) })
  await until('the second song from 1, at its speed', async () => { const [c, w] = await at(p, 10.35); return c === '1' && /1st 8/.test(w) })
  await until('a beat of the second song later', async () => (await at(p, 11.0))[0] === '2')

  // A leader hears the second song's 1 two beats later than measured: moving it leaves the first song's alone.
  const lead = await person('dance', 'admin@example.com', `/?show=videos&video=${id}`)
  await until("the leader's video", () => film(lead, 'v.currentTime > .2'), LONG)
  await until('the 3 they hear as a 1', async () => (await at(lead, 12))[0] === '3')
  await lead.locator('#film').getByRole('button', { name: 'Counts off?' }).click()
  await lead.locator('#film').getByRole('button', { name: 'The 1 a beat later' }).click()
  await lead.locator('#film').getByRole('button', { name: 'The 1 a beat later' }).click()
  await until('moved as they watch', async () => (await count(lead)) === '1' && /2 beats later/.test(await lead.innerText('#film .recount')))
  await lead.locator('#film').getByRole('button', { name: 'Save for everyone' }).click()
  await until('kept for everyone, in the second song', () => sql(`SELECT (body->'speeds'->0->>'firstBeat')::float FROM dance.cue_sheets WHERE piece = 'uprising'`) === '11.5')
  check("the first song's 1 where it was", sql(`SELECT (body->>'firstBeat')::float FROM dance.cue_sheets WHERE piece = 'uprising'`) === '0.5')
  const speeds = sql(`SELECT (body->'speeds'->0->>'bpm')::float || ' ' || (body->'speeds'->0->>'at')::float FROM dance.cue_sheets WHERE piece = 'uprising'`)
  check('the speeds as the song has them', speeds === '100 10', speeds)
  await until('the first song counts as it did', async () => (await at(lead, 9.6))[0] === '3')
})
