// A dancer's rehearsal music (once e2e/dance_music.cjs): a cue plays from its lead-in, a new version of the song is fetched
// once and kept on the device, it plays with the server gone, and signing out leaves no song behind. The song is a buzz made
// by the database.
const { HOME, has, press } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, down, up, shot, ready, signOut, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`
// A browser plays nothing it wasn't pressed to, and Playwright's WebKit can freeze waiting for the Mac to let it make a sound.
const PLAYS = process.env.BROWSER !== 'webkit'

// A minute of a buzz, as a WAV of over 2 MB: the server hands it over a megabyte at a time.
const RATE = 22050, SIZE = RATE * 2 * 60
function song(version) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + SIZE, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34)
  head.write('data', 36); head.writeUInt32LE(SIZE, 40)
  const wave = '0010'.repeat(50) + '0000'.repeat(50)
  sql(`INSERT INTO dance.piece_songs (piece, name, content_type, version, size, bytes, uploaded_by)
    VALUES ('uprising', 'Buzz', 'audio/wav', '${version}', ${44 + SIZE}, decode('${head.toString('hex')}', 'hex') || decode(repeat('${wave}', ${SIZE / 200}), 'hex'), 'test')
    ON CONFLICT (piece) DO UPDATE SET version = excluded.version, bytes = excluded.bytes, size = excluded.size`)
}
// The page's player isn't in the page, so it's caught as it's made.
const watch = p => p.addInitScript(() => {
  const Real = window.Audio
  window.Audio = function () { return window.player = new Real() }
})
const now = p => p.evaluate(() => ({ at: window.player?.currentTime ?? -1, playing: !!window.player && !window.player.paused }))
const cue = (p, name) => p.getByRole('button', { name: new RegExp(`^${name} ·`) }).click()
// What the device keeps of the song (web/files.js): its version, or how many songs there are.
const kept = (p, what) => p.evaluate(what => new Promise(done => {
  const r = indexedDB.open('files', 1)
  r.onupgradeneeded = () => done(what === 'count' ? 0 : null)
  r.onsuccess = () => {
    const store = r.result.transaction('files').objectStore('files')
    const g = what === 'count' ? store.count() : store.get(what)
    g.onsuccess = () => { r.result.close(); done(what === 'count' ? g.result : g.result?.version ?? null) }
  }
}), what)

run(async person => {
  if (sql("SELECT count(*) FROM dance.piece_songs WHERE uploaded_by <> 'test'") !== '0') throw Error('this database has a real song in it')
  song(`${n}a`)
  sql(`INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '{"cues":[{"id":"a","name":"Walk on","at":2},{"id":"b","name":"The big lift","at":20.5},{"id":"c","name":"Freeze","at":40}],"bpm":120,"firstBeat":0,"leadIn":8}', 'test')
      ON CONFLICT (piece) DO UPDATE SET body = excluded.body`)

  const out = await person('dance', '', `${HOME}?show=music&piece=uprising`)
  await until('a link to the music asks someone to sign in', has(out, 'Sign in to play the rehearsal music'))
  await out.close()

  const p = await person('dance', ANA, '/api/me')
  await watch(p)
  let pieces = 0
  p.on('request', r => { if (r.url().includes('/song?')) pieces++ })
  await p.goto(`${p.site}${HOME}?show=music&piece=uprising`)
  await until('the cues', has(p, 'Walk on', 'The big lift', 'Freeze', 'Play'), LONG)
  await ready(p)
  if (PLAYS) {
    await cue(p, 'The big lift')
    await until('a cue plays from its lead-in', async () => { const s = await now(p); return s.playing && s.at >= 16.5 && s.at < 19 })
    await press(p, 'Pause')
    await until('and pauses', async () => !(await now(p)).playing)
  }
  await shot(p, 'dance-music-dancer')

  // A new version is fetched once, and kept.
  song(`${n}b`)
  pieces = 0
  await p.reload()
  await until('a new version is fetched, in pieces', () => pieces === 3, LONG)
  await until('and kept on the device', async () => await kept(p, 'music-uprising') === `${n}b`)
  pieces = 0
  await p.reload()
  await until('ready again', has(p, 'The big lift', 'Play'), LONG)
  check('without fetching it again', pieces === 0, pieces)

  // With the server gone, the page and the song are the device's own.
  await down()
  await p.reload()
  await until('the music with the server gone', has(p, 'The big lift', 'Play'), LONG)
  check('not one piece of it asked for', pieces === 0, pieces)
  if (PLAYS) {
    await cue(p, 'Freeze')
    await until('and it plays', async () => { const s = await now(p); return s.playing && s.at >= 36 && s.at < 39 })
    await press(p, 'Pause')
  }
  await shot(p, 'dance-music-offline')
  await up()

  await signOut(p)
  await until('signed out', async () => (await p.request.get(`${p.site}/api/me`)).status() !== 200)
  await until('leaving no song behind', async () => await kept(p, 'count') === 0)
  sql(`DELETE FROM dance.piece_songs WHERE uploaded_by = 'test'; DELETE FROM dance.cue_sheets WHERE updated_by = 'test'`)
})
