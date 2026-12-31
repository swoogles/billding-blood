// A leader marking the music: a cue renamed and one removed, for everyone, and the count the song is on said as they move
// through it, so they can check each 1 lands where they hear it. The song is a made-up buzz.
const { HOME, has, words, press } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), LEE = `lee@${n}.example.com`
const sheet = () => JSON.parse(sql("SELECT body FROM dance.cue_sheets WHERE piece = 'uprising'") || '{}')

// Half a minute of a buzz, as a WAV, made by the database.
const RATE = 22050, SIZE = RATE * 2 * 30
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
  if (sql("SELECT count(*) FROM dance.piece_songs WHERE uploaded_by <> 'test'") !== '0') throw Error('this database has a real song in it')
  song()
  // 120 a minute with the first 1 a second in: two beats to count in.
  sql(`INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '{"cues":[{"id":"a","name":"Walk on","at":2},{"id":"b","name":"The big lift","at":12}],"bpm":120,"firstBeat":1,"leadIn":8}', 'test')
      ON CONFLICT (piece) DO UPDATE SET body = excluded.body`)

  const lee = await person('dance', LEE, `${HOME}?show=music&piece=uprising`)
  await until('a leader can edit', has(lee, 'Edit cues', 'The big lift'), LONG)
  const counts = () => lee.locator('.card', { hasText: 'Check the counts' }).innerText()
  await until('the counts, before the first 1', async () => /Before the first count/.test(await counts()))
  await press(lee, 'Edit cues')
  await until('the cues to mark', has(lee, 'Mark here'))

  // Each Ahead 8 is four seconds on: at 0:04, six beats after the 1, and the same count of the next eight at 0:08.
  await press(lee, 'Ahead 8')
  await until('count 7 of the 1st 8', async () => /Count 7 of the 1st 8/.test(await counts()))
  await press(lee, 'Ahead 8')
  await until('count 7 of the 2nd 8', async () => /Count 7 of the 2nd 8/.test(await counts()))
  await press(lee, 'Back 8')
  await until('and back', async () => /Count 7 of the 1st 8/.test(await counts()))
  await shot(lee, 'dance-music-counts')

  // A cue renamed, for everyone.
  const card = name => lee.locator('.card', { hasText: name })
  await card('The big lift').getByRole('button', { name: 'Edit', exact: true }).click()
  const form = lee.locator('#form[open]')
  await form.getByText('Cue at 0:12').waitFor()
  await form.getByLabel('Name').fill('The lift')
  await form.locator('[value=ok]').click()
  await until('renamed for everyone', () => sheet().cues.map(c => c.name).join() === 'Walk on,The lift')
  check('where it was', sheet().cues[1].at === 12)
  await until('on the page', has(lee, 'The lift'))

  // Left empty, the name stays as it was.
  await card('Walk on').getByRole('button', { name: 'Edit', exact: true }).click()
  await form.getByLabel('Name').fill('  ')
  await form.locator('[value=ok]').click()
  await form.waitFor({ state: 'hidden' })
  check('an empty name keeps the old one', sheet().cues[0].name === 'Walk on', sheet().cues)

  // And one removed.
  await card('Walk on').getByRole('button', { name: 'Edit', exact: true }).click()
  await form.locator('[value=extra]').click()
  await until('removed for everyone', () => sheet().cues.map(c => c.name).join() === 'The lift')
  await press(lee, 'Done')
  await until('the list has only the one', async () => { const w = await words(lee); return w.includes('The lift') && !w.includes('Walk on') })
  sql(`DELETE FROM dance.piece_songs WHERE uploaded_by = 'test'; DELETE FROM dance.cue_sheets WHERE updated_by IN ('test', '${LEE}');
    DELETE FROM dance.piece_leaders WHERE email = '${LEE}'`)
})
