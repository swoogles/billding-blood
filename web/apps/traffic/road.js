// Where the roads run: one long loop that winds in and out around a town on gentle hills, a ring road on pillars that bridges
// every arm of it, and cloverleaf interchanges between them. Metres, with x east, y north and z up.
//
// Every road's points are in one long list, about 6 metres apart, with a few spare at each end so nothing has to know where a road stops.
// A place is a piece of that list, counting from its start, and metres right of the middle.
export const LANES = 8, STRETCH = 32
const LANE = 3.6, MEDIAN = 5, PAD = 10
// From the middle of a road to its outermost lane and to its edge, and to where a ramp is clear of it.
const OUTER = MEDIAN / 2 + 3.5 * LANE, EDGE = 18.6, CLEAR = 24
// The pieces a ramp takes to peel away from one road, and to close in on the next.
const PEEL = 11, CLOSE = 15
const RING = .56 // of the way out, where the arms of the loop run straight in and out

// The same sum as in scene.js, where the graphics chip does it.
export const ground = (x, y) => 22 * Math.sin(x * .0011 + 1.3) * Math.cos(y * .0009 + .4) + 9 * Math.sin(x * .0031 + y * .0022)
export const RAISED = 4
const BRIDGE = 7.5 // how much higher the ring road is

// Each point also says how deep its road is there, and one more thing: how far a ramp's middle is past the edge of the road beside it,
// or, for the others, 1 where there's no room for a lamp. scene.js takes them apart again.
const pack = (deep, more) => Math.round(deep * 10) * 256 + Math.min(200, Math.max(0, more + 32))

