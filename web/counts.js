// Counts in eights over a video danced to a song with a steady beat (kit.Beats): which count it is, drawn several ways,
// and where in the song, so dancers can say "from the 5th eight of Rebels". film.js puts it over the picture, so it
// stays in full screen too. Which way it's drawn is kept on the device.
const NS = 'http://www.w3.org/2000/svg'
const KEPT = 'film.counts'

export const STYLES = [['phrase', 'Phrase tracker'], ['sweep', 'Sweep ring'], ['bounce', 'Bouncing ball'], ['strip', 'Strip'], ['ripple', 'Ripple']]
export const PLACES = [['eight', 'Which eight'], ['section', 'Part and eight'], ['phrase', 'Part, eight and phrase'], ['', 'Just the count']]
export const CORNERS = [['tr', 'Top right'], ['tl', 'Top left'], ['br', 'Bottom right'], ['bl', 'Bottom left']]

export function keptCounts() {
  let kept = {}
  try { kept = JSON.parse(localStorage.getItem(KEPT) || '{}') } catch {}
  const style = kept.style === '' || STYLES.some(([id]) => id === kept.style) ? kept.style : 'phrase'
  const place = PLACES.some(([id]) => id === kept.place) ? kept.place : 'eight'
  const corner = CORNERS.some(([id]) => id === kept.corner) ? kept.corner : 'tr'
  return { style, place, corner }
}
export function keepCounts(style, place, corner) { try { localStorage.setItem(KEPT, JSON.stringify({ style, place, corner })) } catch {} }

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag)
  for (const k in attrs) e.setAttribute(k, attrs[k])
  parent?.appendChild(e)
  return e
}
const svg = (w, h) => el('svg', { viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' })
function text(parent, x, y, size, s, cls = 'num', anchor = 'middle') {
  const t = el('text', { x, y, 'font-size': size, 'text-anchor': anchor, 'dominant-baseline': 'central', class: cls }, parent)
  if (cls === 'num') t.setAttribute('stroke-width', size * .08)
  t.textContent = s
  return t
}
const clamp = x => Math.min(1, Math.max(0, x))
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x) }
const rad = d => d * Math.PI / 180
const onCircle = (i, r) => [50 + r * Math.cos(rad(-90 + i * 45)), 50 + r * Math.sin(rad(-90 + i * 45))]
export const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]) }
// The 1 is gold, so the top of each eight stands out.
const colorFor = i => i === 0 ? 'var(--count-one)' : '#fff'
// Lit for the count now, faint for the ones gone by in this eight, hollow for the rest.
const fillFor = (i, count) => i === count ? colorFor(i) : i < count ? 'rgba(255,255,255,.4)' : 'rgba(0,0,0,.45)'
const scaled = (t, x, y, k) => t.setAttribute('transform', `translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})`)
const boxes = (parent, x, y, size, step) => [0, 1, 2, 3].map(i => el('rect', { x: x + i * step, y, width: size, height: size, rx: 2, stroke: 'rgba(255,255,255,.8)', 'stroke-width': 1 }, parent))
const fillPhrase = (quads, q) => quads.forEach((r, i) => { r.style.fill = i === q ? '#fff' : i < q ? 'rgba(255,255,255,.4)' : 'rgba(0,0,0,.45)' })

