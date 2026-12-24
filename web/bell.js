// A bell that can be heard across a kitchen. It's a sound file, made here, as a tablet plays those at its media volume and even
// when it's set to silent. Browsers only let a page ring once a touch has played something, so starting a timer dings: that
// asks, and shows how loud it will be.
import { report } from './trouble.js'

const RATE = 22050

// `notes` as [when, pitch, how long, how loud], in a file `long` seconds long.
function wav(notes, long) {
  const n = Math.round(long * RATE), data = new DataView(new ArrayBuffer(44 + 2 * n)), mix = new Float32Array(n)
  for (const [at, pitch, last, loud] of notes) {
    for (let i = 0; i < last * RATE; i++) {
      const t = i / RATE, w = 2 * Math.PI * pitch * t, k = Math.round(at * RATE) + i
      // The higher parts carry over a fan, and through a small speaker.
      if (k < n) mix[k] += loud * Math.min(1, t / 0.004) * Math.exp(-5 * t / last) * (Math.sin(w) + 0.6 * Math.sin(2 * w) + 0.35 * Math.sin(3 * w)) / 1.5
    }
  }
  const word = (at, text) => [...text].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)))
  word(0, 'RIFF'); data.setUint32(4, 36 + 2 * n, true); word(8, 'WAVEfmt '); data.setUint32(16, 16, true)
  data.setUint16(20, 1, true); data.setUint16(22, 1, true); data.setUint32(24, RATE, true); data.setUint32(28, 2 * RATE, true)
  data.setUint16(32, 2, true); data.setUint16(34, 16, true); word(36, 'data'); data.setUint32(40, 2 * n, true)
  mix.forEach((x, i) => data.setInt16(44 + 2 * i, 32767 * Math.max(-1, Math.min(1, x)), true))
  return URL.createObjectURL(new Blob([data.buffer], { type: 'audio/wav' }))
}
const SOUNDS = {
  ring: () => wav([0, 0.2, 0.4, 0.6].map((at, i) => [at, i % 2 ? 1319 : 988, 0.5, 0.95]), 1.5),
  ding: () => wav([[0, 1319, 0.6, 0.6]], 0.7),
  nothing: () => wav([], 0.1),
}

// `changed` runs when it may, or may no longer, be heard.
export function bell(changed) {
  const made = {}
  let el = null, can = false, ringing = 0, owed = '', told = false

  async function play(name) {
    el ??= new Audio()
    el.src = made[name] ??= SOUNDS[name]()
    el.loop = name === 'ring'
    try {
      await el.play()
      can = true
      owed = ''
    } catch (err) {
      if (err.name === 'AbortError') return // something else was played meanwhile
      can = false
      owed = name === 'ring' ? '' : name
      // Before the first touch, a no is expected.
      if (!told && (name === 'ring' || err.name !== 'NotAllowedError')) { told = true; report('timer-sound', err) }
    }
    changed()
  }
  const again = () => {
    navigator.vibrate?.([200, 100, 200])
    if (el?.paused !== false) play('ring') // turned down, or something else took over
  }
  const session = type => { if (navigator.audioSession) navigator.audioSession.type = type }
  return {
    ding() { if (!ringing) play('ding') },
    // Any touch, while there's a timer.
    touched() { if (ringing) { if (el?.paused !== false) play('ring') } else if (!can) play(owed || 'nothing') },
    canRing: () => can,
    ring(on) {
      if (on === !!ringing) return
      clearInterval(ringing)
      ringing = 0
      session(on ? 'playback' : 'auto')
      if (on) { play('ring'); navigator.vibrate?.([200, 100, 200]); ringing = setInterval(again, 1500) }
      else { el?.pause(); navigator.vibrate?.(0) }
    },
  }
}