// Roads `total` metres long together, not counting ramps. The longer they are the more the loop winds, so its arms stay about as far apart.
export function highway(total) {
  const wide = (-8 + Math.sqrt(64 + 4 * .00525 * total)) / (2 * .00525)
  const folds = Math.max(3, Math.round(wide / 240)), corners = []
  const turn = (middle, r, a, way) => { for (let k = -6; k <= 6; k++) { const t = k * Math.PI / 12; corners.push([middle * Math.cos(a) + r * (Math.cos(t) * way * Math.cos(a) - Math.sin(t) * Math.sin(a)), middle * Math.sin(a) + r * (Math.cos(t) * way * Math.sin(a) + Math.sin(t) * Math.cos(a))]) } }
  for (let i = 0; i < folds; i++) {
    const a = 2 * Math.PI * i / folds, half = Math.PI / 2 / folds
    const out = 1 - .11 * (1 + Math.sin(a * 3 + 1)) - (i % 2 ? .07 : 0), into = .36 + .05 * Math.sin(a * 2)
    // Round the outside, back in, and round towards the next fold.
    turn(out / (1 + Math.sin(half)), out * Math.sin(half), a, 1)
    turn(into / (1 - Math.sin(half)), into * Math.sin(half), a + 2 * half, -1)
  }
  const rough = Math.max(STRETCH * 8, Math.round(total / 6 / STRETCH) * STRETCH)
  let line = evenly(corners, rough)
  // Rounding the corners off, about as much as the tightest turn has room for.
  const span = Math.max(2, Math.round(rough * .36 * Math.PI / folds * .4 / lengthOf(line) / 2))
  for (let pass = 0; pass < 3; pass++) line = smooth(line, span)
  // Then a swirl, so nothing is quite straight.
  const swirl = ([x, y]) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x) + .18 * Math.sin(r * 5.5 + 1.63)
    const u = r * Math.cos(a), v = r * Math.sin(a)
    return [u * 1.06 + .07 * Math.sin(2.9 * v + 1), v * .97 + .07 * Math.sin(2.6 * u)]
  }
  const outside = line.map(([x, y]) => Math.hypot(x, y) > RING)
  const meets = line.filter((_, i) => outside[i] !== outside[(i + 1) % line.length]).map(swirl)
  const loop = line.map(swirl), ring = Array.from({ length: 2000 }, (_, i) => swirl([RING * Math.cos(i * Math.PI / 1000), RING * Math.sin(i * Math.PI / 1000)]))
  const scale = total / (lengthOf(loop) + lengthOf(ring))
  const whole = metres => Math.max(4, Math.round(metres / 6 / STRETCH)) * STRETCH
  const n = whole(lengthOf(loop) * scale), segment = lengthOf(loop) * scale / n, m = Math.round(lengthOf(ring) * scale / segment / STRETCH) * STRETCH
  const roads = [evenly(loop, n), evenly(ring, m)].map((line, i) => {
    const at = line.map(([x, y]) => [x * scale, y * scale, ground(x * scale, y * scale) + RAISED + i * BRIDGE])
    return { ramp: false, n: at.length, at, lane: i * LANES, deep: i ? 1.5 : 9, more: at.map(() => 0) }
  })
  const [low, high] = roads, crossings = []
  const ramps = [], centers = [], step = Math.max(3, Math.floor(meets.length / 12))
  for (const [x, y] of meets) crossings.push([x * scale, y * scale])
  crossings.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]))
  let first = 0
  for (let i = 0, last = -step; i < crossings.length && centers.length < 12; i++) {
    if (i - last < step || (centers.length && i + step > crossings.length + first)) continue
    const made = cloverleaf(low, high, crossings[i], segment)
    if (!made) continue
    if (!centers.length) first = i
    last = i
    centers.push(crossings[i])
    ramps.push(...made.map(r => ({ ...r, junction: centers.length - 1 })))
  }
  // Below about 10,000 cars the loop is round lobes with no straight arms, so no whole cloverleaf fits. Each crossing gets what does.
  const used = []
  if (!centers.length) for (const c of crossings) {
    if (used.some(d => Math.hypot(c[0] - d[0], c[1] - d[1]) < 400)) continue
    const made = cloverleaf(low, high, c, segment, ramps)
    if (!made) continue
    used.push(c)
    // Looking at its ramps, which may be some way from where the roads cross.
    const free = made.flatMap(r => r.free)
    centers.push([0, 1].map(k => free.reduce((sum, p) => sum + p[k], 0) / free.length))
    ramps.push(...made.map(r => ({ ...r, junction: centers.length - 1 })))
  }
  // Nothing on the lower road may stick up through a bridge.
  const under = new Set(), cell = (x, y) => Math.floor(x / 40) * 100003 + Math.floor(y / 40)
  for (const [x, y] of crossings) for (const dx of [-40, 0, 40]) for (const dy of [-40, 0, 40]) under.add(cell(x + dx, y + dy))
  low.at.forEach((p, i) => { if (under.has(cell(p[0], p[1]))) low.more[i] = 1 })

  roads.push(...ramps.map((r, i) => ({ ...r, ramp: true, n: r.at.length - 2 * PAD - 1, lane: LANES * 2 + i })))
  let next = 0
  for (const r of roads) { r.first = next + STRETCH; next = Math.ceil((r.first + r.n + PAD + 1) / STRETCH) * STRETCH }
  next += STRETCH
  const points = new Float32Array(next * 4)
  let reach = 0
  for (const r of roads) {
    for (let k = -STRETCH; k < Math.ceil((r.n + PAD + 1) / STRETCH) * STRETCH; k++) {
      const i = r.ramp ? Math.min(r.at.length - 1, Math.max(0, k + PAD)) : ((k % r.n) + r.n) % r.n
      const [x, y, z] = r.at[i]
      points.set([x, y, z, pack(r.ramp ? r.depth[i] : r.deep, r.more[i])], (r.first + k) * 4)
      reach = Math.max(reach, Math.hypot(x, y))
    }
    delete r.at
    delete r.more
    delete r.depth
  }
  // What highway/highway.blood wants to know: for each lane how long it is, how far round, how fast it may be taken and where its road
  // starts, and for each ramp where it leaves and joins, and two shares drive.js sets.
  const lanes = roads.flatMap(r => Array(r.ramp ? 1 : LANES).fill([r.n * segment, r.n * segment + (r.ramp ? 2000 : 0), r.fast ?? 100, r.first]))
  return { n: next, segment, points, reach, roads, centers, crossings, around: roads.slice(0, 2).reduce((sum, r) => sum + r.n, 0) * segment, ways: new Float64Array(lanes.flat()), ramps: new Float64Array(ramps.flatMap(r => [r.from, r.leave, r.to, r.join, 0, 0])) }
}

// ---- Interchanges ----

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))