// Each draws from where the beat is: `count` 0–7, `frac` 0–1 through it, `eight` in the song from 1, `pos` in beats.
const DRAW = {
  sweep() {
    const s = svg(100, 100), R = 40, C = 2 * Math.PI * R
    el('circle', { cx: 50, cy: 50, r: R, fill: 'rgba(0,0,0,.25)', stroke: 'rgba(255,255,255,.3)', 'stroke-width': 8 }, s)
    const arc = el('circle', { cx: 50, cy: 50, r: R, fill: 'none', stroke: '#fff', 'stroke-width': 8, 'stroke-dasharray': C, transform: 'rotate(-90 50 50)' }, s)
    for (let i = 0; i < 8; i++) {
      const [x1, y1] = onCircle(i, R - 6), [x2, y2] = onCircle(i, R + 6)
      el('line', { x1, y1, x2, y2, stroke: i === 0 ? 'var(--count-one)' : '#000', 'stroke-width': i === 0 ? 3 : 1.5 }, s)
    }
    const n = text(s, 50, 52, 44, '1')
    return { el: s, update({ count, frac }) {
      arc.setAttribute('stroke-dashoffset', C * (1 - (count + frac) / 8))
      arc.style.stroke = count === 7 ? 'var(--count-one)' : '#fff'
      n.textContent = count + 1
      n.style.fill = colorFor(count)
    } }
  },
  bounce() {
    // Only as tall as the numbers and the ball resting above them: its hops rise out over the top.
    const s = svg(200, 64)
    s.setAttribute('viewBox', '0 18 200 42')
    const xs = [...Array(8)].map((_, i) => 14 + i * 23 + (i >= 4 ? 10 : 0))
    const labels = xs.map((x, i) => text(s, x, 48, 17, i + 1))
    const ball = el('circle', { r: 5, stroke: '#000', 'stroke-width': 1.2 }, s)
    return { el: s, update({ count, frac }) {
      // A higher hop back to the 1.
      const next = (count + 1) % 8, h = next === 0 ? 30 : 20
      ball.setAttribute('cx', xs[count] + (xs[next] - xs[count]) * frac)
      ball.setAttribute('cy', 27 - h * 4 * frac * (1 - frac))
      ball.style.fill = colorFor(frac > .85 ? next : count)
      labels.forEach((l, i) => {
        scaled(l, xs[i], 48, i === count ? 1.15 + .35 * (1 - frac) ** 2 : 1)
        l.style.fill = i === count ? colorFor(i) : 'rgba(255,255,255,.55)'
      })
    } }
  },
  strip() {
    const s = svg(200, 40)
    const xs = [...Array(8)].map((_, i) => 2 + i * 24 + (i >= 4 ? 6 : 0))
    const cells = xs.map(x => el('rect', { x, y: 2, width: 21, height: 26, rx: 4, stroke: 'rgba(255,255,255,.8)', 'stroke-width': 1.2 }, s))
    const labels = xs.map((x, i) => text(s, x + 10.5, 15.5, 14, i + 1, 'lbl'))
    el('rect', { x: 2, y: 33, width: 196, height: 4, rx: 2, fill: 'rgba(0,0,0,.45)' }, s)
    const bar = el('rect', { x: 2, y: 33, height: 4, rx: 2, fill: '#fff' }, s)
    return { el: s, update({ count, frac }) {
      cells.forEach((b, i) => { b.style.fill = fillFor(i, count) })
      labels.forEach((l, i) => { l.style.fill = i === count ? '#000' : '#fff' })
      bar.setAttribute('width', 196 * (count + frac) / 8)
    } }
  },
  ripple() {
    const s = svg(100, 100)
    const big = el('circle', { cx: 50, cy: 50, fill: 'none', stroke: 'var(--count-one)' }, s)
    const ring = el('circle', { cx: 50, cy: 50, fill: 'none', stroke: '#fff', 'stroke-width': 3 }, s)
    el('circle', { cx: 50, cy: 50, r: 24, fill: 'rgba(0,0,0,.35)' }, s)
    const n = text(s, 50, 52, 34, '1')
    return { el: s, update({ count, frac, pos }) {
      ring.setAttribute('r', 24 + 22 * smooth(frac * 1.4))
      ring.style.opacity = 1 - frac
      // A big gold ring over the first two beats of each eight.
      const f8 = (pos % 8) / 2
      big.setAttribute('r', 24 + 30 * smooth(f8))
      big.setAttribute('stroke-width', 6 * (1 - clamp(f8)))
      big.style.opacity = 1 - clamp(f8)
      n.textContent = count + 1
      n.style.fill = colorFor(count)
    } }
  },
  phrase() {
    const s = svg(160, 100)
    const n = text(s, 42, 46, 66, '1')
    const which = text(s, 118, 26, 18, '', 'lbl')
    const quads = boxes(s, 92, 42, 11, 14)
    const dots = [...Array(8)].map((_, i) => el('circle', { cx: 14 + i * 19, cy: 88, r: 4.5, stroke: 'rgba(255,255,255,.8)', 'stroke-width': 1 }, s))
    return { el: s, update({ count, frac, eight }) {
      n.textContent = count + 1
      n.style.fill = colorFor(count)
      scaled(n, 42, 46, 1 + .15 * (1 - frac) ** 3)
      which.textContent = `${ordinal(eight)} 8`
      fillPhrase(quads, (eight - 1) % 4)
      dots.forEach((d, i) => { d.style.fill = fillFor(i, count) })
    } }
  },
}
export const WIDE = new Set(['bounce', 'strip'])

