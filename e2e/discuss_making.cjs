// DistributedDiscussion's recordings cleaned up by this server, as the Scala app's server cleans them: a turn that's 'waiting' comes
// back from the bucket as an MP3 with the noise and dead air gone, the episode so far is all of them joined, and the turn is 'ready'.
// One that was being cleaned up when the server stopped is cleaned up when it starts again; one that can't be read stands as
// recorded ('raw'); one the bucket wouldn't take waits and is tried again. While one is taken it's 'making', which the Scala app leaves
// alone. Needs ffmpeg and ffprobe.
const { held, hold, run, down, up, stop, sql, check, until, serverErrors, LONG } = require('./harness.cjs')
const { execFileSync } = require('child_process')
const fs = require('fs'), os = require('os'), path = require('path')

const n = String(Date.now()).slice(-6), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'discuss-making-'))
const id = k => `00${n}-0000-4000-8000-0000000000${k}`
const TALK = id('10'), ANA = id('11'), BEFORE = id('21'), CRASHED = id('22'), PHONE = id('23'), QUIET = id('24'), BROKEN = id('25'), GONE = id('26'), LATE = id('27')
const raw = (turn, ending) => `local/discuss/${TALK}/${turn}.${ending}`
const kept = turn => `local/discuss/${TALK}/processed/${turn}.mp3`
const DRAFT = `local/discuss/${TALK}/episode_draft.mp3`

// A tone and a little hiss, in whatever a browser records as; or nothing at all.
function sound(name, seconds, codec, silent = false) {
  const out = path.join(dir, name)
  const source = silent ? 'anullsrc=r=16000:cl=mono' : 'sine=frequency=300:sample_rate=16000'
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', source, '-t', String(seconds), '-af', silent ? 'anull' : 'volume=0.6', '-c:a', codec, out])
  return fs.readFileSync(out)
}
const length = bytes => {
  const file = path.join(dir, 'probe')
  fs.writeFileSync(file, bytes)
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }))
}
const row = turn => sql(`SELECT state, duration_seconds FROM distributed_discussion.segments WHERE id = '${turn}'`).split('|')
const put = (turn, key, bytes, type) => held.set(key, { type, bytes })

