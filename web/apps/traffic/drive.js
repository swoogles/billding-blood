// Runs the traffic (highway/highway.blood) off the page's own thread, a step at a time as the page asks.
const compiled = WebAssembly.compileStreaming(fetch('/highway.wasm'))
const SPARE = 64, FOREVER = 1e9
const COLUMNS = 11, HOLD = 4, TRIP = 10, RINGS = 16, WAYS = 4, RAMPS = 6, NEARS = 5, SHARE = 4, SENT = 5 // as in highway.blood and ramps.blood
// The chance that a driver going past a ramp means to take it, and the share sent down a flooded one whatever they meant to do.
const USUAL = .07, FLOODED = .95
let own, count, room, lanes, segment, tick

async function start(data) {
  ;({ count, segment } = data)
  own = null
  const e = (await WebAssembly.instantiate(await compiled)).exports
  room = count + SPARE
  lanes = data.ways.length / WAYS
  const marks = data.close.length, ramps = data.ramps.length / RAMPS
  const place = {}
  for (const [name, bytes] of Object.entries({ cars: room * COLUMNS * 8, links: room * 16, heads: lanes * 8, news: 16, ways: data.ways.byteLength, ramps: Math.max(8, data.ramps.byteLength), near: Math.max(4, ramps * NEARS * 4), close: marks * 4, out: room * 32, who: room * 4 })) {
    if (!(place[name] = e.blood_alloc(bytes, 16))) throw Error('Not enough memory for that many cars')
  }
  own = { e, marks, exits: ramps, ...place }
  tick = 0
  new Float64Array(e.memory.buffer, own.ways, data.ways.length).set(data.ways)
  new Float64Array(e.memory.buffer, own.ramps, data.ramps.length).set(data.ramps)
  new Uint32Array(e.memory.buffer, own.near, ramps * NEARS).fill(0xffffffff)
  flood(null)
  e.fill(own.cars, room * COLUMNS, own.links, room * 4, own.heads, lanes * 2, own.ways, lanes * WAYS, RINGS, count, data.limit)
  // A while before anyone looks, so they've settled.
  const began = performance.now()
  while (tick < 400 && performance.now() - began < 500) step(data)
}

// Sends nearly everyone down one ramp, or lets them all go where they meant to.
function flood(ramp) {
  const shares = new Float64Array(own.e.memory.buffer, own.ramps, own.exits * RAMPS)
  for (let i = 0; i < own.exits; i++) { shares[i * RAMPS + SHARE] = USUAL; shares[i * RAMPS + SENT] = i === ramp ? FLOODED : 0 }
}

// Where someone riding along is going: the ramp they're on, or the one they'll take and how far it is to it.
function bound(car) {
  const { e } = own, lane = new Uint32Array(e.memory.buffer, own.links, room * 4)[car * 4]
  if (car >= count || lane === 0xffffffff) return null
  if (lane >= RINGS) return { on: lane - RINGS }
  const exit = e.bound(own.cars, room * COLUMNS, own.links, room * 4, own.ways, lanes * WAYS, own.ramps, own.exits * RAMPS, car)
  return exit < 0 ? {} : { exit, far: new Float64Array(e.memory.buffer, own.cars, room * COLUMNS)[car * COLUMNS + TRIP] }
}

function step({ limit, eager, wet }) {
  own.e.drive(own.cars, room * COLUMNS, own.links, room * 4, own.heads, lanes * 2, own.ways, lanes * WAYS, own.ramps, own.exits * RAMPS, own.near, own.exits * NEARS, limit, eager, wet, tick++, .1, own.news, 2)
}

function act(a) {
  const { e } = own, cars = new Float64Array(e.memory.buffer, own.cars, room * COLUMNS)
  if (a.flood !== undefined) flood(a.flood)
  else if (a.hold !== undefined) { if (a.hold < count) cars[a.hold * COLUMNS + HOLD] = a.seconds ?? FOREVER }
  else if (a.free !== undefined) {
    if (a.free < count) cars[a.free * COLUMNS + HOLD] = 0
    else e.unblock(own.links, room * 4, own.heads, lanes * 2, a.free)
  }
  else if (a.lane !== undefined) {
    const links = new Uint32Array(e.memory.buffer, own.links, room * 4)
    let slot = count
    while (slot < room && links[slot * 4] !== 0xffffffff) slot++
    return slot < room && e.block(own.cars, room * COLUMNS, own.links, room * 4, own.heads, lanes * 2, own.ways, lanes * WAYS, slot, a.lane, a.s, a.most ?? 30) > 0
  }
  else if (a.clear) {
    flood(null)
    for (let i = 0; i < count; i++) if (cars[i * COLUMNS + HOLD] > 60) cars[i * COLUMNS + HOLD] = 0
    for (let i = count; i < room; i++) e.unblock(own.links, room * 4, own.heads, lanes * 2, i)
  }
  return true
}

onmessage = async ({ data }) => {
  try {
    if (data.start) await start(data)
    if (!own) return
    const began = performance.now(), done = (data.acts ?? []).map(act)
    for (let i = 0; i < (data.steps ?? 0); i++) step(data)
    const { e } = own, links = new Uint32Array(e.memory.buffer, own.links, room * 4), close = new Uint32Array(e.memory.buffer, own.close, own.marks)
    close.fill(0)
    if (data.close) close.set(data.close.subarray(0, own.marks))
    let here = count
    for (let i = count; i < room; i++) if (links[i * 4] !== 0xffffffff) here++
    const near = e.show(own.cars, room * COLUMNS, own.links, room * 4, own.ways, lanes * WAYS, RINGS, segment, own.close, own.marks, own.out, room * 8, own.who, room)
    // The page gives back the last frame's arrays, so there's nothing to throw away each time.
    const frame = data.frame?.length === room * 8 ? data.frame : new Float32Array(room * 8), who = data.who?.length === room ? data.who : new Uint32Array(room)
    frame.set(new Float32Array(e.memory.buffer, own.out, here * 8))
    who.set(new Uint32Array(e.memory.buffer, own.who, here))
    const [mean, standing] = new Float64Array(e.memory.buffer, own.news, 2)
    postMessage({ round: data.round, moved: data.steps > 0, frame, who, near, here, count, mean, standing, tick, done, bound: data.ride == null ? null : bound(data.ride), ms: performance.now() - began }, [frame.buffer, who.buffer])
  } catch (error) { own = null; postMessage({ round: data.round, error: String(error.message ?? error) }) }
}
