// A Lottie animation for each look, made here from the card's colors: a sunrise, a ticket tearing, a plane flying its
// route, candles being lit, balloons and confetti, and a postcard being written. The scroll through (reel.js) moves each
// one frame by frame as it's scrolled, so they're made to read at any frame, forwards or back.
export const W = 360, H = 720, FRAMES = 120

const still = k => ({ a: 0, k })
const EASE = { o: { x: [.42], y: [0] }, i: { x: [.58], y: [1] } }
// A property: a number or a point as it is, or [[frame, value], ...] to move between, eased.
const prop = x => Array.isArray(x) && Array.isArray(x[0])
  ? { a: 1, k: x.map(([t, s], i) => i < x.length - 1 ? { t, s: [].concat(s), ...EASE } : { t, s: [].concat(s) }) }
  : still(x)
const at3 = x => Array.isArray(x) && Array.isArray(x[0]) ? x.map(([t, p]) => [t, [p[0], p[1], 0]]) : [x[0], x[1], 0]
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1] }
const mix = (a, b, k) => '#' + [0, 1, 2].map(i => Math.round(parseInt(a.substr(1 + i * 2, 2), 16) * (1 - k) + parseInt(b.substr(1 + i * 2, 2), 16) * k).toString(16).padStart(2, '0')).join('')

const ellipse = size => ({ ty: 'el', p: still([0, 0]), s: prop(size), d: 1 })
const rect = (size, r = 0, p = [0, 0]) => ({ ty: 'rc', p: still(p), s: prop(size), r: still(r), d: 1 })
const path = (points, closed = true) => ({ ty: 'sh', ks: still({ c: closed, v: points, i: points.map(() => [0, 0]), o: points.map(() => [0, 0]) }) })
// A smooth curve through `points`, as Catmull-Rom becomes bezier.
const curve = points => {
  const n = points.length, i = [], o = []
  for (let k = 0; k < n; k++) {
    const a = points[Math.max(0, k - 1)], b = points[Math.min(n - 1, k + 1)], d = [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6]
    i.push([-d[0], -d[1]]); o.push([d[0], d[1]])
  }
  return { ty: 'sh', ks: still({ c: false, v: points, i, o }) }
}
const fill = (hex, opacity = 100) => ({ ty: 'fl', c: still(rgb(hex)), o: prop(opacity), r: 1 })
const stroke = (hex, w, { opacity = 100, dash } = {}) => ({ ty: 'st', c: still(rgb(hex)), o: prop(opacity), w: still(w), lc: 2, lj: 2, ml: 4,
  ...(dash ? { d: [{ n: 'd', nm: 'dash', v: still(dash[0]) }, { n: 'g', nm: 'gap', v: still(dash[1]) }, { n: 'o', nm: 'offset', v: still(0) }] } : {}) })
const trim = end => ({ ty: 'tm', s: still(0), e: prop(end), o: still(0), m: 1 })
const group = (items, { p = [0, 0], s = [100, 100], r = 0, o = 100 } = {}) =>
  ({ ty: 'gr', it: [...items, { ty: 'tr', p: prop(p), a: still([0, 0]), s: prop(s), r: prop(r), o: prop(o), sk: still(0), sa: still(0) }] })

// A drawing that moves: where it is, its size, its turn and how much it shows, each still or moving. Its shapes are
// listed from the back, as the layers are.
function piece(shapes, { p = [0, 0], s = [100, 100], r = 0, o = 100, turn = false } = {}) {
  return { ddd: 0, ty: 4, sr: 1, ip: 0, op: FRAMES, st: 0, ao: turn ? 1 : 0, bm: 0,
    ks: { o: prop(o), r: prop(r), p: prop(at3(p)), a: still([0, 0, 0]), s: prop(Array.isArray(s[0]) ? s.map(([t, v]) => [t, [v[0], v[1], 100]]) : [s[0], s[1], 100]) },
    shapes: (Array.isArray(shapes) ? shapes : [shapes]).slice().reverse() }
}

function animation(name, pieces) {
  // Lottie draws the first layer on top; these are listed from the back.
  const layers = pieces.flat().reverse().map((l, i) => ({ ...l, ind: i + 1, nm: `${name} ${i + 1}` }))
  return { v: '5.7.4', fr: 30, ip: 0, op: FRAMES, w: W, h: H, nm: name, ddd: 0, assets: [], layers }
}

// The same scatter every time, so scrolling back shows what was there.
function seeded(n) { let s = n >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 }

