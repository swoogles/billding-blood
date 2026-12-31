// A leader's rehearsal music (once e2e/dance_music.cjs): marking a cue, the lead-in, moving the counts of one song of a medley
// for everyone, and sending a song, which has its tempo measured. A dancer can do none of it. The songs are made up here.
const { HOME, has, words, press } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, LEE = `lee@${at}`, OLD = `old@${at}`
const sheet = piece => JSON.parse(sql(`SELECT body FROM dance.cue_sheets WHERE piece = '${piece}'`) || '{}')

// A minute of a buzz, as a WAV of over 2 MB, made by the database.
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
// A minute of ticks, 100 to a minute with one at 0.35 seconds, as a WAV of over 2 MB.
function ticks() {
  const rate = 22050, all = Buffer.alloc(44 + rate * 2 * 60)
  all.write('RIFF', 0); all.writeUInt32LE(all.length - 8, 4); all.write('WAVEfmt ', 8); all.writeUInt32LE(16, 16)
  all.writeUInt16LE(1, 20); all.writeUInt16LE(1, 22); all.writeUInt32LE(rate, 24); all.writeUInt32LE(rate * 2, 28); all.writeUInt16LE(2, 32); all.writeUInt16LE(16, 34)
  all.write('data', 36); all.writeUInt32LE(all.length - 44, 40)
  for (let beat = 0.35; beat < 59; beat += 0.6) for (let i = 0; i < 900; i++) all.writeInt16LE(Math.round(20000 * Math.exp(-i / 200) * Math.sin(i / 3)), 44 + 2 * (Math.round(beat * rate) + i))
  return all
}

run(async person => {
  if (sql("SELECT count(*) FROM dance.piece_songs WHERE uploaded_by <> 'test'") !== '0') throw Error('this database has a real song in it')
  song()
  sql(`DELETE FROM dance.piece_songs WHERE piece = 'roller-disco';
    INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test'), ('roller-disco', '${LEE}', 'test');
    INSERT INTO dance.people (email, body) VALUES ('${OLD}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '{"cues":[{"id":"a","name":"Walk on","at":2},{"id":"b","name":"The big lift","at":20.5}],"bpm":120,"firstBeat":0,"leadIn":8}', 'test')
      ON CONFLICT (piece) DO UPDATE SET body = excluded.body`)

  const old = await person('dance', OLD, `${HOME}?show=music&piece=uprising`)
  await until('a dancer has the music', has(old, 'The big lift', 'Play'), LONG)
  check('and nothing to change in it', !/Edit cues|Add the song|Check the counts/.test(await words(old)))
  for (const [method, path, body] of [['PUT', 'uprising', { cues: [] }], ['POST', 'uprising/song/x', { name: 'a.mp3', kind: 'audio/mpeg', size: 1 }]]) {
    const got = (await old.api(method, `/api/dance/music/${path}`, body)).status()
    check(`nor may they ${method} ${path}`, got === 403, got)
  }

  const lee = await person('dance', LEE, `${HOME}?show=music&piece=uprising`)
  await until('a leader can edit', has(lee, 'Edit cues'), LONG)
  await press(lee, 'Edit cues')
  await until('the cues to mark', has(lee, 'Mark here', 'Lead-in: One eight'))
  await lee.getByRole('button', { name: '+1 beat' }).first().click()
  await until('a cue a beat later, for everyone', () => sheet('uprising').cues[0].at === 2.5)
  await press(lee, 'Ahead 8')
  await press(lee, 'Ahead 8')
  await press(lee, 'Mark here')
  await until('a cue marked there, in order', () => { const c = sheet('uprising').cues; return c.length === 3 && c[1].at === 8 })
  await shot(lee, 'dance-music-marking')
  await lee.getByRole('button', { name: /^Lead-in:/ }).click()
  await lee.locator('#form[open]').getByText('Half an eight').click()
  await until('a shorter lead-in', () => sheet('uprising').leadIn === 4)
  await press(lee, 'Done')

  // A medley: moving the 1 while the second song plays moves only that song's counts.
  sql(`UPDATE dance.cue_sheets SET body = body || '{"cues":[{"id":"a","at":0,"name":"Intro"},{"id":"b","at":12,"name":"Finale"}],"firstBeat":0.25,"speeds":[{"at":12,"bpm":100,"firstBeat":12.3}]}'::jsonb WHERE piece = 'uprising'`)
  await lee.reload()
  await until('the counts to check, for the first song', has(lee, 'Check the counts', 'For everyone, in Intro'), LONG)
  await press(lee, 'Edit cues')
  for (let i = 0; i < 3; i++) await press(lee, 'Ahead 8')
  await until('the second song counts in', has(lee, 'For everyone, in Finale', 'Count 8, into the 1st 8'))
  await press(lee, '1 a beat later')
  await until('only the second song moves', () => sheet('uprising').speeds[0].firstBeat === 12.9 && sheet('uprising').firstBeat === .25)
  await shot(lee, 'dance-music-medley')
  await press(lee, 'Done')

  // Sending a song, through the page: one too big is turned down, and a whole one is kept and measured.
  await lee.goto(`${lee.site}${HOME}?show=music&piece=roller-disco`)
  const send = async buffer => {
    await press(lee, 'Add the song')
    await lee.setInputFiles('#form input[type=file]', { name: 'Ticks.wav', mimeType: 'audio/wav', buffer })
    await lee.click('#form [value=ok]')
  }
  await until('a piece with no song', has(lee, 'Add the song'), LONG)
  await send(Buffer.alloc(9_900_000))
  await until('one too big is turned down', has(lee, 'over 9.8 MB'))
  const file = ticks()
  await send(file)
  await until('a song is sent, and opens', has(lee, 'Edit cues', 'Play'), LONG)
  const got = sql(`SELECT version || ' ' || size || ' ' || name FROM dance.piece_songs WHERE piece = 'roller-disco'`)
  check('all of it', got === `${require('crypto').createHash('sha256').update(file).digest('hex').slice(0, 16)} ${file.length} Ticks.wav`, got)
  const beats = sheet('roller-disco')
  check('and its tempo measured', Math.abs(beats.bpm - 100) < 0.05 && Math.abs((beats.firstBeat + 0.25) % 0.6) < 0.03, beats)
  sql(`DELETE FROM dance.piece_songs WHERE uploaded_by IN ('test', '${LEE}'); DELETE FROM dance.cue_sheets WHERE updated_by IN ('test', '${LEE}');
    DELETE FROM dance.piece_leaders WHERE email = '${LEE}'`)
})
