importScripts('/wasm.js')
let engine, capacity
async function allocate(size) {
  if (engine && capacity === size) return
  gpu?.dispose()
  gpu = null
  engine = null
  const e = await loadWasm('/physics.wasm')
  const p = e.blood_alloc(size * 64, 16), q = e.blood_alloc(size * 32, 16)
  if (!p || !q) throw Error('Insufficient simulation memory')
  capacity = size
  engine = { e, p, q }
}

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
let gpu, unavailable = !navigator.gpu
// Why the GPU is or isn't in use, for the controls. A phone has no console to read.
let gpuNote = unavailable ? 'WebGPU is off: this browser does not offer it here' : ''
const profile = new Map()
// What the page hasn't been shown yet: the state after the last step.
let report = null
// A step waits on the GPU, and the page can ask for the next one meanwhile. Take them in turn.
let turn = Promise.resolve()
onmessage = ({ data }) => { turn = turn.then(() => handle(data)) }
async function handle(data) {
  try {
    const { scene, steps, gravity, reset, buffer, theta, showTree, launch, merging } = data
    if (reset) {
      count = scene === 'empty' ? 0 : data.count
      if (!Number.isInteger(count) || count < 0 || count > 1000000) throw Error('Invalid body count')
      await allocate(Math.max(101000,count+1000))
      tick = merges = 0
      serial = count
      unit = 1/Math.max(1, count)
    }
    const { e, p, q } = engine
    if (reset) seed(new Float64Array(e.memory.buffer, p, count*8), scene)
    if (reset && count > 2) e.sort_bodies(p, count*8)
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
    const show = about => {
      const n = count * 8, length = (n + boxLength) * 4
      const frame = new Float32Array(buffer?.byteLength >= length ? buffer : new ArrayBuffer(length))
      frame.set(new Float64Array(e.memory.buffer, p, n))
      frame.set(new Float64Array(e.memory.buffer, q, boxLength), n)
      postMessage({ ...about, frame, boxLength }, [frame.buffer])
    }
    let cells, backend = 'Blood', tree = 0, wait = 0
    const start = performance.now()
    const boxLength = showTree ? 4 * Math.max(1,count) : 4
    const contact = merging ? Math.min(.035, .07*Math.cbrt(unit)) : 0
    // Auto compares complete step times, including tree upload and readback.
    // Merging still needs the CPU tree and stays entirely in Blood.
    const key = `${scene}:${data.count}:${theta}:${!!showTree}`
    if (!profile.has(key)) profile.set(key, { cpu:[], gpu:[] })
    const times = profile.get(key)
    const large = capacity > 101000
    // Four steps on the CPU to compare with would take too long above 100k.
    const auto = !large && data.solver === 'auto' && count >= 10000
    const eligible = steps && !merging && !unavailable && count > 0 && (auto || data.solver === 'gpu' || large && data.solver === 'auto')
    if (eligible && !gpu) {
      try {
        if (typeof createGravity === 'undefined') importScripts('/gravity.js')
        gpu = await createGravity(e,capacity,data.batch ?? (data.mobile ? 4096 : Infinity),data.leaf,data.mobile && !data.batch)
        gpuNote = `WebGPU ready: ${gpu.chip}`
      } catch (error) {
        unavailable = true
        gpuNote = `WebGPU failed to start: ${error.message}`
        console.warn('Using Blood gravity:', error.message)
      }
    }
    // While a big scene plays, hand over the last step's result as the GPU works on this one. The
    // page is a step behind until it pauses, and asks once more then.
    let shown = false
    const during = data.playing && large && steps === 1 && report ? () => { shown = true; show(report) } : null
    for (let i = 0; i < Math.max(1, steps); i++) {
      // Nothing moves, so there's no need for a tree, and a million bodies' would take 200 MB.
      if (!steps && large) {
        cells = reset ? 0 : report?.cells ?? 0
        backend = reset ? 'Blood' : report?.backend ?? 'Blood'
        break
      }
      // A finger held on the screen: one more pull, ahead of the step that uses it.
      if (steps && data.hole) e.pull(p, count*8, ...data.hole, .004, gravity)
      const begin = performance.now()
      const sample = eligible && auto && times.gpu.length < 6
      if (eligible && gpu && (!auto || (sample ? times.cpu.length >= 4 : times.faster))) {
        let solved = 0
        try { solved = await gpu(p,count,q,boxLength,theta,gravity,during) }
        catch (error) {
          unavailable = true
          gpuNote = `WebGPU stopped (${gpu.chip}): ${error.message}`
          gpu.dispose()
          gpu = null
          console.warn('Using Blood gravity:', error.message)
        }
        if (solved) {
          if (sample) {
            times.gpu.push(performance.now()-begin)
            if (times.gpu.length === 6) {
              const median = samples => samples.slice(1).sort((a,b)=>a-b)[Math.floor((samples.length-1)/2)]
              const c = median(times.cpu), g = median(times.gpu)
              times.faster = g < c
              gpuNote = `Auto chose ${g < c ? 'WebGPU' : 'Blood'}: CPU ${c.toFixed(0)} ms, GPU ${g.toFixed(0)} ms (${gpu.chip})`
            }
          }
          cells = solved
          tree += gpu.tree
          wait += gpu.wait
          backend = 'WebGPU'
          continue
        }
      }
      const result = e.advance(p, count*8, q, boxLength, steps ? .004 : 0, gravity, theta, contact, data.followed ?? 0)
      if (sample && times.cpu.length < 4) times.cpu.push(performance.now()-begin)
      backend = 'Blood'
      cells = Math.floor(result / 2097152)
      const live = result % 2097152
      merges += count-live
      count = live
    }
    tick += steps
    const ms = performance.now() - start
    const about = { cells, tick, count, steps, ms, tree, wait, stalls:gpu?.stalls ?? 0, leaf:gpu?.leaf, unit, merges, backend, unavailable, gpuNote, full: count >= capacity }
    if (!shown) show(about)
    // Already shown, so its time has been counted.
    report = shown ? about : { ...about, steps:0 }
  } catch (error) {
    if (capacity > 101000 || data.count > 100000) {
      console.warn('Too many bodies:', error.message)
      postMessage({ reduce:error.message })
    } else postMessage({ error: error.message })
  }
}
