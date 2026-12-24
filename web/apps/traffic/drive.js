// Runs the traffic (highway/highway.blood) off the page's own thread, a step at a time as the page asks.
const compiled = WebAssembly.compileStreaming(fetch('/highway.wasm'))
const SPARE = 64, FOREVER = 1e9
let own, count, room, lanes, around, segment, tick, barriers

async function start(data) {
  ;({ count, lanes, around, segment } = data)
  own = null
  const e = (await WebAssembly.instantiate(await compiled)).exports
  room = count + SPARE
  const marks = Math.ceil(around / segment / 32) + 1
  const place = {}
  for (const [name, bytes] of Object.entries({ cars: room * 64, links: room * 16, heads: lanes * 8, news: 16, close: marks * 4, out: room * 32, who: room * 4 })) {
    if (!(place[name] = e.blood_alloc(bytes, 16))) throw Error('Not enough memory for that many cars')
  }
  own = { e, marks, ...place }
  tick = barriers = 0
  e.fill(own.cars, room * 8, own.links, room * 4, own.heads, lanes * 2, count, around, data.limit)
  // A while before anyone looks, so they've settled.
  const began = performance.now()
  while (tick < 400 && performance.now() - began < 500) step(data)
}

function step({ limit, eager }) {
  own.e.drive(own.cars, room * 8, own.links, room * 4, own.heads, lanes * 2, around, limit, eager, tick++, .1, own.news, 2)
}

function act(a) {
  const { e } = own, cars = new Float64Array(e.memory.buffer, own.cars, room * 8)
  if (a.hold !== undefined) { if (a.hold < count) cars[a.hold * 8 + 4] = a.seconds ?? FOREVER }
  else if (a.free !== undefined) {
    if (a.free < count) cars[a.free * 8 + 4] = 0
    else e.unblock(own.links, room * 4, own.heads, lanes * 2, a.free)
  }
  else if (a.lane !== undefined) {
    const links = new Uint32Array(e.memory.buffer, own.links, room * 4)
    let slot = count
    while (slot < room && links[slot * 4] !== 0xffffffff) slot++
    return slot < room && e.block(own.cars, room * 8, own.links, room * 4, own.heads, lanes * 2, slot, a.lane, a.s, 30, around) > 0
  }
  else if (a.clear) {
    for (let i = 0; i < count; i++) if (cars[i * 8 + 4] > 60) cars[i * 8 + 4] = 0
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
    const near = e.show(own.cars, room * 8, own.links, room * 4, lanes, around, segment, own.close, own.marks, own.out, room * 8, own.who, room)
    // The page gives back the last frame's arrays, so there's nothing to throw away each time.
    const frame = data.frame?.length === room * 8 ? data.frame : new Float32Array(room * 8), who = data.who?.length === room ? data.who : new Uint32Array(room)
    frame.set(new Float32Array(e.memory.buffer, own.out, here * 8))
    who.set(new Uint32Array(e.memory.buffer, own.who, here))
    const [mean, standing] = new Float64Array(e.memory.buffer, own.news, 2)
    postMessage({ round: data.round, moved: data.steps > 0, frame, who, near, here, count, mean, standing, tick, done, ms: performance.now() - began }, [frame.buffer, who.buffer])
  } catch (error) { own = null; postMessage({ round: data.round, error: String(error.message ?? error) }) }
}
