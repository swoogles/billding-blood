// Move the Butte's rehearsal music in a browser: the song comes once, plays from a cue's lead-in, and plays with no signal.
const { run, down, up, sql, check, until, tree, tap, shot, ready, signOut, nap, serverErrors } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, OLD = `old@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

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

  const out = await person('dance', '', '/?show=music&piece=uprising')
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
  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM dance.piece_songs WHERE uploaded_by = 'test'; DELETE FROM dance.cue_sheets WHERE updated_by = 'test'; DELETE FROM dance.dancers_seen WHERE email LIKE '%@${at}'`)
})
