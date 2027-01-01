// The main promises of Dance's canvas suites (dance, dance_music, dance_film, dance_crew, stage), carried to the new page when it
// became the main app (tools/main_page.mjs): the music and its counts, a video's loop in the shared player, a crew link, the
// calendars, and the stage. The video is a made-up test picture; the song is a buzz made by the database.
const fs = require('fs'), path = require('path')
const { HOME, has, words, press } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, ready, shot, held, LONG } = require('../../../e2e/harness.cjs')
const { upload, sheet, blocking } = require('../../../e2e/stage-reference.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, LEE = `lee@${at}`
const id = `${n}-film`, key = `local/dance/videos/${id}/video.webm`
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)
const said = p => p.innerText('#film')
const inFilm = (p, name) => p.locator('#film').getByRole('button', { name, exact: true }).click()
const lacks = (p, ...said) => async () => { const t = await words(p); return said.every(w => !t.includes(w)) }
// 10 in the morning in Colorado, the day before Roller Disco's Christmas rehearsal.
const clock = async p => { await p.clock.install({ time: new Date('2026-12-24T17:00:00Z') }); await p.reload() }

// A minute of a buzz, as a WAV of over 2 MB: the server hands it over a megabyte at a time.
const RATE = 22050, SIZE = RATE * 2 * 60
function song() {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + SIZE, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34)
  head.write('data', 36); head.writeUInt32LE(SIZE, 40)
  const wave = '0010'.repeat(50) + '0000'.repeat(50)
  sql(`INSERT INTO dance.piece_songs (piece, name, content_type, version, size, bytes, uploaded_by)
    VALUES ('uprising', 'Buzz', 'audio/wav', '${n}', ${44 + SIZE}, decode('${head.toString('hex')}', 'hex') || decode(repeat('${wave}', ${SIZE / 200}), 'hex'), 'test')
    ON CONFLICT (piece) DO UPDATE SET version = excluded.version, bytes = excluded.bytes, size = excluded.size`)
}

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  if (sql("SELECT count(*) FROM dance.piece_songs WHERE uploaded_by <> 'test'") !== '0') throw Error('this database has a real song in it')
  song()
  sql(`INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '{"cues":[{"id":"a","name":"Walk on","at":2},{"id":"b","name":"The big lift","at":20.5}],"bpm":120,"firstBeat":0,"leadIn":8}', 'test')
      ON CONFLICT (piece) DO UPDATE SET body = excluded.body;
    INSERT INTO dance.todos (id, text, piece, added_by) VALUES ('${n}-a', 'Skates ${n}', 'roller-disco', 'test'), ('${n}-c', 'Knee pads ${n}', 'uprising', 'test');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by) VALUES ('${id}', 'uprising', 'Walk on ${n}', 'x', '${key}', 9, 'ready', 'test')`)
  for (const [table, data] of Object.entries({ stage_plans: upload, stage_blocking: blocking })) {
    sql(`INSERT INTO dance.${table} (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(data)}', 'test') ON CONFLICT (piece) DO UPDATE SET body = excluded.body`)
  }
  held.set(key, { type: 'video/webm', bytes: fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm')) })

  // The music, fetched in pieces, with its cues; a leader sees the counts.
  const out = await person('dance', '', `${HOME}?piece=uprising#music`)
  check('the song is only for people signed in', (await out.api('GET', `/api/dance/music/uprising/song?version=${n}&from=0`)).status() === 401)
  const p = await person('dance', ANA, '/api/me')
  let pieces = 0
  p.on('request', r => { if (r.url().includes('/song?')) pieces++ })
  await p.goto(`${p.site}${HOME}?show=music&piece=uprising`)
  await ready(p)
  await until('the cues', has(p, 'Walk on', 'The big lift', 'Play'))
  await until('the song came in pieces', () => pieces === 3, LONG)
  await shot(p, 'dance-carried-music')
  const lee = await person('dance', LEE, `${HOME}?show=music&piece=uprising`)
  await until('a leader can edit', has(lee, 'Edit cues'))
  await press(lee, 'Edit cues')
  await until('the counts', has(lee, 'Mark here', '0:20.5', 'Lead-in: One eight', '120 beats'))
  await press(lee, 'Done')
  // A leader's Share, in the bar, sends the screen they're on with the piece's crew link, made as it's asked for.
  const sharing = async q => { await q.evaluate(() => { window.shared = null; navigator.share = async it => { window.shared = it } }); await q.locator('.bar').getByRole('button', { name: 'Share', exact: true }).click(); return await until('shared', () => q.evaluate(() => window.shared)) }
  const leeSent = new URL((await sharing(lee)).url)

  // A video in the shared player (web/film.js), and a part of it round and round.
  await p.goto(`${p.site}${HOME}?show=videos`)
  await until('the video', has(p, `Walk on ${n}`))
  await p.getByRole('button', { name: new RegExp(`Walk on ${n}`) }).click()
  await until('it opens and plays', () => film(p, 'v.currentTime > .3 && !v.paused'), LONG)
  check('at an address of its own', p.url().includes(`video=${id}`), p.url())
  await film(p, 'v.pause() ?? (v.currentTime = 6)')
  await inFilm(p, 'Loop: start here')
  await until('waits for the end', async () => /Loop from 0:06/.test(await said(p)))
  await film(p, 'v.currentTime = 7.2')
  await inFilm(p, 'Loop: end here')
  await until('the part is set', async () => /0:06[\s\S]*0:07\.2/.test(await said(p)) && /from=6&to=7\.2/.test(p.url()))
  await shot(p, 'dance-carried-loop')
  await inFilm(p, 'Loop: stop')
  await until('cleared', async () => await p.locator('#film .loop-chip').isHidden() && !/from=/.test(p.url()))
  await inFilm(p, 'Close')
  await until('closed', async () => !(await p.locator('#film').count()) && !p.url().includes('video='))

  // A crew link lets a dancer in to one piece with nobody signed in.
  const made = await lee.api('POST', '/api/dance/crew/uprising', {})
  check('a leader makes a crew link', made.status() === 200, made.status())
  const code = sql(`SELECT code FROM dance.crew_links WHERE piece = 'uprising' AND off_at IS NULL`)
  check("the leader's Share had that link's code", leeSent.searchParams.get('crew') === code && leeSent.searchParams.get('show') === 'music' && leeSent.searchParams.get('piece') === 'uprising', leeSent.href)
  const crew = await person('dance')
  await crew.goto(`${crew.site}/?crew=${code}`)
  check('the code leaves the address', !crew.url().includes('crew='), crew.url())
  await until('the piece, as a dancer in it', has(crew, 'Uprising music', 'Videos'), LONG)
  await until('and nothing of the other, nor any picking', lacks(crew, `Skates ${n}`, `Knee pads ${n}`, 'To-dos', 'Which pieces', 'Your pieces'))
  check('changing nothing', (await crew.api('POST', '/api/dance/crew/uprising', {})).status() === 401)
  await shot(crew, 'dance-carried-crew')
  // A part they share carries the link's code, so it opens for someone who has never signed in.
  await crew.goto(`${crew.site}${HOME}?show=videos&video=${id}&from=6&to=7.2`)
  await until('the part, for the crew', async () => /0:06[\s\S]*0:07\.2/.test(await said(crew)), LONG)
  await crew.evaluate(() => { navigator.share = async it => { window.shared = it } })
  await inFilm(crew, 'More')
  await inFilm(crew, 'Share this part')
  const sent = await until('shared', () => crew.evaluate(() => window.shared))
  check('with the code in it', new URL(sent.url).searchParams.get('crew') === code && /video=.*&from=6&to=7\.2$/.test(sent.url), sent.url)
  const friend = await person('dance')
  await friend.goto(sent.url)
  await until('opens at that part, with nobody signed in', async () => /0:06[\s\S]*0:07\.2/.test(await said(friend)) && await film(friend, 'v.currentTime >= 5.9 && v.currentTime < 7.5'), LONG)
  check('the code left the address', !friend.url().includes('crew=') && friend.url().includes(`video=${id}`), friend.url())
  check('a code that works no more says so', (await (await friend.context().request.get(`${friend.site}/?show=videos&crew=nope`)).text()).includes('This link has stopped working'))
  await friend.close()
  // The bar is the same on every screen, Home too, and Share sends the screen they're on with their code.
  const tabs = async q => (await q.locator('.bar .tabs button').allInnerTexts()).join(' ')
  await crew.goto(`${crew.site}${HOME}`)
  await until('the same tabs at home', async () => await tabs(crew) === 'Home Videos Music Schedule Share', LONG)
  await crew.click('#apps button')
  await crew.locator('#account').getByText('Sign in', { exact: true }).waitFor()
  check('a crew link offers no picker in Account', !await crew.locator('#account').getByText('Pieces', { exact: true }).count())
  await crew.keyboard.press('Escape')
  await crew.goto(`${crew.site}${HOME}?show=schedule`)
  await until('and on the schedule', async () => await tabs(crew) === 'Home Videos Music Schedule Share', LONG)
  const here = new URL((await sharing(crew)).url)
  check('the screen, with their code', here.searchParams.get('show') === 'schedule' && here.searchParams.get('crew') === code, here.href)
  // Another piece's link, in the same browser: past the page the worker keeps, to the server, which keeps the new code.
  await ready(crew)
  sql(`UPDATE dance.crew_links SET off_at = now() WHERE piece = 'roller-disco' AND off_at IS NULL;
    INSERT INTO dance.crew_links (code, piece, made_by, until) VALUES ('disco-${n}', 'roller-disco', 'test', now()::date + 30)`)
  await crew.goto(`${crew.site}/?crew=disco-${n}`)
  check('that code leaves the address too', !crew.url().includes('crew='), crew.url())
  const theirs = await (await crew.api('GET', '/api/dance')).json()
  check('the other piece now', theirs.crew === 'roller-disco', theirs.crew)

  // The schedule and the calendars, Google's among them where it has made them.
  sql(`INSERT INTO dance.google_calendars (name, value) VALUES ('uprising.ics', 'made@example.com'), ('public/uprising.ics', 'made@example.com') ON CONFLICT (name) DO UPDATE SET value = excluded.value`)
  const q = await person('dance', ANA, HOME)
  await ready(q)
  await clock(q)
  await press(q, 'Schedule')
  await until('the schedule', has(q, 'First Showing', 'Finale', 'Show 2 past dates'))
  await press(q, 'Follow in your calendar')
  await until('to follow in a calendar', has(q, 'show calls for Uprising'))
  check('Google among them', await q.getByRole('button', { name: 'Subscribe with Google' }).count() === 1)
  await shot(q, 'dance-carried-calendar')
  await q.keyboard.press('Escape')
  const feed = await (await q.context().request.get(`${q.site}/calendar/feeds/uprising.ics`)).text()
  check('a feed is for anyone', feed.includes('SUMMARY:Uprising rehearsal') && !feed.includes('Roller Disco'))
  sql('DELETE FROM dance.google_calendars')

  // The stage opens on its first formation, for the piece's leaders only.
  await q.goto(`${q.site}${HOME}?show=music&piece=uprising`)
  await until('the music screen', has(q, 'Home', 'Videos', 'Music'), LONG)
  check('no formations for a dancer', !(await q.getByRole('button', { name: 'View formations' }).count()))
  sql(`INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${ANA}', 'test') ON CONFLICT DO NOTHING`)
  await q.reload()
  await press(q, 'View formations')
  const stage = q.locator('#formations[open]')
  await stage.waitFor()
  check('the stage opens', (await stage.locator('[data-dancer]').count()) > 0)
  await shot(q, 'dance-carried-stage')
})