function stars(c, count, seed, { top = 0, bottom = H * .6, fade } = {}) {
  const r = seeded(seed)
  return Array.from({ length: count }, (_, i) => {
    const x = r() * W, y = top + r() * (bottom - top), size = 1.5 + r() * 3, k = (r() * 30) | 0
    const o = fade ? [[0, 90], [fade, 0]] : [[0, 25], [20 + k, 100], [60 + k, 30], [100 + k / 2, 95]]
    return piece(group([ellipse([size, size]), fill(c.ink)]), { p: [x, y], o })
  })
}

function hills(c, y, lift = 0) {
  const far = mix(c.sky, '#000000', .25), near = mix(c.sky, '#000000', .45)
  return [
    piece(group([path([[-20, 60], [60, 10], [150, 40], [250, 0], [380, 50], [380, 400], [-20, 400]]), fill(far)]), { p: lift ? [[0, [0, y + lift]], [80, [0, y]]] : [0, y] }),
    piece(group([path([[-20, 70], [90, 30], [200, 70], [300, 35], [380, 60], [380, 400], [-20, 400]]), fill(near)]), { p: lift ? [[0, [0, y + 40 + lift * 1.4]], [80, [0, y + 40]]] : [0, y + 40] }),
  ]
}

function sun(c, from, to, size = 110) {
  return [
    piece(group([ellipse([size * 2.4, size * 2.4]), fill(c.glow, 18)]), { p: [[0, from], [90, to]], s: [[0, [60, 60]], [90, [110, 110]]] }),
    piece(group(Array.from({ length: 12 }, (_, i) => group([rect([6, size * .35], 3, [0, -size * .85]), fill(c.glow, 70)], { r: i * 30 }))), { p: [[0, from], [90, to]], r: [[0, 0], [120, 60]] }),
    piece(group([ellipse([size, size]), fill(c.glow)]), { p: [[0, from], [90, to]] }),
  ]
}

function bird(c, from, to, start, seed) {
  const r = seeded(seed), flap = [], end = Math.min(FRAMES, start + 70)
  for (let t = start; t <= end; t += 6) flap.push([t, [100, (t / 6) % 2 ? 40 : 100]])
  return piece(group([path([[-12, -4], [0, 4], [12, -4]], false), stroke(c.ink, 2.5, { opacity: 80 })], { s: flap.length > 1 ? flap : [100, 100] }),
    { p: [[start, from], [end, to]], o: [[0, 0], [start, 0], [start + 4, 100]], s: [70 + r() * 40, 70 + r() * 40] })
}

