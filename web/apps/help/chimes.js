// What a check-in sounds like: bells, held chords, breath and a soft drum, all made here with no recordings. Which of
// them, and the notes, come from help/depths.blood. Everything goes through a little room, so nothing is ever dry or sharp.
export function chimes() {
  const Sound = window.AudioContext ?? window.webkitAudioContext
  if (!Sound) return { play() {}, wake() {} }
  let audio = null, out = null, room = null, hiss = null

  function start() {
    audio = new Sound()
    out = audio.createGain()
    out.gain.value = .55
    const squash = audio.createDynamicsCompressor()
    squash.threshold.value = -18
    squash.ratio.value = 3
    out.connect(squash).connect(audio.destination)
    // A small warm room: noise that dies away, darker as it goes.
    room = audio.createConvolver()
    const long = audio.sampleRate * 2.4, tail = audio.createBuffer(2, long, audio.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c)
      let soft = 0
      for (let i = 0; i < long; i++) { soft += (Math.random() * 2 - 1 - soft) * (.5 - .45 * i / long); d[i] = soft * Math.pow(1 - i / long, 3) }
    }
    room.buffer = tail
    const wet = audio.createGain()
    wet.gain.value = .35
    room.connect(wet).connect(out)
    hiss = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate)
    const h = hiss.getChannelData(0)
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1
  }
  // A phone only lets sound start from a touch, so the first touch on the page does it.
  function wake() {
    if (!audio) start()
    if (audio.state === 'suspended') audio.resume()
  }

  // Into the mix, and some into the room.
  function send(node, roomy = 1) {
    node.connect(out)
    const r = audio.createGain()
    r.gain.value = roomy
    node.connect(r).connect(room)
  }
  // Up to `loud` over `rise` seconds, held, then away over `fall`.
  function envelope(gain, at, loud, rise, hold, fall) {
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(loud, at + rise)
    gain.gain.setValueAtTime(loud, at + rise + hold)
    gain.gain.exponentialRampToValueAtTime(.0001, at + rise + hold + fall)
  }
  function oscillator(type, frequency, at, until, into, detune = 0) {
    const o = audio.createOscillator()
    o.type = type
    o.frequency.value = frequency
    o.detune.value = detune
    o.connect(into)
    o.start(at)
    o.stop(until)
  }

  // Struck, with the overtones of a small bell dying first.
  function bell(f, at, hold, loud) {
    for (const [k, share, lasts] of [[1, 1, 1], [2.76, .28, .45], [5.4, .1, .22], [.5, .18, 1.2]]) {
      const g = audio.createGain()
      envelope(g, at, loud * share, .004, 0, hold * lasts)
      oscillator('sine', f * k, at, at + hold * lasts + .1, g)
      send(g, .8)
    }
  }
  // Two voices to each note, a little apart, under a lowpass that opens as it swells.
  function pad(notes, at, hold, loud) {
    const dull = audio.createBiquadFilter(), g = audio.createGain()
    dull.type = 'lowpass'
    dull.frequency.setValueAtTime(300, at)
    dull.frequency.linearRampToValueAtTime(1400, at + Math.min(.8, hold))
    dull.Q.value = .4
    const each = loud / Math.sqrt(notes.length)
    envelope(g, at, each, Math.min(.5, hold * .35), hold * .3, hold * .9)
    for (const f of notes) for (const cents of [-6, 6]) oscillator('triangle', f, at, at + hold * 1.6 + .2, dull, cents)
    dull.connect(g)
    send(g, 1.1)
  }
  // Air: noise through a band that moves, in and then out.
  function breath(at, hold, loud) {
    const from = audio.createBufferSource(), band = audio.createBiquadFilter(), g = audio.createGain()
    from.buffer = hiss
    band.type = 'bandpass'
    band.Q.value = .8
    band.frequency.setValueAtTime(500, at)
    band.frequency.linearRampToValueAtTime(1600, at + hold * .45)
    band.frequency.exponentialRampToValueAtTime(260, at + hold)
    envelope(g, at, loud * .5, hold * .45, 0, hold * .7)
    from.connect(band).connect(g)
    send(g, .6)
    from.start(at, Math.random())
    from.stop(at + hold * 1.3)
  }
  // A felt beater on a big drum: the note falls, and only the low end is left.
  function thump(at, hold, loud) {
    const g = audio.createGain(), o = audio.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(95, at)
    o.frequency.exponentialRampToValueAtTime(42, at + hold * .6)
    envelope(g, at, loud, .006, 0, hold)
    o.connect(g)
    o.start(at)
    o.stop(at + hold + .1)
    send(g, .5)
    const from = audio.createBufferSource(), dull = audio.createBiquadFilter(), n = audio.createGain()
    from.buffer = hiss
    dull.type = 'lowpass'
    dull.frequency.value = 420
    envelope(n, at, loud * .35, .003, 0, .12)
    from.connect(dull).connect(n)
    send(n, .4)
    from.start(at)
    from.stop(at + .2)
  }

  function play(parts) {
    if (!parts?.length) return
    wake()
    const now = audio.currentTime + .03
    for (const p of parts) {
      const at = now + p.at
      if (p.voice === 'Bell') p.notes.forEach((f, i) => bell(f, at + i * p.gap, p.hold, p.loud))
      else if (p.voice === 'Pad') pad(p.notes, at, p.hold, p.loud)
      else if (p.voice === 'Breath') breath(at, p.hold, p.loud)
      else if (p.voice === 'Thump') thump(at, p.hold, p.loud)
    }
  }
  return { play, wake }
}
