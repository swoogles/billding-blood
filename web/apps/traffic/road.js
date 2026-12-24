// Where the highway runs: one long loop that winds in and out around a town, on gentle hills.
// Metres, with x east, y north and z up.
export const LANES = 8, STRETCH = 32
const LANE = 3.6, MEDIAN = 5

// The same sum as in scene.js, where the graphics chip does it.
export const ground = (x, y) => 22 * Math.sin(x * .0011 + 1.3) * Math.cos(y * .0009 + .4) + 9 * Math.sin(x * .0031 + y * .0022)
export const RAISED = 4

// A loop `around` metres long. The longer it is the more it winds, so neighboring parts stay about as far apart.
export function highway(around) {
  const wide = (-4.3 + Math.sqrt(4.3 ** 2 + 4 * .0119 * around)) / (2 * .0119)
  const folds = Math.max(3, Math.round(wide / 108)), corners = []
  const turn = (middle, r, a, way) => { for (let k = -6; k <= 6; k++) { const t = k * Math.PI / 12; corners.push([middle * Math.cos(a) + r * (Math.cos(t) * way * Math.cos(a) - Math.sin(t) * Math.sin(a)), middle * Math.sin(a) + r * (Math.cos(t) * way * Math.sin(a) + Math.sin(t) * Math.cos(a))]) } }
  for (let i = 0; i < folds; i++) {
    const a = 2 * Math.PI * i / folds, half = Math.PI / 2 / folds
    const out = 1 - .11 * (1 + Math.sin(a * 3 + 1)) - (i % 2 ? .07 : 0), into = .36 + .05 * Math.sin(a * 2)
    // Round the outside, back in, and round towards the next fold.
    turn(out / (1 + Math.sin(half)), out * Math.sin(half), a, 1)
    turn(into / (1 - Math.sin(half)), into * Math.sin(half), a + 2 * half, -1)
  }
  const n = Math.max(STRETCH * 8, Math.round(around / 6 / STRETCH) * STRETCH)
  let line = evenly(corners, n)
  // Rounding the corners off, about as much as the tightest turn has room for.
  const span = Math.max(2, Math.round(n * .36 * Math.PI / folds * .4 / lengthOf(line) / 2))
  for (let pass = 0; pass < 3; pass++) line = smooth(line, span)
  // Then a swirl, so nothing is quite straight.
  line = evenly(line.map(([x, y]) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x) + .28 * Math.sin(r * 5.5)
    const u = r * Math.cos(a), v = r * Math.sin(a)
    return [u * 1.06 + .1 * Math.sin(2.9 * v + 1), v * .97 + .1 * Math.sin(2.6 * u)]
  }), n)
  const scale = around / lengthOf(line), points = new Float32Array(n * 4)
  let reach = 0
  line.forEach(([x, y], i) => {
    points.set([x * scale, y * scale, ground(x * scale, y * scale) + RAISED, 0], i * 4)
    reach = Math.max(reach, Math.hypot(x, y) * scale)
  })
  return { n, around, segment: around / n, points, reach }
}

const lengthOf = line => line.reduce((sum, p, i) => sum + Math.hypot(line[(i + 1) % line.length][0] - p[0], line[(i + 1) % line.length][1] - p[1]), 0)

// `n` points the same distance apart round a closed line.
function evenly(line, n) {
  const step = lengthOf(line) / n, out = []
  let i = 0, gone = 0
  for (let k = 0; k < n; k++) {
    for (;;) {
      const a = line[i % line.length], b = line[(i + 1) % line.length], far = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (gone + far >= k * step || i >= line.length * 2) {
        const t = far ? Math.min(1, (k * step - gone) / far) : 0
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
        break
      }
      gone += far
      i++
    }
  }
  return out
}

function smooth(line, span) {
  const n = line.length, out = new Array(n), wide = 2 * span + 1
  let x = 0, y = 0
  for (let i = -span; i <= span; i++) { const p = line[(i + n * 8) % n]; x += p[0]; y += p[1] }
  for (let i = 0; i < n; i++) {
    out[i] = [x / wide, y / wide]
    const off = line[(i - span + n * 8) % n], on = line[(i + span + 1) % n]
    x += on[0] - off[0]
    y += on[1] - off[1]
  }
  return out
}

// A place on the road, `along` pieces from its start and `x` metres right of its middle, and which way it runs there.
export function spot(road, along, x) {
  const { points: p, n } = road, k = Math.floor(along), t = along - k, at = i => ((k + i) % n + n) % n * 4
  const z = at(-1), a = at(0), b = at(1), c = at(2)
  let dx = (p[b] - p[z]) * (1 - t) + (p[c] - p[a]) * t, dy = (p[b + 1] - p[z + 1]) * (1 - t) + (p[c + 1] - p[a + 1]) * t, dz = (p[b + 2] - p[z + 2]) * (1 - t) + (p[c + 2] - p[a + 2]) * t
  const far = Math.hypot(dx, dy, dz), flat = Math.hypot(dx, dy)
  const right = [dy / flat, -dx / flat, 0]
  return { at: [0, 1, 2].map(i => p[a + i] * (1 - t) + p[b + i] * t + right[i] * x), way: [dx / far, dy / far, dz / far], right }
}

// Metres right of the middle, for a lane. The first four go one way, the outermost first, and the rest come back on the other side.
export const across = lane => lane < LANES / 2 ? MEDIAN / 2 + LANE * (LANES / 2 - .5 - lane) : -MEDIAN / 2 - LANE * (LANES - .5 - lane)
