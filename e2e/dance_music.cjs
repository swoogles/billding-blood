// Move the Butte's rehearsal music in a browser: the song comes once, plays from a cue's lead-in, and plays with no signal.
// Its leaders mark the cues and send the song.
const { run, down, up, sql, check, until, tree, tap, shot, ready, signOut, nap, serverErrors } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, LEE = `lee@${at}`, OLD = `old@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

const sheet = piece => JSON.parse(sql(`SELECT body FROM dance.cue_sheets WHERE piece = '${piece}'`) || '{}')
// A minute of ticks, 100 to a minute with one at 0.35 seconds, as a WAV of over 2 MB.
function ticks() {
  const rate = 22050, all = Buffer.alloc(44 + rate * 2 * 60)
  all.write('RIFF', 0); all.writeUInt32LE(all.length - 8, 4); all.write('WAVEfmt ', 8); all.writeUInt32LE(16, 16)
  all.writeUInt16LE(1, 20); all.writeUInt16LE(1, 22); all.writeUInt32LE(rate, 24); all.writeUInt32LE(rate * 2, 28); all.writeUInt16LE(2, 32); all.writeUInt16LE(16, 34)
  all.write('data', 36); all.writeUInt32LE(all.length - 44, 40)
  for (let beat = 0.35; beat < 59; beat += 0.6) for (let i = 0; i < 900; i++) all.writeInt16LE(Math.round(20000 * Math.exp(-i / 200) * Math.sin(i / 3)), 44 + 2 * (Math.round(beat * rate) + i))
  return all
}
// A minute of a buzz, as a WAV of over 2 MB, made by the database: nobody's song goes in here.
const RATE = 22050, SIZE = RATE * 2 * 60
function song(version, level) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + SIZE, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34)
  head.write('data', 36); head.writeUInt32LE(SIZE, 40)
  const wave = ('00' + level).repeat(50) + '0000'.repeat(50)
  sql(`INSERT INTO dance.piece_songs (piece, name, content_type, version, size, bytes, uploaded_by)
    VALUES ('uprising', 'Buzz', 'audio/wav', '${version}', ${44 + SIZE}, decode('${head.toString('hex')}', 'hex') || decode(repeat('${wave}', ${SIZE / 200}), 'hex'), 'test')
    ON CONFLICT (piece) DO UPDATE SET version = excluded.version, bytes = excluded.bytes`)
}
// What the page's player is doing. It isn't in the page, so it's caught as it's made.
const watch = p => p.addInitScript(() => {
  const Real = window.Audio
  window.Audio = function () { return window.player = new Real() }
})
const now = p => p.evaluate(() => ({ at: window.player?.currentTime ?? -1, playing: !!window.player && !window.player.paused }))
// A real press, since a browser plays nothing without one.
async function press(p, name) {
  const box = await p.evaluate(n => {
    const e = [...document.querySelectorAll('#access *')].find(e => !e.children.length && ((e.getAttribute('aria-label') ?? '') + e.textContent).includes(n))
    const { x, y, width, height } = e.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  }, name)
  await p.mouse.click(box.x, box.y)
}

run(async person => {
  if (sql("SELECT count(*) FROM dance.piece_songs WHERE uploaded_by <> 'test'") !== '0') throw Error('this database has a real song in it')
  song(`${n}a`, '10')
  sql(`INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '{"cues":[{"id":"a","name":"Walk on","at":2},{"id":"b","name":"The big lift","at":20.5},{"id":"c","name":"Freeze","at":40}],"bpm":120,"firstBeat":0,"leadIn":8}', 'test')
    ON CONFLICT (piece) DO UPDATE SET body = excluded.body`)

  const out = await person('dance', '', '/?piece=uprising#music')
  await until('a link to it asks someone to sign in', has(out, 'Sign in to play'))
  check('and the song is only for people who have', (await out.api('GET', `/api/dance/music/uprising/song?version=${n}a&from=0`)).status() === 401)

  const p = await person('dance', ANA)
  await watch(p)
  await p.reload()
  let pieces = 0
  p.on('request', r => { if (r.url().includes('/song?')) pieces++ })
  await until('on the first screen', has(p, 'Uprising music'))
  check('and none for a piece without a song', !(await tree(p)).includes('Roller Disco music'))
  await tap(p, 'Uprising music')
  await until('the cues', has(p, 'Walk on', 'The big lift', 'Freeze', 'Play'))
  check('it came in pieces', pieces === 3, pieces)
  await shot(p, 'dance-music')
  const part = await p.context().request.get(`${p.site}/api/dance/music/uprising/song?version=${n}a&from=2097152`)
  check('the last is what was left', (await part.body()).length === 44 + SIZE - 2097152 && part.headers()['cache-control'].includes('no-store'))
  check('an old version is refused', (await p.api('GET', '/api/dance/music/uprising/song?version=old&from=0')).status() === 409)

  // Playwright's WebKit freezes about half the time, waiting for the Mac to let it make a sound.
  if (process.env.BROWSER === 'webkit') console.log('skip playing and pausing')
  else {
    await press(p, 'The big lift')
    await until('a cue plays from its lead-in', async () => { const s = await now(p); return s.playing && s.at >= 16.5 && s.at < 19 })
    await until('and shows as the one', has(p, 'Now: The big lift', 'Pause'))
    await shot(p, 'dance-music-playing')
    await press(p, 'Pause')
    await until('pauses', async () => !(await now(p)).playing)
    const stopped = (await now(p)).at
    await press(p, 'Play')
    await until('goes on from there', async () => { const s = await now(p); return s.playing && s.at > stopped && s.at < stopped + 3 })
    await press(p, 'Freeze')
    await until('jumps to another', async () => { const s = await now(p); return s.playing && s.at >= 36 && s.at < 39 })
    await press(p, 'Freeze')
    await until('and starts it over', async () => { const s = await now(p); return s.playing && s.at >= 36 && s.at < 37 })
  }
  await tap(p, 'Back')
  await until('leaving stops it', async () => !(await now(p)).playing)

  // Playwright's WebKit has no service workers.
  if (process.env.BROWSER !== 'webkit') {
    await ready(p)
    await down()
    await p.reload()
    await until('opens with the server gone', has(p, 'Uprising music'))
    await tap(p, 'Uprising music')
    await until('with the song', has(p, 'The big lift', 'Play'))
    await press(p, 'The big lift')
    await until('and plays', async () => { const s = await now(p); return s.playing && s.at >= 16.5 })
    await up()
  }

  song(`${n}b`, '18')
  await p.goto(`${p.site}/?show=music&piece=uprising`)
  pieces = 0
  await p.reload()
  await until('a new version is fetched', () => pieces === 3)
  await until('and kept', () => p.evaluate(v => new Promise(done => {
    const r = indexedDB.open('files', 1)
    r.onsuccess = () => { const g = r.result.transaction('files').objectStore('files').get('music-uprising'); g.onsuccess = () => { r.result.close(); done(g.result?.version === v) } }
  }), `${n}b`))
  pieces = 0
  await p.reload()
  await until('ready again', has(p, 'The big lift', 'Play'))
  await nap(500)
  check('without fetching it twice', pieces === 0, pieces)

  await signOut(p)
  await until('signing out', has(p, 'Sign in for the rehearsal music'))
  check('leaves no song behind', await p.evaluate(() => new Promise(done => {
    const r = indexedDB.open('files', 1)
    r.onupgradeneeded = () => done(true)
    r.onsuccess = () => { const g = r.result.transaction('files').objectStore('files').count(); g.onsuccess = () => done(g.result === 0) }
  })))

  const old = await person('dance', OLD, '/?show=music&piece=roller-disco')
  await until("a piece with no song says so", has(old, "hasn't added this piece's song"))
  // Those who lead a piece.
  sql(`INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test'), ('roller-disco', '${LEE}', 'test')`)
  check('a dancer has nothing to change', !(await tree(old)).includes('Add the song'))
  for (const [method, path, body] of [['PUT', 'uprising', { cues: [] }], ['PUT', 'uprising/song/x?from=0', 'x'], ['POST', 'uprising/song/x', { name: 'a.mp3', kind: 'audio/mpeg', size: 1 }]]) {
    const got = (await old.api(method, `/api/dance/music/${path}`, body)).status()
    check(`nor a way to ${method} ${path}`, got === 403, got)
  }
  const lee = await person('dance', LEE, '/?show=music&piece=uprising')
  await watch(lee)
  await lee.reload()
  await until('a leader can edit', has(lee, 'Edit cues'))
  await tap(lee, 'Edit cues')
  await until('the cues', has(lee, 'Mark here', '0:20.5', 'Lead-in: One eight', '120 beats'))
  await tap(lee, '+1 beat')
  await until('a beat later', () => sheet('uprising').cues[0].at === 2.5)
  await tap(lee, 'Ahead 8')
  await tap(lee, 'Ahead 8')
  await until('jumps ahead, not playing', async () => { const s = await now(lee); return !s.playing && s.at === 8 })
  await tap(lee, 'Mark here')
  await until('marks a cue there, in order', () => { const c = sheet('uprising').cues[1]; return c.name === 'Cue 4' && c.at === 8 })
  await shot(lee, 'dance-music-marking')
  // Halfway along the song.
  const track = await lee.evaluate(() => { const { x, width, bottom } = document.getElementById('surface').getBoundingClientRect(); return { x: x + width / 2, y: bottom - 78 } })
  await lee.mouse.click(track.x, track.y)
  await until('a tap along the song goes there', async () => { const s = await now(lee); return s.at > 29 && s.at < 31 })
  await tap(lee, 'Lead-in: One eight')
  await lee.click('dialog >> text=Half an eight')
  await until('a shorter lead-in', () => sheet('uprising').leadIn === 4)
  // The second one's, which is the new cue.
  await lee.evaluate(() => [...document.querySelectorAll('#access *')].filter(e => !e.children.length && ((e.getAttribute('aria-label') ?? '') + e.textContent).trim().startsWith('Edit'))[1].click())
  await lee.fill('dialog input', 'Circle')
  await lee.click('dialog [value=ok]')
  await until('and a name', () => sheet('uprising').cues[1].name === 'Circle')
  check('the tempo stays the song’s', sheet('uprising').bpm === 120)
  await tap(lee, 'Done')
  await until('done', has(lee, 'Circle', 'Edit cues'))

  // Once the beat is measured, a leader checks the counts against the song and moves the 1 for everyone.
  sql(`UPDATE dance.cue_sheets SET body = jsonb_set(body, '{firstBeat}', '0.25') WHERE piece = 'uprising'`)
  await lee.reload()
  await until('the counts to check', has(lee, 'Check the counts', 'Before the first count'))
  await tap(lee, '1 a beat later')
  await until('the 1 a beat later, for everyone', () => sheet('uprising').firstBeat === .75)
  await tap(lee, 'Edit cues')
  await tap(lee, 'Ahead 8')
  await tap(lee, 'Ahead 8')
  await until('counted from there', has(lee, 'Count 7 of the 2nd 8'))
  await shot(lee, 'dance-music-counts')
  await tap(lee, '1 a beat earlier')
  await until('and back', async () => sheet('uprising').firstBeat === .25 && await has(lee, 'Count 8 of the 2nd 8')())
  check('the cues stay', sheet('uprising').cues.length === 4)
  await tap(lee, 'Done')

  sql(`UPDATE dance.cue_sheets SET body = body || '{"cues":[{"id":"a","at":0,"name":"Intro"},{"id":"b","at":12,"name":"Finale"}],"speeds":[{"at":12,"bpm":100,"firstBeat":12.3}]}'::jsonb WHERE piece='uprising'`)
  await lee.reload()
  await until('the leader sees which song', has(lee, 'For everyone, in Intro'))
  await tap(lee, 'Edit cues')
  for (let i = 0; i < 3; i++) await tap(lee, 'Ahead 8')
  await until('the new song counts in', has(lee, 'For everyone, in Finale', 'Count 8, into the 1st 8'))
  check('no medley tempo numbers', !(await tree(lee)).includes('beats a minute'))
  await tap(lee, '1 a beat later')
  await until('only the second song moves', () => sheet('uprising').speeds[0].firstBeat === 12.9 && sheet('uprising').firstBeat === .25)

  await lee.goto(`${lee.site}/?show=music&piece=roller-disco`)
  const send = async (name, buffer) => {
    await tap(lee, name)
    await lee.setInputFiles('dialog input[type=file]', { name: 'Ticks.wav', mimeType: 'audio/wav', buffer })
    await lee.click('dialog [value=ok]')
  }
  await until('a piece with no song', has(lee, 'Add the song'))
  await send('Add the song', Buffer.alloc(9_900_000))
  await until('one too big is turned down', has(lee, 'over 9.8 MB'))
  const file = ticks()
  let finished
  const finishing = r => { if (r.method() === 'POST' && /\/song\/[^/?]+$/.test(r.url())) finished = { path: new URL(r.url()).pathname, body: r.postDataJSON() } }
  lee.on('request', finishing)
  await send('Add the song', file)
  await until('a song is sent, and opens', has(lee, 'Edit cues', 'Play'))
  lee.off('request', finishing)
  const kept = () => sql(`SELECT version || ' ' || size || ' ' || name || ' ' || uploaded_at FROM dance.piece_songs WHERE piece = 'roller-disco'`)
  check('whole', kept().startsWith(`${require('crypto').createHash('sha256').update(file).digest('hex').slice(0, 16)} ${file.length} Ticks.wav `))
  check('with nothing left over', sql("SELECT count(*) FROM dance.piece_songs WHERE piece LIKE 'upload:%'") === '0')
  const once = kept()
  check('finishing it again finishes nothing', finished && (await lee.api('POST', finished.path, finished.body)).status() === 409 && kept() === once, finished)
  const beats = sheet('roller-disco')
  // Any beat will do for the first.
  check('and its tempo measured', Math.abs(beats.bpm - 100) < 0.05 && Math.abs((beats.firstBeat + 0.25) % 0.6) < 0.03, beats)
  await until('which dancers get', async () => { await old.reload(); await nap(300); return (await tree(old)).includes('Play') })
  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM dance.piece_songs WHERE uploaded_by IN ('test', '${LEE}'); DELETE FROM dance.cue_sheets WHERE updated_by IN ('test', '${LEE}'); DELETE FROM dance.piece_leaders WHERE email = '${LEE}'; DELETE FROM dance.dancers_seen WHERE email LIKE '%@${at}'`)
})
