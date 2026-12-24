const capacity = 26000
const engine = WebAssembly.instantiateStreaming(fetch('/physics.wasm')).then(({ instance }) => {
  const e = instance.exports
  return { e, p: e.blood_alloc(capacity * 64, 16), q: e.blood_alloc(capacity * 32, 16) }
})

// Dimensionless preview presets. Every restart uses the same initial conditions.
function seed(data, scene) {
  let state = 48192
  const random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < data.length; i += 8) {
    const side = i % 16 ? -1 : 1
    data[i+6] = 8/data.length
    data[i+7] = i/8+1
    if (scene === 'binary') {
      data.set([side * .5, 0, 0, 0, side * .5, 0], i)
      continue
    }
    const pair = scene === 'pair', cold = scene === 'collapse'
    const r = Math.sqrt(random()) * (pair ? .38 : .92), angle = random() * 2 * Math.PI
    const x = r * Math.cos(angle), y = r * Math.sin(angle)
    const z = (random() - .5) * (cold ? 1 : .11)
    const spin = cold ? 0 : Math.sqrt((pair ? .5 : 1) / ((pair ? .38 : .92) ** 2 * (r + .06)))
    data.set([x + (pair ? side * .68 : 0), y + (pair ? side * .16 : 0), z,
      -y * spin - (pair ? side * .24 : 0), x * spin + (pair ? side * .21 : 0), 0], i)
  }
}

let tick = 0, count = 0, serial = 0, merges = 0, unit = 1
onmessage = async ({ data }) => {
  try {
    const { e, p, q } = await engine
    const { scene, steps, gravity, reset, buffer, theta, showTree, launch, merging } = data
    if (reset) {
      count = scene === 'empty' ? 0 : data.count
      if (!Number.isInteger(count) || count < 0 || count > capacity) throw Error('Invalid body count')
      tick = merges = 0
      serial = count
      unit = 1/Math.max(1, count)
      seed(new Float64Array(e.memory.buffer, p, count*8), scene)
    }
    if (data.edit) {
      const bodies = new Float64Array(e.memory.buffer, p, count*8)
      const { id, remove, changes } = data.edit
      for (let j = 0; j < bodies.length; j += 8) {
        if (bodies[j+7] !== id) continue
        if (remove) {
          bodies.copyWithin(j, j+8)
          count--
        } else {
          for (const [i,v] of changes) bodies[j+i] = i === 6 ? v*unit : v
        }
        break
      }
    }
    if (launch && count < capacity) {
      new Float64Array(e.memory.buffer, p+count*64, 8).set([...launch.pose, unit*launch.mass, ++serial])
      count++
    }
    let cells
    const start = performance.now()
    const boxLength = showTree ? 4 * Math.max(1,count) : 4
    const contact = merging ? Math.min(.035, .07*Math.cbrt(unit)) : 0
    for (let i = 0; i < Math.max(1, steps); i++) {
      const result = e.advance(p, count*8, q, boxLength, steps ? .004 : 0, gravity, theta, contact, data.followed ?? 0)
      cells = Number(result >> 32n)
      const live = Number(result & 0xffffffffn)
      merges += count-live
      count = live
    }
    tick += steps
    const ms = performance.now() - start
    const n = count * 8
    const length = (n + boxLength) * 4
    const frame = new Float32Array(buffer?.byteLength >= length ? buffer : new ArrayBuffer(length))
    frame.set(new Float64Array(e.memory.buffer, p, n))
    frame.set(new Float64Array(e.memory.buffer, q, boxLength), n)
    postMessage({ frame, cells, tick, count, boxLength, steps, ms, unit, merges, full: count >= capacity }, [frame.buffer])
  } catch (error) { postMessage({ error: error.message }) }
}
