// Move the Butte's videos being made by this server: a recording waiting in the bucket comes back shrunk, with the piece's
// song over it, lined up. One the server was making when it stopped is made when it starts again; one that isn't a video
// says so. Needs ffmpeg and ffprobe.
const { held, run, down, up, stop, sql, check, until, serverErrors, LONG, PORT } = require('./harness.cjs')
const { execFileSync } = require('child_process')
const fs = require('fs'), os = require('os'), path = require('path')

const n = String(Date.now()).slice(-6), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dance-making-'))
const GOOD = `0000${n}-0000-4000-8000-000000000001`, BROKEN = `0000${n}-0000-4000-8000-000000000002`
const key = id => `local/dance/videos/${id}/original`

// 16 seconds of drum hits at irregular times, each a pitch of its own: a song with nobody's music in it.
function song() {
  const rate = 8000, samples = new Float64Array(rate * 16)
  let seed = 1
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let at = 0; at < 15.7; at += 0.15 + 0.45 * next()) {
    const pitch = 150 + 1500 * next(), start = Math.round(at * rate)
    for (let j = 0; j < 2000; j++) samples[start + j] += 0.6 * Math.exp(-j / 400) * Math.sin(2 * Math.PI * pitch * j / rate)
  }
  const all = Buffer.alloc(44 + 2 * samples.length)
  all.write('RIFF', 0); all.writeUInt32LE(all.length - 8, 4); all.write('WAVEfmt ', 8); all.writeUInt32LE(16, 16)
  all.writeUInt16LE(1, 20); all.writeUInt16LE(1, 22); all.writeUInt32LE(rate, 24); all.writeUInt32LE(rate * 2, 28); all.writeUInt16LE(2, 32); all.writeUInt16LE(16, 34)
  all.write('data', 36); all.writeUInt32LE(2 * samples.length, 40)
  samples.forEach((v, i) => all.writeInt16LE(Math.round(20000 * Math.max(-1, Math.min(1, v))), 44 + 2 * i))
  return all
}

// A phone held upright, 8 seconds of the song from 5 seconds in, quieter, under hiss.
function recording(songFile) {
  const out = path.join(dir, 'recording.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=1080x1920:rate=30', '-i', songFile,
    '-filter_complex', '[1:a]atrim=start=5:duration=8,asetpts=PTS-STARTPTS,volume=0.5[m];anoisesrc=a=0.05:d=8:r=8000[h];[m][h]amix=inputs=2:duration=first[a]',
    '-map', '0:v', '-map', '[a]', '-t', '8', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', out])
  return fs.readFileSync(out)
}

const probe = bytes => {
  const file = path.join(dir, 'made')
  fs.writeFileSync(file, bytes)
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file], { encoding: 'utf8' }))
}

const row = id => sql(`SELECT state, coalesce(song_offset::text, '-'), size, coalesce(file_key, '-'), coalesce(poster_key, '-'), note, matcher FROM dance.videos WHERE id = '${id}'`).split('|')

run(async () => {
  if (sql("SELECT count(*) FROM dance.piece_songs WHERE uploaded_by <> 'test'") !== '0') throw Error('this database has a real song in it')
  const wav = song(), songFile = path.join(dir, 'song.wav')
  fs.writeFileSync(songFile, wav)
  sql(`INSERT INTO dance.piece_songs (piece, name, content_type, version, size, bytes, uploaded_by)
    VALUES ('uprising', 'Drums', 'audio/wav', '${n}', ${wav.length}, decode('${wav.toString('hex')}', 'hex'), 'test')
    ON CONFLICT (piece) DO UPDATE SET version = excluded.version, bytes = excluded.bytes, size = excluded.size`)
  held.set(key(GOOD), { type: 'video/mp4', bytes: recording(songFile) })
  held.set(key(BROKEN), { type: 'video/mp4', bytes: Buffer.from('not a video at all') })
  // The good one as if the server stopped while making it.
  sql(`INSERT INTO dance.videos (id, piece, title, original_key, state, added_by) VALUES
    ('${GOOD}', 'uprising', 'Drums ${n}', '${key(GOOD)}', 'making', 'test'), ('${BROKEN}', 'uprising', 'Broken ${n}', '${key(BROKEN)}', 'processing', 'test')`)

  // An ffmpeg that takes its time, so pages can be asked for while it works.
  const bin = path.join(dir, 'bin'), real = name => execFileSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).trim()
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(bin, 'ffmpeg'), `#!/bin/sh\nsleep 1\nexec ${real('ffmpeg')} "$@"\n`, { mode: 0o755 })
  fs.symlinkSync(real('ffprobe'), path.join(bin, 'ffprobe'))
  await down()
  await up({ FFMPEG: path.join(bin, 'ffmpeg') })
  let slowest = 0
  while (row(GOOD)[0] !== 'ready' && slowest < 60_000) {
    const began = Date.now()
    await fetch(`http://127.0.0.1:${PORT}/__health`)
    slowest = Math.max(slowest, Date.now() - began)
    await new Promise(r => setTimeout(r, 100))
  }
  check('pages answer while it works', slowest < 500, slowest)
  await until('the one being made when it stopped is made', () => row(GOOD)[0] === 'ready', 60_000)
  const [, offset, size, fileKey, posterKey, note, matcher] = row(GOOD)
  check('the song found where the recording joins it', Math.abs(Number(offset) - 5) < 0.05, offset)
  check('by this matcher', matcher === '2', matcher)
  check('nothing to say', note === '', note)
  check('kept where the Scala app kept them', fileKey.startsWith(`local/dance/videos/${GOOD}/video-`) && posterKey.startsWith(`local/dance/videos/${GOOD}/poster-`), [fileKey, posterKey])
  const video = held.get(fileKey), poster = held.get(posterKey)
  check('as a video and a picture', video?.type === 'video/mp4' && poster?.type === 'image/jpeg', [video?.type, poster?.type])
  check('its size', video?.bytes.length === Number(size), [video?.bytes.length, size])
  const made = probe(video.bytes), picture = made.streams.find(s => s.codec_type === 'video')
  check('upright, 720 across', picture.width === 720 && picture.height === 1280, picture)
  check('as long as the recording, sound and all', Math.abs(Number(made.format.duration) - 8) < 0.2 && made.streams.some(s => s.codec_type === 'audio'), made.format)

  await until("one that isn't a video says so", () => row(BROKEN)[0] === 'failed', LONG * 3)
  check('to upload it again', row(BROKEN)[5].includes('upload it again'), row(BROKEN)[5])
  check('and the log says why', serverErrors().some(l => l.includes('dance-video-make') && l.includes(BROKEN)), serverErrors())
  check('no links in the log', !serverErrors().some(l => l.includes('X-Amz-Signature')), serverErrors())
  const ended = await stop()
  check('stops as Fly stops it', ended === 0, ended)
  sql(`DELETE FROM dance.videos WHERE id IN ('${GOOD}', '${BROKEN}')`)
  fs.rmSync(dir, { recursive: true, force: true })
}, 120_000)
