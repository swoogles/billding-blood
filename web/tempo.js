// A song's tempo and where its beats land, so nobody has to type them in: how sharply the sound rises each hundredth of
// a second, the tempo that repeats best (gently preferring the 70 to 180 beats a minute that people count in), then
// exactly how long a beat is and where one falls. From the Scala apps' Beats.scala, with a finer last step. A medley
// whose songs go at their own speeds gets each measured on its own (`speedsIn`).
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

// `samples` are from -1 to 1, `rate` a second. { bpm, firstBeat, speeds }, or null for what's too short to count.
// `speeds` is where a medley changes speed, each { at, bpm, firstBeat } in seconds, and empty for one song. `marks` is
// where its leaders marked key spots, in seconds, if they have: a change found near one is measured from there.
export function beatsIn(samples, rate, marks = []) {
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
  if (!(bpm >= 40 && bpm <= 250)) return null
  // A stretch of a medley alone can mistake a tempo for 4/3 of it, so there it counts how well the beat repeats every
  // two, four and eight beats as well, as bars and phrases do: at lags a half frame apart, each repeat taken within a
  // frame of where it should be, so eight beats on don't drift off.
  const fine = []
  for (let l = lags[0]; l <= lags.at(-1); l += 0.5) fine.push(l)
  const barLagIn = (from, until) => {
    const m = sum(until - from, i => flux[from + i]) / (until - from), seen = new Map()
    const r = k => {
      if (seen.has(k)) return seen.get(k)
      let x = 0
      for (let i = from; i < until - k; i += 2) x += (flux[i] - m) * (flux[i + k] - m)
      seen.set(k, x / (until - from - k))
      return seen.get(k)
    }
    const near = l => { const k = Math.round(l); return Math.max(r(k - 1), r(k), r(k + 1)) }
    return best(fine, l => (near(l) + near(2 * l) + near(4 * l) + near(8 * l)) * Math.exp(-0.5 * (Math.log(bpmOf(l) / 100) / Math.LN2) ** 2))
  }
  const parts = speedsIn(flux, lagIn, barLagIn, refine, marks.filter(Number.isFinite).map(t => Math.round(t * FPS)))
  if (parts.length < 2) return { bpm, firstBeat: Math.round(phase / FPS * 1000) / 1000, speeds: [] }
  return { bpm: parts[0].bpm, firstBeat: parts[0].firstBeat, speeds: parts.slice(1) }
}

// Seconds and beats a minute as they're kept.
const thousandths = x => Math.round(x * 1000) / 1000, hundredths = x => Math.round(x * 100) / 100
// How far apart two tempos are, as a share.
const apart = (a, b) => Math.abs(a / b - 1)
// Double, half, or two or three to the bar: what a breakdown or a misheard stretch reads as, not a new song.
const RELATED = [2, 1 / 2, 3 / 2, 2 / 3, 4 / 3, 3 / 4]
// The tempos people count dances in.
const COUNTED = [78, 135]
const counted = bpm => bpm >= COUNTED[0] && bpm <= COUNTED[1]

