// web/tempo.js on made-up songs: a medley's changes of speed are found at its key spots, at each song's own tempo; key
// spots where the speed doesn't change, and a song that holds one speed, aren't split. `node e2e/tempo_speeds.mjs`
import { beatsIn } from '../web/tempo.js'

const RATE = 8000
let bad = 0
const check = (what, ok, got) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : JSON.stringify(got)) }

// A drum pattern: a kick on 1 and 3, a snare on 2 and 4, a hat on every half beat, with a little noise. Each part is
// `[seconds, bpm, first beat]`, laid end to end.
function song(parts) {
  const length = parts.reduce((s, [secs]) => s + secs, 0), out = new Float32Array(length * RATE)
  let seed = 7
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
  for (let i = 0; i < out.length; i++) out[i] = 0.02 * noise()
  const hit = (at, pitch, loud, fade) => {
    const start = Math.round(at * RATE)
    for (let j = 0; j < RATE / 4 && start + j < out.length; j++) out[start + j] += loud * Math.exp(-j / fade) * (pitch ? Math.sin(2 * Math.PI * pitch * j / RATE) : noise())
  }
  let from = 0
  for (const [secs, bpm, first] of parts) {
    const beat = 60 / bpm
    for (let k = 0, t = from + first; t < from + secs - 0.05; k++, t += beat / 2) {
      if (k % 2 === 0) hit(t, (k / 2) % 2 === 0 ? 60 : 0, (k / 2) % 2 === 0 ? 0.9 : 0.6, (k / 2) % 2 === 0 ? 900 : 300)
      hit(t, 0, 0.15, 40)
    }
    from += secs
  }
  return out
}

// Key spots at each change, a second or so off as a leader taps, and others within the songs.
const parts = song([[50, 94, 0.4], [60, 110, 0.2], [45, 86, 0.3]])
const medley = beatsIn(parts, RATE, [0, 22, 51, 78, 109.5, 130])
check('a medley has its changes of speed', medley?.speeds.length === 2, medley)
check('each song at its own tempo', Math.abs(medley.bpm - 94) < 0.5 && Math.abs(medley.speeds[0].bpm - 110) < 0.5 && Math.abs(medley.speeds[1].bpm - 86) < 0.5, medley)
check('each change at its key spot', medley.speeds[0].at === 51 && medley.speeds[1].at === 109.5, medley.speeds)
// The second song's beats are 50.2 + k * 60/110.
const off = (medley.speeds[0].firstBeat - 50.2) / (60 / 110)
check("its beats on the song's", Math.abs(off - Math.round(off)) < 0.1, medley.speeds[0])
check('the first song counted from its first beat', Math.abs(medley.firstBeat - 0.4) < 0.05 || Math.abs((medley.firstBeat - 0.4) / (60 / 94) % 1) < 0.1, medley)

const steady = beatsIn(song([[150, 128, 0.3]]), RATE, [0, 20, 45, 70, 100, 125])
check('one speed is one song, key spots and all', steady?.speeds.length === 0 && Math.abs(steady.bpm - 128) < 0.5, steady)
const fresh = beatsIn(parts, RATE)
check('a new upload without key spots finds both changes', fresh.speeds.length === 2 &&
  Math.abs(fresh.speeds[0].at - 50) <= 4 && Math.abs(fresh.speeds[1].at - 110) <= 4, fresh)

console.log(bad ? `${bad} FAILED` : 'all good')
process.exit(bad ? 1 : 0)
