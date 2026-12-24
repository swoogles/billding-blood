// What the highway sounds like from where you are: tyres and engines, horns in a jam, and rain. All of it is made here, with no recordings.
const REACH = 260 // metres

export function noise() {
  const Sound = window.AudioContext ?? window.webkitAudioContext
  if (!Sound) return null
  const audio = new Sound(), out = audio.createGain(), squash = audio.createDynamicsCompressor()
  out.gain.value = 0
  out.connect(squash).connect(audio.destination)

  const long = audio.sampleRate * 4, hiss = audio.createBuffer(1, long, audio.sampleRate), data = hiss.getChannelData(0)
  for (let i = 0; i < long; i++) data[i] = Math.random() * 2 - 1
  // Part of that noise, starting anywhere so no two of them move together.
  const rush = (type, frequency, q) => {
    const from = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain()
    from.buffer = hiss
    from.loop = true
    Object.assign(filter, { type })
    filter.frequency.value = frequency
    filter.Q.value = q
    gain.gain.value = 0
    from.connect(filter).connect(gain).connect(out)
    from.start(0, Math.random() * 4)
    return { filter, gain }
  }
  const tyres = rush('bandpass', 700, .5), rumble = rush('lowpass', 110, .7), rain = rush('highpass', 2600, .3), drops = rush('bandpass', 1100, .6)
  // Your own engine, when you're in the car.
  const engine = audio.createGain(), muffled = audio.createBiquadFilter(), notes = [1, 1.5, 2.01].map(k => { const o = audio.createOscillator(); o.type = 'sawtooth'; o.start(); o.connect(muffled); return { o, k } })
  muffled.type = 'lowpass'
  muffled.frequency.value = 260
  engine.gain.value = 0
  muffled.connect(engine).connect(out)

  const ease = (what, to, seconds = .25) => what.setTargetAtTime(to, audio.currentTime, seconds)
  let on = false, last = 0

  function honk(pan, loud) {
    const at = audio.currentTime, side = audio.createStereoPanner(), gain = audio.createGain(), dull = audio.createBiquadFilter()
    const low = 300 + Math.random() * 130, times = Math.random() < .4 ? 2 : 1, each = .14 + Math.random() * .45
    side.pan.value = pan
    dull.type = 'lowpass'
    dull.frequency.value = 900 + 2200 * loud
    gain.gain.setValueAtTime(0, at)
    for (let i = 0; i < times; i++) {
      const t = at + i * (each + .1)
      gain.gain.setTargetAtTime(.16 * loud, t, .012)
      gain.gain.setTargetAtTime(0, t + each, .03)
    }
    dull.connect(gain).connect(side).connect(out)
    for (const k of [1, 1.26]) { const o = audio.createOscillator(); o.type = 'square'; o.frequency.value = low * k; o.connect(dull); o.start(at); o.stop(at + 2) }
  }

  return {
    get on() { return on },
    turn(to) {
      on = to
      if (on) audio.resume()
      ease(out.gain, on ? .8 : 0, .08)
      if (!on) setTimeout(() => { if (!on) audio.suspend() }, 500)
    },
    // Phones go on playing in a pocket otherwise.
    hide(hidden) { if (on) hidden ? audio.suspend() : audio.resume() },
    // `cars` is the frame's list, `where` says how to find one of them, and `own` is how fast yours is going, if you're in one.
    listen(count, where, { eye, side, wet, own, still }) {
      if (!on || performance.now() - last < 90) return
      last = performance.now()
      let loud = 0, fast = 0, stuck = null
      // A few hundred are enough to tell what it sounds like.
      const step = Math.max(1, Math.floor(count / 400)), from = Math.floor(Math.random() * step)
      for (let i = from; i < count; i += step) {
        const { at, speed, kind } = where(i)
        if (kind === 3) continue
        const d = [0, 1, 2].map(k => at[k] - eye[k]), far = Math.hypot(...d)
        if (far > REACH * 3) continue
        const near = step / (1 + (far / 22) ** 2)
        loud += near * speed * (kind === 2 ? 2.2 : 1)
        fast += near * speed * speed
        if (speed < 1 && far < REACH && Math.random() < 1 / (1 + (stuck?.seen ?? 0))) stuck = { far, pan: (d[0] * side[0] + d[1] * side[1]) / Math.max(far, 1), seen: (stuck?.seen ?? 0) + step }
        else if (stuck && speed < 1 && far < REACH) stuck.seen += step
      }
      const pace = loud ? fast / loud : 0, level = still ? 0 : Math.min(1, Math.sqrt(loud / 160))
      ease(tyres.gain.gain, level * (.20 + .12 * wet))
      ease(tyres.filter.frequency, 320 + pace * 22 + wet * 700)
      ease(rumble.gain.gain, level * .55)
      ease(rain.gain.gain, wet * .055)
      ease(drops.gain.gain, wet * .03)
      ease(engine.gain, own === null || still ? 0 : .05 + own * .0012)
      for (const { o, k } of notes) ease(o.frequency, (34 + ((own ?? 0) % 11) * 2.6 + (own ?? 0) * .7) * k, .12)
      // The more people are stuck near by, the more often someone has had enough.
      if (stuck && !still && Math.random() < Math.min(.09, stuck.seen * .0012)) honk(stuck.pan * .9, 1 / (1 + stuck.far / 45))
    },
  }
}