// Where in the song, over any style that doesn't say it itself. A round one is narrow, so the part's name gets its own line.
function placeIn(kind, wide) {
  if (wide) return placeBeside(kind)
  const w = 100, named = kind !== 'eight', twoLines = named && !wide, phrase = kind === 'phrase'
  const s = svg(w, twoLines ? 38 : 22)
  const name = twoLines ? text(s, w / 2, 8, 12, '', 'lbl') : null
  const y = twoLines ? 28 : 11, qx = wide ? 146 : 52
  const top = text(s, phrase ? qx - 5 : w / 2, y, 12, '', 'lbl', phrase ? 'end' : 'middle')
  const quads = phrase ? boxes(s, qx, y - 4.5, 9, 11) : []
  const fit = (t, said, room) => { t.textContent = said; t.setAttribute('font-size', Math.min(wide ? 14 : 12, room / Math.max(1, said.length))) }
  return { el: s, update({ eight, part, partEight }) {
    // Phrases count from the top of the part when it's named, else from the top of the song.
    const n = named && part ? partEight : eight
    if (twoLines) { fit(name, part, 160); fit(top, `${ordinal(n)} 8`, phrase ? 80 : 160) }
    else fit(top, named && part ? `${part} · ${ordinal(n)} 8` : `${ordinal(n)} 8`, phrase ? 250 : 350)
    fillPhrase(quads, (n - 1) % 4)
  } }
}

// For the long ones, which lie in a thin row: the words beside them, sized with the row.
function placeBeside(kind) {
  const named = kind !== 'eight'
  const words = document.createElement('span'), quads = document.createElement('span')
  const el = document.createElement('span')
  el.className = 'place'
  quads.className = 'quads'
  quads.hidden = kind !== 'phrase'
  quads.append(...[0, 1, 2, 3].map(() => document.createElement('i')))
  el.append(words, quads)
  return { el, update({ eight, part, partEight }) {
    const n = named && part ? partEight : eight
    words.textContent = named && part ? `${part} · ${ordinal(n)} 8` : `${ordinal(n)} 8`
    const q = (n - 1) % 4
    ;[...quads.children].forEach((b, i) => { b.className = i === q ? 'on' : i < q ? 'past' : '' })
  } }
}

// `beats` is kit.Beats and `marks` the song's named parts. `update(t)` takes the song's time.
export function counter(host, { beats, marks }) {
  const box = document.createElement('div')
  box.className = 'counts'
  host.append(box)
  const beat = 60 / Math.min(250, Math.max(40, beats.perMinute)), bar = 8 * beat
  let first = beats.first, parts = [], drawn = []
  // Each part's first eight is the one nearest where it was marked.
  const count = () => { parts = [...marks].sort((a, b) => a.at - b.at).map(m => ({ name: m.name, from: Math.max(1, Math.round((m.at - first) / bar) + 1), at: m.at })) }
  count()
  function at(t) {
    const pos = Math.max(0, (t - first) / beat), whole = Math.floor(pos), eight = Math.floor(whole / 8) + 1
    const part = parts.filter(p => t >= p.at - beat / 2).pop()
    return { pos, count: whole % 8, frac: pos - whole, eight, early: t < first, part: part?.name ?? '', partEight: part ? Math.max(1, eight - part.from + 1) : eight }
  }
  return {
    // Draws it in `style` (none when empty), with the place in the song `place` asks for.
    set(style, place) {
      box.hidden = !style
      drawn = []
      if (style && place && style !== 'phrase') drawn.push(placeIn(place, WIDE.has(style)))
      if (style) drawn.push(DRAW[style]())
      box.classList.toggle('wide', WIDE.has(style))
      box.classList.toggle('tall', style === 'phrase')
      box.replaceChildren(...drawn.map(d => d.el))
    },
    update(t) {
      const now = at(t)
      box.classList.toggle('early', now.early)
      for (const d of drawn) d.update(now)
    },
    // The eight playing at song time `t`: where it begins and ends.
    eightAt(t) { const n = Math.max(0, Math.floor((t - first) / bar)); return [first + n * bar, first + (n + 1) * bar] },
    // Where the counts begin, in song time.
    first: () => first,
    // Moves where the counts begin by whole beats, to the earliest 1 in the song, and says where that is. Within the
    // first ten seconds, as the server keeps it.
    move(by) {
      let next = first + by * beat
      while (next - bar >= 0) next -= bar
      while (next < 0) next += bar
      if (next >= 10) return first
      first = Math.round(next * 1e4) / 1e4
      count()
      return first
    },
    // Back to where they were kept.
    reset(to) { first = to; count() },
  }
}
