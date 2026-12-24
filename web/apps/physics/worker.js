const capacity = 25000
const engine = WebAssembly.instantiateStreaming(fetch('/physics.wasm')).then(({ instance }) => {
  const e = instance.exports
  return { e, p: e.blood_alloc(capacity * 48, 16), q: e.blood_alloc(capacity * 32, 16) }
})

// Dimensionless preview presets. Every restart uses the same initial conditions.
function seed(data, scene) {
  let state = 48192
  const random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < data.length; i += 6) {
    const side = i % 12 ? -1 : 1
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

let tick = 0
onmessage = async ({ data }) => {
  try {
    const { e, p, q } = await engine
    const { count, scene, steps, gravity, reset, buffer, theta, showTree } = data
    if (!Number.isInteger(count) || count < 1 || count > capacity) throw Error('Invalid body count')
    const n = count * 6
    if (reset) {
      tick = 0
      seed(new Float64Array(e.memory.buffer, p, n), scene)
    }
    let cells
    const start = performance.now()
    const boxLength = showTree ? 4 * count : 4
    for (let i = 0; i < Math.max(1, steps); i++) {
      cells = e.advance(p, n, q, boxLength, steps ? .004 : 0, gravity, theta)
    }
    tick += steps
    const ms = performance.now() - start
    const length = (n + boxLength) * 4
    const frame = new Float32Array(buffer?.byteLength >= length ? buffer : new ArrayBuffer(length))
    frame.set(new Float64Array(e.memory.buffer, p, n))
    frame.set(new Float64Array(e.memory.buffer, q, boxLength), n)
    postMessage({ frame, cells, tick, count, boxLength, steps, ms }, [frame.buffer])
  } catch (error) { postMessage({ error: error.message }) }
}