// The stretches of a medley that each keep their own speed, in order, each { at, bpm, firstBeat } with its 1 within
// half a beat of `at` or after it, or none for a song that holds one speed. Between the leaders' key spots (`hints`,
// in hundredths), the stretches of at least 15 seconds are measured, and neighbours with the same tempo, or one related
// to it, are one stretch. A change of speed is where its leaders hear the next song begin: songs in a medley blend and
// a band's tempo drifts, so no beat says exactly where, and measured without them a breakdown can pass for a new song.
// On a first upload, look for sustained changes in overlapping windows instead.
//
// Each stretch's tempo is measured across all of it, two ways that are wrong differently (`barLagIn` can hear two
// thirds of the tempo, `lagIn` four thirds), then settled by what most of its 12 seconds, two seconds apart, hear of
// the tempos people count in that it could be; then its beat, finely.
function speedsIn(flux, lagIn, barLagIn, refine, hints = []) {
  const n = flux.length, W = 12 * FPS, HOP = 2 * FPS, SHORTEST = 15 * FPS
  if (n < 2 * SHORTEST) return []
  // Spread over a few hundredths, as a hit falls between them: unspread, a tempo whose beats happen to land on whole
  // hundredths fits best. And above the song's usual rise, so a faster beat, with more of them, doesn't fit better for
  // that alone.
  const soft = new Float64Array(n), spread = [0.06, 0.24, 0.4, 0.24, 0.06]
  for (let i = 2; i < n - 2; i++) for (let j = 0; j < 5; j++) soft[i] += spread[j] * flux[i + j - 2]
  const usual = sum(n, i => soft[i]) / n
  const at = t => { const k = Math.trunc(t), f = t - k; return k + 1 < n ? soft[k] * (1 - f) + soft[k + 1] * f - usual : 0 }
  // How much more strongly than usual the beats of `period` frames, one at `anchor`, land on rises from `from` to `until`.
  const fit = (period, anchor, from, until) => {
    if (!(period > 1)) return -Infinity
    let s = 0
    for (let t = anchor + Math.ceil((from - anchor) / period) * period; t < until; t += period) s += at(t)
    return s
  }
  // Each stretch's beat, measured away from its edges: its tempo, then within 2.5% of it, finely, by how much harder
  // the beats land than the "and"s between them. A tempo a little off lands on the beats for part of the stretch and on
  // the "and"s for the rest, which a hi-hat on every half beat would otherwise make fit as well.
  function beatOf(from, until) {
    const a = from + 2 * FPS, b = until - 2 * FPS
    const bars = 60 * FPS / refine(barLagIn(a, b), a, b), plain = 60 * FPS / refine(lagIn(a, b), a, b)
    let tempo = !counted(bars) && counted(plain) ? plain : bars
    // Of the tempos people count in that these could be mistaken for, the one most of its 12 seconds hear, if any do.
    const could = [bars, plain, ...RELATED.map(r => bars * r)].filter(counted)
    const votes = could.map(() => 0)
    for (let w = a; w + W <= b; w += HOP) {
      const heard = 60 * FPS / refine(barLagIn(w, w + W), w, w + W - 1)
      could.forEach((c, i) => { if (apart(heard, c) < 0.02) votes[i]++ })
    }
    const most = Math.max(0, ...votes)
    if (most >= 3) tempo = could[votes.indexOf(most)]
    const near = 60 * FPS / tempo
    let top = null, high = -Infinity
    for (let d = -100; d <= 100; d++) {
      const period = near * (1 + d / 4000)
      for (let x = 0; x < 48; x++) {
        const anchor = a + x * period / 48, s = fit(period, anchor, a, b) - fit(period, anchor + period / 2, a, b)
        if (s > high) { high = s; top = { period, anchor } }
      }
    }
    return top
  }
  const marks = [0]
  for (const h of [...hints].sort((a, b) => a - b)) if (h - marks.at(-1) >= SHORTEST && n - h >= SHORTEST) marks.push(h)
  if (marks.length === 1) {
    // Require several windows to disagree with the preceding song, ignoring common multiples.
    const windows = []
    for (let w = 0; w + W <= n; w += HOP) {
      windows.push(60 * FPS / refine(barLagIn(w, w + W), w, w + W - 1))
    }
    let tempo = windows.slice(0, 5).sort((a, b) => a - b)[2], run = 0
    for (const [i, heard] of windows.entries()) {
      const same = apart(heard, tempo) < 0.04 || RELATED.some(r => apart(heard, tempo * r) < 0.02)
      run = same ? 0 : run + 1
      const cut = (i - run + 1) * HOP + W / 2
      if (run >= 4 && cut - marks.at(-1) >= SHORTEST && n - cut >= SHORTEST) {
        marks.push(cut)
        tempo = heard
        run = 0
      }
    }
  }
  return marks.length > 1 ? byMarks(marks) : []

  // Between key spots: each stretch's beat, then neighbours that agree, or are related, made one and measured again.
  function byMarks(cuts) {
    let beats = cuts.map((c, i) => beatOf(c, i + 1 < cuts.length ? cuts[i + 1] : n))
    for (let i = cuts.length - 1; i > 0; i--) {
      const a = 60 * FPS / beats[i - 1].period, b = 60 * FPS / beats[i].period
      if (apart(a, b) > 0.04 && !RELATED.some(r => apart(b, a * r) < 0.015)) continue
      cuts.splice(i, 1)
      beats.splice(i - 1, 2, beatOf(cuts[i - 1], i < cuts.length ? cuts[i] : n))
    }
    return cuts.length < 2 ? [] : said(cuts, beats)
  }

  function said(cuts, beats) {
    return cuts.map((c, i) => {
      const { period, anchor } = beats[i], from = i ? c - period / 2 : 0
      return { at: thousandths(c / FPS), bpm: hundredths(60 * FPS / period), firstBeat: thousandths((anchor + Math.ceil((from - anchor) / period) * period) / FPS) }
    })
  }
}

// The same for a file, made into one channel at 8 kHz, which is plenty.
export async function beatsOf(file, marks = []) {
  const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer())
  const all = new Float32Array(sound.length)
  for (let c = 0; c < sound.numberOfChannels; c++) { const one = sound.getChannelData(c); for (let i = 0; i < all.length; i++) all[i] += one[i] / sound.numberOfChannels }
  return beatsIn(all, sound.sampleRate, marks)
}
