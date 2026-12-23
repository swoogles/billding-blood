// A song's tempo and where its beats land, so nobody has to type them in: how sharply the sound rises each hundredth of
// a second, the tempo that repeats best (gently preferring the 70 to 180 beats a minute that people count in), then
// exactly how long a beat is and where one falls. From the Scala apps' Beats.scala, with a finer last step. A medley
// that changes tempo gets one compromise.
const FPS = 100

const sum = (n, f) => { let s = 0; for (let i = 0; i < n; i++) s += f(i); return s }
function best(all, score) {
  let top = null, high = -Infinity
  for (const x of all) { const s = score(x); if (s > high) { top = x; high = s } }
  return top
}

// Rises in loudness and in brightness, and nothing for falls.
function rises(samples, hop) {
  const frames = Math.max(0, Math.trunc((samples.length - hop) / hop)), out = new Float64Array(frames)
  let wasLow = 0, wasHigh = 0
  for (let f = 0; f < frames; f++) {
    const start = f * hop
    let low = 0, high = 0
    for (let k = 0; k < hop; k++) {
      const x = samples[start + k] * 32768
      low += Math.abs(x)
      if (k) high += Math.abs(x - samples[start + k - 1] * 32768)
    }
    low = Math.log1p(low / hop)
    high = Math.log1p(high / hop)
    out[f] = f ? Math.max(0, low - wasLow) + Math.max(0, high - wasHigh) : 0
    wasLow = low
    wasHigh = high
  }
  return out
}

// `samples` are from -1 to 1, `rate` a second. { bpm, firstBeat }, or null for what's too short to count.
export function beatsIn(samples, rate) {
  const hop = Math.trunc(rate / FPS)
  if (hop < 1) return null
  const flux = rises(samples, hop), n = flux.length
  if (n < 10 * FPS) return null
  const mean = sum(n, i => flux[i]) / n, bpmOf = period => 60 * FPS / period
  const lags = []
  for (let l = Math.ceil(60 * FPS / 180); l <= Math.trunc(60 * FPS / 70); l++) lags.push(l)
  const lagIn = (from, until) => best(lags, l => {
    let r = 0
    for (let i = from; i < until - l; i += 2) r += (flux[i] - mean) * (flux[i + l] - mean)
    return r * Math.exp(-0.5 * (Math.log(bpmOf(l) / 120) / Math.LN2) ** 2)
  })
  const at = t => { const k = Math.trunc(t), f = t - k; return flux[k] * (1 - f) + flux[k + 1] * f }
  const comb = (period, phase, from, until) => { let s = 0; for (let t = from + phase; t < until; t += period) s += at(t); return s }
  function refine(lag, from, until) {
    const tries = []
    for (let d = -20; d <= 20; d++) for (let x = 0; x < 24; x++) tries.push([lag + d / 20, x * (lag + d / 20) / 24])
    return best(tries, ([period, phase]) => comb(period, phase, from, until))[0]
  }
  const whole = refine(lagIn(0, n), 0, n - 1)
  // Each 30 seconds on its own, then the middle one: the song's tempo when it holds steady.
  const stretch = 30 * FPS, each = []
  for (let w = 0; w <= Math.max(0, n - stretch); w += stretch / 2) each.push(refine(lagIn(w, Math.min(n, w + stretch)), w, Math.min(n - 1, w + stretch)))
  const middle = each.sort((a, b) => a - b)[Math.trunc(each.length / 2)]
  const near = Math.abs(middle / whole - 1) < 0.02 ? whole : middle
  // Finer over the whole song, or a small error in each beat adds up to a lot by the end.
  const tries = []
  for (let d = -30; d <= 30; d++) for (let x = 0; x < 48; x++) tries.push([near + d / 400, x * (near + d / 400) / 48])
  const [period, phase] = best(tries, ([p, ph]) => comb(p, ph, 0, n - 1))
  const bpm = Math.round(bpmOf(period) * 100) / 100
  return bpm >= 40 && bpm <= 250 ? { bpm, firstBeat: Math.round(phase / FPS * 1000) / 1000 } : null
}

// The same for a file, made into one channel at 8 kHz, which is plenty.
export async function beatsOf(file) {
  const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer())
  const all = new Float32Array(sound.length)
  for (let c = 0; c < sound.numberOfChannels; c++) { const one = sound.getChannelData(c); for (let i = 0; i < all.length; i++) all[i] += one[i] / sound.numberOfChannels }
  return beatsIn(all, sound.sampleRate)
}