run(async () => {
  if (sql("SELECT count(*) FROM distributed_discussion.segments WHERE state IN ('waiting', 'making')") !== '0') throw Error('this database has turns waiting')
  sql(`INSERT INTO distributed_discussion.participants (id, email) VALUES ('${ANA}', 'ana-${n}@example.com')`)
  sql(`INSERT INTO distributed_discussion.discussions (id, topic, creator_id) VALUES ('${TALK}', 'Cleaning ${n}', '${ANA}')`)
  sql(`INSERT INTO distributed_discussion.discussion_participants (discussion_id, participant_id) VALUES ('${TALK}', '${ANA}')`)

  // One the Scala app cleaned up before (30 seconds ago, 99 long as far as anyone knows), then the ones waiting, and one that was being cleaned up when it stopped.
  const earlier = sound('earlier.mp3', 3, 'libmp3lame')
  put(BEFORE, kept(BEFORE), earlier, 'audio/mpeg')
  const turns = [
    [CRASHED, 'webm', sound('crashed.webm', 4, 'libopus'), 'audio/webm', 'making'],
    [PHONE, 'mp4', sound('phone.mp4', 2, 'aac'), 'audio/mp4', 'waiting'],
    [QUIET, 'webm', sound('quiet.webm', 2, 'libopus', true), 'audio/webm', 'waiting'],
    [BROKEN, 'webm', Buffer.from('not a recording at all'), 'audio/webm', 'waiting'],
    [GONE, 'webm', null, 'audio/webm', 'waiting'],
  ]
  sql(`INSERT INTO distributed_discussion.segments (id, discussion_id, participant_id, duration_seconds, storage_key, state, created_at)
    VALUES ('${BEFORE}', '${TALK}', '${ANA}', 99, '${TALK}/${BEFORE}.webm', 'ready', now() - interval '60 seconds')`)
  turns.forEach(([turn, ending, bytes, type, state], i) => {
    if (bytes) put(turn, raw(turn, ending), bytes, type)
    sql(`INSERT INTO distributed_discussion.segments (id, discussion_id, participant_id, duration_seconds, storage_key, state, created_at)
      VALUES ('${turn}', '${TALK}', '${ANA}', 99, '${TALK}/${turn}.${ending}', '${state}', now() - interval '${50 - i} seconds')`)
  })

  // An ffmpeg that takes its time, so a turn can be seen being cleaned up.
  const bin = path.join(dir, 'bin'), real = name => execFileSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).trim()
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(bin, 'ffmpeg'), `#!/bin/sh\nsleep 1\nexec ${real('ffmpeg')} "$@"\n`, { mode: 0o755 })
  fs.symlinkSync(real('ffprobe'), path.join(bin, 'ffprobe'))
  await down()
  await up({ FFMPEG: path.join(bin, 'ffmpeg'), DISCUSS_MAKING: 'on' })

  // While one is taken, the Scala app's own question (which are waiting?) doesn't find it.
  let seen = false
  while (!seen && row(PHONE)[0] !== 'ready') {
    const taken = sql(`SELECT id FROM distributed_discussion.segments WHERE state = 'making' ORDER BY created_at LIMIT 1`)
    if (taken) seen = sql(`SELECT count(*) FROM distributed_discussion.segments WHERE state = 'waiting' AND id = '${taken}'`) === '0'
    await new Promise(r => setTimeout(r, 50))
  }
  check('one being cleaned up is taken, so the Scala app leaves it', seen)
  await until('all of them settled', () => sql(`SELECT count(*) FROM distributed_discussion.segments WHERE state IN ('waiting', 'making')`) === '0', LONG * 6)

  check('the one cut off when the server stopped is cleaned up', row(CRASHED)[0] === 'ready', row(CRASHED))
  check('and one from a phone', row(PHONE)[0] === 'ready', row(PHONE))
  check('silence stands as recorded', row(QUIET)[0] === 'raw' && row(QUIET)[1] === '99', row(QUIET))
  check('so does what is no recording', row(BROKEN)[0] === 'raw' && row(BROKEN)[1] === '99', row(BROKEN))
  check('and one that is not in the bucket', row(GONE)[0] === 'raw', row(GONE))
  check('the one the Scala app cleaned up is as it was', row(BEFORE)[0] === 'ready' && row(BEFORE)[1] === '99', row(BEFORE))

  const mp3s = [CRASHED, PHONE].map(t => held.get(kept(t)))
  check('cleaned up is an MP3', mp3s.every(m => m?.type === 'audio/mpeg' && m.bytes.length > 1000), mp3s.map(m => m?.type))
  for (const t of [CRASHED, PHONE]) {
    check('its length is what is left', Math.abs(Number(row(t)[1]) - length(held.get(kept(t)).bytes)) < 0.15 && Number(row(t)[1]) < 10, [row(t), length(held.get(kept(t)).bytes)])
  }
  check('nothing is kept of the three that stand as recorded', [QUIET, BROKEN, GONE].every(t => !held.has(kept(t))))

  const episode = held.get(DRAFT)
  const parts = length(earlier) + Number(row(CRASHED)[1]) + Number(row(PHONE)[1])
  check('the episode is a joined MP3', episode?.type === 'audio/mpeg', episode?.type)
  check('of every turn that is ready, in all', Math.abs(length(episode.bytes) - parts) < 0.5, [length(episode.bytes), parts])

  // The bucket drops the first thing sent: the turn waits, and is cleaned up the next time round.
  put(LATE, raw(LATE, 'webm'), sound('late.webm', 2, 'libopus'), 'audio/webm')
  hold.refuse = 1
  sql(`INSERT INTO distributed_discussion.segments (id, discussion_id, participant_id, duration_seconds, storage_key, state)
    VALUES ('${LATE}', '${TALK}', '${ANA}', 99, '${TALK}/${LATE}.webm', 'waiting')`)
  await until('one the bucket would not take says so', () => serverErrors().some(l => l.includes('discuss-clean') && l.includes(LATE)), LONG * 3)
  await until('and is cleaned up when tried again', () => row(LATE)[0] === 'ready', LONG * 6)
  check('with the episode joined again', length(held.get(DRAFT).bytes) > length(episode.bytes) + 1, [length(held.get(DRAFT).bytes), length(episode.bytes)])
  check('and the log never has a link in it', !serverErrors().some(l => l.includes('X-Amz-Signature')), serverErrors())

  const ended = await stop()
  check('stops as Fly stops it', ended === 0, ended)
  sql(`DELETE FROM distributed_discussion.segments WHERE discussion_id = '${TALK}'`)
  sql(`DELETE FROM distributed_discussion.discussion_participants WHERE discussion_id = '${TALK}'`)
  sql(`DELETE FROM distributed_discussion.discussions WHERE id = '${TALK}'`)
  sql(`DELETE FROM distributed_discussion.participants WHERE id = '${ANA}'`)
  fs.rmSync(dir, { recursive: true, force: true })
}, 180_000)