// A road as those going one way along it have it: `along` in pieces in their direction, from the one nearest a place.
function going(road, near, way) {
  let best = 0, least = Infinity
  road.at.forEach((p, i) => { const d = Math.hypot(p[0] - near[0], p[1] - near[1]); if (d < least) { least = d; best = i } })
  const at = k => road.at[(((best + k * way) % road.n) + road.n) % road.n]
  // Where someone is `along` from there and `off` to the right of the middle, and which way they're heading.
  const pose = (along, off) => {
    const k = Math.floor(along), t = along - k, [z, a, b, c] = [at(k - 1), at(k), at(k + 1), at(k + 2)]
    const dx = (b[0] - z[0]) * (1 - t) + (c[0] - a[0]) * t, dy = (b[1] - z[1]) * (1 - t) + (c[1] - a[1]) * t, far = Math.hypot(dx, dy)
    return { x: a[0] + (b[0] - a[0]) * t + dy / far * off, y: a[1] + (b[1] - a[1]) * t - dx / far * off, z: a[2] + (b[2] - a[2]) * t, dx: dx / far, dy: dy / far, heading: Math.atan2(dy, dx) }
  }
  // Metres from the start of its lane, as highway/highway.blood counts them.
  const s = k => { const i = (((best + k * way) % road.n) + road.n) % road.n; return way > 0 ? i : (road.n - i) % road.n }
  return { road, way, pose, s, lane: road.lane + (way > 0 ? 0 : LANES / 2) }
}

// Turns right by `angle`, easing in and out of the bend, in steps of a metre. Starts at `from`.
function bend(from, angle, radius, straight, lobes) {
  const ease = 30, each = angle / lobes, arc = each * radius + ease, out = [[from.x, from.y]]
  let { x, y, heading } = from
  const total = arc * lobes + straight * (lobes - 1), steps = Math.round(total), dt = total / steps
  for (let i = 0; i < steps; i++) {
    const s = (i + .5) * dt, u = s < arc ? s : s > total - arc ? total - s : -1
    const k = u < 0 ? 0 : Math.min(1, u / ease, lobes > 1 ? (arc - u) / ease : (total - s) / ease) / radius
    heading -= k * dt
    x += Math.cos(heading) * dt
    y += Math.sin(heading) * dt
    out.push([x, y])
  }
  return out
}

// Slides both ends along their roads until a bend like that joins them.
function joined(a, b, start, end, segment, radius, straight, lobes) {
  let from = start / segment, to = end / segment
  for (let i = 0; i < 40; i++) {
    const p = a.pose(from, CLEAR), q = b.pose(to, CLEAR)
    let angle = wrap(p.heading - q.heading)
    if (angle < 0) angle += 2 * Math.PI
    const line = bend(p, angle, radius, straight, lobes), [x, y] = sub([q.x, q.y], line.at(-1))
    // How far to move each end to close what's left.
    const cross = p.dy * q.dx - p.dx * q.dy
    if (Math.abs(cross) < .5) return null
    const da = (y * q.dx - x * q.dy) / cross, db = (y * p.dx - x * p.dy) / cross
    from += Math.max(-25, Math.min(25, da)) / segment
    to += Math.max(-25, Math.min(25, db)) / segment
    if (Math.hypot(da, db) < .01) return finished(a, b, Math.round(from), Math.round(to), line, segment)
  }
  return null
}

// The whole ramp: along the first road while it peels away, over the bend, and along the second while it closes in.
function finished(a, b, from, to, line, segment) {
  const p = a.pose(from, CLEAR), q = b.pose(to, CLEAR), long = line.length - 1, n = Math.round(long / segment)
  const first = [p.x - line[0][0], p.y - line[0][1]], last = [q.x - line[long][0], q.y - line[long][1]]
  const at = [], more = [], ease = t => { const u = Math.min(1, Math.max(0, t)); return u * u * u * (u * (u * 6 - 15) + 10) }
  const beside = (g, k, t) => { const off = OUTER + (CLEAR - OUTER) * ease(t), r = g.pose(k, off); at.push([r.x, r.y, r.z]); more.push(off - EDGE) }
  for (let k = -PEEL - PAD; k < 0; k++) beside(a, from + k, (k + PEEL) / PEEL)
  const height = r => r.z - ground(r.x, r.y)
  for (let k = 0; k <= n; k++) {
    const t = k / n, i = Math.min(long - 1, Math.floor(t * long)), u = t * long - i, e = ease(t)
    const [x, y] = [0, 1].map(c => line[i][c] * (1 - u) + line[i + 1][c] * u + first[c] * (1 - e) + last[c] * e)
    at.push([x, y, ground(x, y) + height(p) * (1 - e) + height(q) * e])
    more.push(k < n ? 150 : CLEAR - EDGE)
  }
  for (let k = 1; k <= CLOSE + PAD; k++) beside(b, to + k, (CLOSE - k) / CLOSE)
  return { at, more, free: at.slice(PEEL + PAD, PEEL + PAD + n + 1), from: a.lane, leave: a.s(from - PEEL) * segment, to: b.lane, join: b.s(to + CLOSE) * segment }
}

