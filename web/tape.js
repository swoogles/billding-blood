// Records from the microphone, for any page's adapter (Discuss's, for one).
import { awake } from './awake.js'

// What browsers record, best first. Older iPhones only do MP4.
const KINDS = ['audio/webm', 'audio/mp4']

export function tapes({ said }) {
  let state = '', stream = null, recorder = null, kind = '', began = 0, length = 0, timer = 0, file = null, name = '', count = 0, turn = 0

  const soFar = () => (performance.now() - began) / 1000
  const say = () => said({ state, at: state === 'recording' ? soFar() : length, file: name })
  const trouble = (stage, err) => console.error(JSON.stringify({ stage, kind, detail: String(err) }))
  // The microphone's light goes out, and a phone's sound goes back to its speaker.
  function letGo() {
    clearInterval(timer)
    recorder = null
    stream?.getTracks().forEach(t => t.stop())
    stream = null
    awake(false, 'tape')
  }
  function drop() {
    turn++ // so that whatever's still on its way is ignored
    const running = recorder
    letGo()
    if (running?.state === 'recording') running.stop()
    state = name = ''
    file = null
    length = 0
  }

  async function open() {
    drop()
    const mine = turn
    kind = KINDS.find(k => window.MediaRecorder?.isTypeSupported(k)) ?? ''
    if (!kind || !navigator.mediaDevices) { state = 'missing'; return say() }
    state = 'asking'
    say()
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (mine !== turn) return got.getTracks().forEach(t => t.stop())
      stream = got
      state = 'open'
    } catch (err) {
      trouble('tape-open', err)
      if (mine !== turn) return
      state = err.name === 'NotAllowedError' || err.name === 'SecurityError' ? 'refused' : 'missing'
    }
    say()
  }

  function start(most) {
    if (state !== 'open') return
    const mine = turn, parts = []
    try {
      recorder = new MediaRecorder(stream, { mimeType: kind, audioBitsPerSecond: 96_000 })
      recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
      recorder.onerror = e => trouble('tape', e.error)
      // Also when the microphone goes away, as headphones do.
      recorder.onstop = () => {
        if (mine !== turn) return
        length = Math.min(soFar(), most)
        letGo()
        file = new File(parts, 'recording', { type: kind })
        state = file.size ? 'done' : 'failed'
        name = file.size ? `tape-${++count}` : ''
        say()
      }
      recorder.start()
    } catch (err) {
      trouble('tape-start', err)
      letGo()
      state = 'failed'
      return say()
    }
    began = performance.now()
    state = 'recording'
    awake(true, 'tape') // a phone that locks stops recording
    say()
    timer = setInterval(() => soFar() >= most ? stop() : say(), 250)
  }
  function stop() { if (recorder?.state === 'recording') recorder.stop() }

  return {
    open, start, stop, drop,
    // What was recorded, if that's what `it` names.
    file: it => it && it === name ? file : null,
    busy: () => !!stream || !!file || state === 'asking',
  }
}
