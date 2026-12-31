// Vault's clips, cut by this server's ffmpeg from a video in the bucket: exactly the part asked for, between key
// frames, the right way up, with its sound, as an item of its own beside the moment it came from. The source is only
// read. One the server was cutting when it stopped is cut when it starts; one from nothing, or from what isn't a video,
// fails and leaves nothing behind. Needs ffmpeg and ffprobe.
const { held, hold, run, down, up, sql, check, until, serverErrors, LONG } = require('./harness.cjs')
const { execFileSync } = require('child_process')
const fs = require('fs'), os = require('os'), path = require('path')

const n = String(Date.now()).slice(-6), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-clips-'))
const id = k => `0000${n}-0000-4000-8000-00000000000${k}`
const [SOURCE, BROKEN, GOOD, AGAIN, NOTHING, NOT_VIDEO] = [1, 2, 3, 4, 5, 6].map(id)
const original = i => `local/vault/originals/${i}`
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args])

// Ten seconds of moving picture with a tone, filmed sideways and marked to be turned upright, a key frame every five.
function source() {
  const flat = path.join(dir, 'flat.mp4'), out = path.join(dir, 'source.mp4')
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
    '-t', '10', '-c:v', 'libx264', '-g', '150', '-keyint_min', '150', '-sc_threshold', '0', '-pix_fmt', 'yuv420p', '-c:a', 'aac', flat)
  ffmpeg('-display_rotation', '90', '-i', flat, '-c', 'copy', out)
  return fs.readFileSync(out)
}
const probe = bytes => {
  const file = path.join(dir, `probe-${Math.random()}`)
  fs.writeFileSync(file, bytes)
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height:stream_side_data=rotation', '-of', 'json', file], { encoding: 'utf8' }))
}
// A frame as raw grey pixels, upright, for comparing.
const frame = (bytes, at) => {
  const file = path.join(dir, `frame-${Math.random()}.mp4`)
  fs.writeFileSync(file, bytes)
  return execFileSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', 'scale=90:160', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])
}
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
const row = i => sql(`SELECT state, note, tries FROM vault.clips WHERE id = '${i}'`).split('|')

run(async () => {
  const bytes = source()
  held.set(original(SOURCE), { type: 'video/mp4', bytes })
  held.set(original(BROKEN), { type: 'video/mp4', bytes: Buffer.from('not a video at all') })
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, taken_at) VALUES
      ('${SOURCE}', 'video', 'video/mp4', ${bytes.length}, 'walk.mp4', 'ana@example.com', '2026-06-01T12:00:00Z'),
      ('${BROKEN}', 'video', 'video/mp4', 18, 'broken.mp4', 'ana@example.com', '2026-06-02T12:00:00Z');
    INSERT INTO vault.clips (id, source_id, start_ms, end_ms, name, made_by, state) VALUES
      ('${GOOD}', '${SOURCE}', 2300, 4800, 'The jump', 'bo@example.com', 'waiting'),
      ('${AGAIN}', '${SOURCE}', 6000, 7000, '', 'bo@example.com', 'making'),
      ('${NOTHING}', '${id(9)}', 0, 1000, '', 'bo@example.com', 'waiting'),
      ('${NOT_VIDEO}', '${BROKEN}', 0, 1000, '', 'bo@example.com', 'waiting')`)
  const ranges = hold.ranges
  await down()
  await up({ FFMPEG: execFileSync('sh', ['-c', 'command -v ffmpeg'], { encoding: 'utf8' }).trim() })
  await until('the clip is cut', () => row(GOOD)[0] === 'ready', LONG * 10)
  const item = sql(`SELECT kind, mime, name, added_by, clip_of, has_thumb, width, height, round(seconds::numeric, 2), taken_at = '2026-06-01T12:00:02.3Z'::timestamptz FROM vault.items WHERE id = '${GOOD}'`).split('|')
  check('an item of its own, added by whoever asked, from its source', item.slice(0, 6).join() === `video,video/mp4,The jump,bo@example.com,${SOURCE},t`, item)
  check('beside the moment it came from', item[9] === 't', item)
  const clip = held.get(original(GOOD))
  check('kept as a video, with a still', clip?.type === 'video/mp4' && held.get(`local/vault/thumbs/${GOOD}.jpg`)?.type === 'image/jpeg')
  const made = probe(clip.bytes), picture = made.streams.find(s => s.codec_type === 'video')
  check('as long as the part asked for', Math.abs(Number(made.format.duration) - 2.5) < 0.1 && Math.abs(Number(item[8]) - 2.5) < 0.1, made.format)
  check('with its sound', made.streams.some(s => s.codec_type === 'audio'))
  check('upright, as the source was to be shown, with nothing left to turn', picture.width === 360 && picture.height === 640 && item[6] === '360' && item[7] === '640' && !picture.side_data_list?.length, picture)
  const first = frame(clip.bytes, 0)
  const near = apart(first, frame(bytes, 2.3)), key = apart(first, frame(bytes, 2.0)), late = apart(first, frame(bytes, 2.6))
  check('starting exactly where asked, though no key frame is there', near < 3 && near < key / 3 && near < late / 3, { near, key, late })
  check('read from the bucket a part at a time', hold.ranges > ranges, hold.ranges)
  check('the source untouched', held.get(original(SOURCE)).bytes.equals(bytes))

  await until('one being cut when the server stopped is cut again', () => row(AGAIN)[0] === 'ready', LONG * 10)
  await until('one from nothing fails, saying so', () => row(NOTHING)[0] === 'failed', LONG * 5)
  await until("and one from what isn't a video", () => row(NOT_VIDEO)[0] === 'failed', LONG * 5)
  check('without trying again', row(NOTHING)[2] === '1' && row(NOT_VIDEO)[2] === '1' && row(NOT_VIDEO)[1].includes("couldn't be made"), [row(NOTHING), row(NOT_VIDEO)])
  check('leaving nothing behind', ![NOTHING, NOT_VIDEO].some(i => held.has(original(i)) || held.has(`local/vault/thumbs/${i}.jpg`)) &&
    sql(`SELECT count(*) FROM vault.items WHERE id IN ('${NOTHING}', '${NOT_VIDEO}')`) === '0')
  check('nor anything in its folder', ![GOOD, AGAIN, NOTHING, NOT_VIDEO].some(i => fs.existsSync(`/tmp/vault-clip-${i}`)))
  check('and the log says why, with no links', serverErrors().some(l => l.includes('vault-clip-cut') && l.includes(NOT_VIDEO)) && !serverErrors().some(l => l.includes('X-Amz-Signature')), serverErrors())
  sql(`DELETE FROM vault.clips WHERE made_by = 'bo@example.com'; DELETE FROM vault.items WHERE id IN ('${SOURCE}', '${BROKEN}', '${GOOD}', '${AGAIN}')`)
  fs.rmSync(dir, { recursive: true, force: true })
}, 180_000)