// Every way from each road to the other: right turns round the outside, and left turns by going three quarters of the way round to the right.
// Given the ramps `taken` already, it makes whichever ways fit, tighter if they must, rather than all or none.
function cloverleaf(low, high, center, segment, taken) {
  const some = !!taken
  const all = [going(low, center, 1), going(low, center, -1), going(high, center, 1), going(high, center, -1)]
  const near = [low, high].map(r => r.at.filter(p => Math.abs(p[0] - center[0]) < 700 && Math.abs(p[1] - center[1]) < 700))
  const apart = (line, others, least) => line.every(p => others.every(q => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > least * least))
  // Where the roads cross at a slant, a ramp running beside one may come up against the other, which it may only pass under at the bridge.
  const off = (line, road) => apart(line.filter(p => Math.hypot(p[0] - center[0], p[1] - center[1]) > 60), road, CLEAR - 1.5)
  const beside = r => off(r.at.slice(0, PEEL + PAD), near[r.to < LANES ? 0 : 1]) && off(r.at.slice(-CLOSE - PAD), near[r.from < LANES ? 0 : 1])
  const clear = r => near.every(road => apart(r.free, road, CLEAR - 1.5)) && (!some || (beside(r) && taken.every(t => apart(r.at, t.at, 11))))
  const ramps = [], loops = []
  // How fast each may be taken goes with the square root of how tight it is.
  for (const a of all) for (const b of all) {
    if (a.road === b.road || wrap(a.pose(0, 0).heading - b.pose(0, 0).heading) > 0) continue
    let made = null
    for (const [radius, start] of some ? [[50, 75], [42, 65], [35, 55]] : [[50, 75]]) {
      const r = joined(a, b, start, -start, segment, radius, 0, 1)
      if (r && clear(r)) { made = { ...r, fast: 13 * Math.sqrt(radius / 50) }; break }
    }
    if (made) loops.push(made)
    else if (!some) return null
  }
  for (const a of all) for (const b of all) {
    if (a.road === b.road || wrap(a.pose(0, 0).heading - b.pose(0, 0).heading) < 0) continue
    let made = null
    for (const radius of some ? [75, 60, 48] : [75]) for (let straight = 60; straight < 330 && !made; straight += 15) {
      const r = joined(a, b, -200 - straight * .3, 200 + straight * .3, segment, radius, straight, 2)
      if (r && (some ? [...loops, ...ramps] : loops).every(l => apart(r.free, l.free, 11)) && (!some || clear(r))) made = { ...r, fast: 21 * Math.sqrt(radius / 75) }
    }
    if (made && clear(made)) ramps.push(made)
    else if (!some) return null
  }
  const out = [...loops, ...ramps]
  if (!out.length) return null
  // On solid ground, except where another road runs underneath.
  for (const r of out) r.depth = r.at.map(([x, y, z]) => near[0].some(q => z - q[2] > 4 && Math.hypot(q[0] - x, q[1] - y) < 27) ? 1.5 : Math.max(2, z - ground(x, y) + 1.5))
  return out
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

// A place on the roads, `along` pieces from the start of the list and `x` metres right of the middle, and which way the road runs there.
export function spot(road, along, x) {
  const { points: p, n } = road, k = Math.floor(along), t = along - k, at = i => Math.min(n - 1, Math.max(0, k + i)) * 4
  const z = at(-1), a = at(0), b = at(1), c = at(2)
  let dx = (p[b] - p[z]) * (1 - t) + (p[c] - p[a]) * t, dy = (p[b + 1] - p[z + 1]) * (1 - t) + (p[c + 1] - p[a + 1]) * t, dz = (p[b + 2] - p[z + 2]) * (1 - t) + (p[c + 2] - p[a + 2]) * t
  const far = Math.hypot(dx, dy, dz) || 1, flat = Math.hypot(dx, dy) || 1
  const right = [dy / flat, -dx / flat, 0]
  return { at: [0, 1, 2].map(i => p[a + i] * (1 - t) + p[b + i] * t + right[i] * x), way: [dx / far, dy / far, dz / far], right }
}

// Metres right of the middle, for a lane. The first four go one way, the outermost first, and the rest come back on the other side.
export const across = lane => lane < LANES / 2 ? MEDIAN / 2 + LANE * (LANES / 2 - .5 - lane) : -MEDIAN / 2 - LANE * (LANES - .5 - lane)