const SCENES = {
  // The sun comes up over the hills as the stars go, and a couple of birds cross.
  Classic: c => [
    stars(c, 40, 7, { fade: 70 }),
    sun(c, [W / 2, 430], [W / 2, 170]),
    hills(c, 330, 60),
    bird(c, [-20, 200], [380, 130], 40, 1), bird(c, [-40, 230], [360, 170], 50, 2),
  ],

  // Spotlights sweep, the ticket slides in, and its stub tears off and falls.
  Ticket: c => {
    const beam = (x, from, to) => piece(group([path([[0, 0], [-60, -620], [60, -620]]), fill(c.glow, 22)]), { p: [x, 740], r: [[0, from], [60, to], [120, from]] })
    const body = mix(c.ink, c.glow, .15)
    const star = (x, y, k) => group([path([[0, -9 * k], [2.6 * k, -3 * k], [9 * k, -3 * k], [4 * k, 1.5 * k], [6 * k, 8 * k], [0, 4 * k], [-6 * k, 8 * k], [-4 * k, 1.5 * k], [-9 * k, -3 * k], [-2.6 * k, -3 * k]]), fill(c.sky, 80)], { p: [x, y] })
    const dots = Array.from({ length: 7 }, (_, i) => group([ellipse([5, 5]), fill(c.sky, 60)], { p: [62, -48 + i * 16] }))
    const sparks = seeded(3)
    return [
      beam(40, 20, -25), beam(320, -20, 25),
      stars(c, 24, 11, { bottom: 600 }),
      piece([group([rect([200, 130], 12), fill(body)], { p: [-30, 0] }), group([rect([150, 8], 4), fill(c.sky, 35)], { p: [-40, -30] }), group([rect([110, 8], 4), fill(c.sky, 25)], { p: [-60, -10] }), group([rect([170, 2], 1), fill(c.sky, 30)], { p: [-30, 14] }), star(-90, 38, 1.4), star(-60, 38, 1.4), star(-30, 38, 1.4), ...dots],
        { p: [[0, [-200, 240]], [40, [190, 240]]], r: [[0, -18], [40, -5]] }),
      piece([group([rect([70, 130], 12), fill(body)], { p: [0, 0] }), group([rect([10, 60], 5), fill(c.sky, 35)], { p: [0, 0] })],
        { p: [[0, [-65, 240]], [40, [325, 240]], [60, [325, 240]], [110, [360, 820]]], r: [[0, -18], [40, -5], [60, -5], [110, 50]] }),
      Array.from({ length: 10 }, (_, i) => {
        const a = sparks() * Math.PI * 2, d = 70 + sparks() * 90
        return piece(group([path([[0, -7], [2, -2], [7, 0], [2, 2], [0, 7], [-2, 2], [-7, 0], [-2, -2]]), fill(c.glow)]),
          { p: [[0, [190, 240]], [50, [190, 240]], [80, [190 + Math.cos(a) * d, 240 + Math.sin(a) * d]]], o: [[0, 0], [50, 0], [56, 100], [95, 0]], s: [[50, [40, 40]], [80, [130, 130]]] })
      }),
    ]
  },

  // A dashed route draws itself from home to somewhere else, the plane flying it, past the clouds.
  Trip: c => {
    const route = [[40, 560], [100, 400], [200, 380], [260, 260], [320, 150]]
    const along = [], n = 24
    for (let k = 0; k <= n; k++) {
      const u = k / n, seg = Math.min(route.length - 2, Math.floor(u * (route.length - 1))), f = u * (route.length - 1) - seg
      const a = route[Math.max(0, seg - 1)], b = route[seg], d = route[seg + 1], e = route[Math.min(route.length - 1, seg + 2)]
      const cr = (p0, p1, p2, p3, t) => .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
      along.push([Math.round(u * 90), [cr(a[0], b[0], d[0], e[0], f), cr(a[1], b[1], d[1], e[1], f)]])
    }
    const pin = (p, from) => piece([group([ellipse([22, 22]), fill(c.glow)]), group([ellipse([8, 8]), fill(c.sky)])], { p, s: [[from, [0, 0]], [from + 8, [130, 130]], [from + 14, [100, 100]]] })
    const cloud = (y, from, to, size) => piece(group([group([ellipse([60, 40]), fill(c.ink, 75)]), group([ellipse([44, 34]), fill(c.ink, 75)], { p: [-30, 6] }), group([ellipse([40, 30]), fill(c.ink, 75)], { p: [28, 8] })]), { p: [[0, [from, y]], [120, [to, y]]], s: size })
    const plane = group([
      path([[26, 0], [14, -4], [-18, -4], [-24, -10], [-28, -10], [-24, 0], [-28, 10], [-24, 10], [-18, 4], [14, 4]]), fill(c.ink),
      group([path([[6, 0], [-6, -24], [-12, -24], [-4, 0], [-12, 24], [-6, 24]]), fill(mix(c.ink, c.sky, .25))]),
    ])
    return [
      sun(c, [290, 120], [290, 100], 70),
      cloud(200, 420, -80, [100, 100]), cloud(450, -60, 420, [80, 80]), cloud(320, 300, -120, [60, 60]),
      piece(group([curve(route), trim([[0, 0], [90, 100]]), stroke(c.ink, 3, { opacity: 70, dash: [8, 10] })])),
      pin(route[0], 0), pin(route[route.length - 1], 88),
      piece(plane, { p: along, turn: true, s: [[0, [80, 80]], [45, [120, 120]], [90, [90, 90]]] }),
    ]
  },

  // Two candles are lit one after the other, their glow filling the dark, a few embers drifting up.
  Candle: c => {
    const flame = (x, lit) => {
      const s = [[0, [0, 0]], [lit, [0, 0]], [lit + 10, [120, 120]]]
      for (let t = lit + 14, k = 0; t <= FRAMES; t += 5, k++) s.push([t, k % 2 ? [92, 112] : [106, 94]])
      return [
        piece(group([ellipse([300, 300]), fill(c.glow, 14)]), { p: [x, 360], s: [[0, [0, 0]], [lit, [0, 0]], [lit + 30, [100, 100]]] }),
        piece([group([path([[0, -34], [12, -6], [10, 6], [0, 12], [-10, 6], [-12, -6]]), fill(c.glow)]), group([ellipse([10, 16]), fill('#ffffff', 90)], { p: [0, 2] })], { p: [x, 380], s }),
      ]
    }
    const candle = (x, tall) => piece([group([rect([34, tall], 6), fill(c.ink)], { p: [0, tall / 2] }), group([rect([3, 12], 1), fill('#3a2a20')], { p: [0, -4] })], { p: [x, 396] })
    const r = seeded(5)
    return [
      stars(c, 18, 9, { bottom: 260 }),
      flame(140, 10), flame(220, 40),
      candle(140, 170), candle(220, 130),
      piece(group([rect([300, 10], 5), fill(mix(c.ink, c.sky, .5))]), { p: [W / 2, 570] }),
      Array.from({ length: 12 }, (_, i) => {
        const x = (i % 2 ? 220 : 140) + (r() - .5) * 20, start = (i % 2 ? 50 : 20) + r() * 50
        return piece(group([ellipse([4, 4]), fill(c.glow)]), { p: [[start, [x, 350]], [Math.min(FRAMES, start + 60), [x + (r() - .5) * 80, 160]]], o: [[0, 0], [start, 0], [start + 6, 100], [Math.min(FRAMES, start + 60), 0]] })
      }),
    ]
  },

  // Balloons rise as a popper bursts confetti up from the bottom.
  Party: c => {
    const colors = [c.glow, '#ff5d8f', '#5ee6c0', '#ffd166', c.ink]
    const r = seeded(13)
    const balloon = (x, y, hue, delay) => piece([
      group([curve([[0, 40], [6, 70], [-4, 100], [2, 130]]), stroke(c.ink, 1.5, { opacity: 60 })]),
      group([path([[0, 34], [-6, 44], [6, 44]]), fill(hue)]),
      group([ellipse([64, 76]), fill(hue)]),
      group([ellipse([12, 20]), fill('#ffffff', 45)], { p: [-14, -14], r: -20 }),
    ], { p: [[0, [x, 900]], [delay, [x, 900]], [delay + 50, [x, y]], [FRAMES, [x + 8, y - 12]]], r: [[delay, -8], [delay + 40, 6], [delay + 80, -4], [FRAMES, 3]] })
    return [
      balloon(70, 210, colors[1], 0), balloon(290, 170, colors[2], 8), balloon(180, 120, colors[0], 16), balloon(250, 300, colors[3], 24), balloon(110, 330, colors[2], 32),
      Array.from({ length: 70 }, () => {
        const a = -Math.PI / 2 + (r() - .5) * 2.1, v = 220 + r() * 360, start = 5 + r() * 15, top = start + 30, end = Math.min(FRAMES, top + 70)
        const peak = [W / 2 + Math.cos(a) * v * .6, 700 + Math.sin(a) * v * 1.2]
        const size = 6 + r() * 7
        return piece(group([rect([size, size * .5], 1), fill(colors[(r() * colors.length) | 0])]),
          { p: [[0, [W / 2, 730]], [start, [W / 2, 730]], [top, peak], [end, [peak[0] + (r() - .5) * 60, peak[1] + 260]]], r: [[start, 0], [end, (r() - .5) * 900]], o: [[0, 0], [start, 0], [start + 1, 100]] })
      }),
    ]
  },

  // A postcard turns over, its stamp lands, and a few lines are written on it, with the view it came from behind.
  Postcard: c => {
    const paper = mix(c.ink, c.glow, .08)
    const lines = [0, 1, 2].map(i => group([curve([[-110, 0], [-70, -5], [-30, 4], [10, -4], [50, 3], [i === 2 ? 70 : 110, -2]]), trim([[0, 0], [40 + i * 18, 0], [62 + i * 18, 100]]), stroke(c.sky, 3, { opacity: 70 })], { p: [-10, 10 + i * 26] }))
    return [
      sun(c, [80, 160], [80, 140], 60),
      hills(c, 420),
      bird(c, [400, 120], [-30, 200], 20, 4),
      piece([
        group([rect([280, 180], 10), fill(paper)]),
        group([rect([2, 140], 1), fill(c.sky, 25)], { p: [60, 0] }),
        ...lines,
        group([group([rect([40, 50], 2), stroke(c.sky, 2, { dash: [3, 3] })]), group([rect([50, 60], 3), fill(c.glow)])], { p: [100, -46], r: 8, s: [[0, [0, 0]], [30, [0, 0]], [38, [130, 130]], [44, [100, 100]]] }),
      ], { p: [W / 2, 250], s: [[0, [0, 100]], [30, [100, 100]]], r: [[0, -10], [30, -3]] }),
    ]
  },
}

// The animation for a look, in a card's colors.
export function sceneFor(look, [sky, glow, ink]) {
  const c = { sky, glow, ink }
  return animation(look, (SCENES[look] ?? SCENES.Classic)(c))
}
