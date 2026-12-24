// Loaded only by the simulation worker. Blood builds the same preorder tree
// for either solver. Each GPU invocation walks it for one target.
const gravityShader = `
struct Cell { mean: vec4f, links: vec4f }
struct Settings { count: u32, cells: u32, theta2: f32, start: u32 }
@group(0) @binding(0) var<storage, read> tree: array<Cell>;
@group(0) @binding(1) var<storage, read> bodies: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4f>;
@group(0) @binding(3) var<uniform> settings: Settings;
struct Shape { along: vec4f, across: vec4f }
@group(0) @binding(4) var<storage, read> shapes: array<Shape>;

@compute @workgroup_size(64)
fn gravity(@builtin(global_invocation_id) id: vec3u) {
  let target_id = id.x + settings.start;
  if (target_id >= settings.count) { return; }
  let p = bodies[target_id];
  var a = vec3f(0.);
  var i = 0u;
  while (i < settings.cells) {
    let cell = tree[i];
    let d = cell.mean.xyz - p.xyz;
    let r2 = dot(d,d);
    let first = u32(cell.links.z);
    let end = u32(cell.links.w);
    let inside = target_id >= first && target_id < end;
    let next = u32(cell.links.y);
    if (!inside && cell.links.x < settings.theta2*r2) {
      let inv = inverseSqrt(r2 + 0.0004);
      let inv2 = inv * inv;
      // The pull of the whole mass at its center, then what its spread adds: the second-order
      // term of the same softened force. The first-order one is zero about the center of mass.
      let s = shapes[i];
      let sd = s.along.xyz*d + vec3f(s.across.x*d.y + s.across.y*d.z, s.across.x*d.x + s.across.z*d.z, s.across.y*d.x + s.across.z*d.y);
      let sum = s.along.x + s.along.y + s.along.z;
      a += inv * inv2 * (d * (cell.mean.w + inv2 * (7.5*dot(d,sd)*inv2 - 1.5*sum)) - 3.*inv2*sd);
      i = next;
    } else {
      i++;
      if (next == i) { // a leaf: its own pull on itself comes to zero
        for (var j = first; j < end; j++) {
          let b = bodies[j];
          let e = b.xyz - p.xyz;
          let inv = inverseSqrt(dot(e,e) + 0.0004);
          a += e * (b.w * inv * inv * inv);
        }
      }
    }
  }
  result[target_id] = vec4f(a,1.);
}`

// Bodies per leaf. More makes a smaller tree to build, send and walk, but more pairs to add up.
// Which is fastest depends on the GPU, the scene and the opening angle, so each is timed.
// Knowing how each cell's mass is spread, the GPU can take a wider opening angle than Blood and
// still be closer to exact gravity (e2e/physics_gpu.cjs). Keyed by Blood's angle.
const ANGLES = { 0.5:.78, 0.85:.95 }
const LEAVES = [16, 32, 64], TRIALS = 4

// `batch` targets go in each submission, so a phone's GPU can draw the screen
// in between instead of being held by one long job. A multiple of 64. `adapt` tunes it as it runs.
async function createGravity(e, capacity, batch, leaf = null, adapt = false) {
  // The second try accepts OpenGL ES drivers, for phones whose Vulkan one is refused.
  const adapter = await navigator.gpu.requestAdapter() ?? await navigator.gpu.requestAdapter({ featureLevel:'compatibility' })
  if (!adapter) throw Error('the browser found no GPU it will use')
  const device = await adapter.requestDevice()
  let failed
  device.lost.then(info => { failed = Error(info.message || 'GPU disconnected') })
  device.onuncapturederror = event => { failed = event.error }
  const module = device.createShaderModule({ code: gravityShader })
  const pipeline = await device.createComputePipelineAsync({ layout:'auto', compute:{ module, entryPoint:'gravity' } })
  const usage = GPUBufferUsage
  const make = (size, flags) => device.createBuffer({ size, usage:flags })
  const maxCells = leaf === 1 ? capacity * 3 : capacity
  const nodes = make(maxCells*32, usage.STORAGE | usage.COPY_DST)
  const input = make(capacity*16, usage.STORAGE | usage.COPY_DST)
  const output = make(capacity*16, usage.STORAGE | usage.COPY_SRC)
  const staging = make(capacity*16, usage.MAP_READ | usage.COPY_DST)
  const spread = make(maxCells*32, usage.STORAGE | usage.COPY_DST)
  const params = make(16, usage.UNIFORM | usage.COPY_DST)
  const group = device.createBindGroup({
    layout:pipeline.getBindGroupLayout(0),
    entries:[nodes,input,output,params,spread].map((buffer,binding) => ({binding,resource:{buffer}}))
  })
  const packed = e.blood_alloc(maxCells*32,16), targets = e.blood_alloc(capacity*16,16), slots = e.blood_alloc(capacity*4,16), shapes = e.blood_alloc(maxCells*32,16)
  if (!shapes || !packed || !targets || !slots) throw Error('Cannot allocate GPU staging memory')
  const settings = new Uint32Array(4)
  // Chrome may only notice finished work when the page sends something more, so a page with
  // nothing to draw can wait forever. An empty submission is enough to make it look.
  const finished = async (bytes, seconds) => {
    const began = performance.now()
    let nudges = 0, nudge, late
    try {
      await Promise.race([staging.mapAsync(GPUMapMode.READ,0,bytes), new Promise((_,reject) => {
        nudge = setInterval(() => { nudges++; device.queue.submit([]) }, 5)
        late = setTimeout(() => reject(Error(`no answer from the GPU for ${seconds} seconds`)), seconds*1000)
      })])
    } finally { clearInterval(nudge); clearTimeout(late) }
    if (nudges && performance.now()-began > 1000) solve.stalls++
  }
  const trials = new Map()
  const solve = async (p, count, q, boxLength, theta, gravity, during) => {
    if (failed) throw failed
    const key = `${count}:${theta}`
    if (!trials.has(key)) trials.set(key, { times:LEAVES.map(() => []), best:leaf })
    const trial = trials.get(key)
    const turn = trial.times.reduce((n,t) => n+t.length, 0) % LEAVES.length
    const size = trial.best ?? LEAVES[turn]
    const began = performance.now()
    const cells = e.pack_tree(p,count*8,q,boxLength,packed,maxCells*8,targets,count*4,slots,count,size,shapes,maxCells*8)
    if (!cells) return 0 // Unusually deep tree: solve this tick on the CPU.
    const built = performance.now()
    const bytes = count*16
    settings[0] = count
    settings[1] = cells
    new Float32Array(settings.buffer)[2] = (ANGLES[theta] ?? theta)**2
    device.queue.writeBuffer(nodes,0,e.memory.buffer,packed,cells*32)
    device.queue.writeBuffer(spread,0,e.memory.buffer,shapes,cells*32)
    device.queue.writeBuffer(input,0,e.memory.buffer,targets,bytes)
    for (let start = 0; start < count; start += batch) {
      const part = Math.min(batch,count-start)
      settings[3] = start
      device.queue.writeBuffer(params,0,settings)
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(Math.ceil(part/64))
      pass.end()
      if (start+part === count) encoder.copyBufferToBuffer(output,0,staging,0,bytes)
      device.queue.submit([encoder.finish()])
    }
    // The CPU has nothing to do until the GPU answers, and the bodies don't change before then.
    during?.()
    await finished(bytes, 10 + Math.ceil(count/50000))
    solve.tree = built-began
    solve.wait = performance.now()-built
    // Aim for 10 ms a submission: short enough to draw in between, long enough to be worth sending.
    if (adapt && count > batch) batch = 64*Math.round(Math.min(batch*2, Math.max(1024, count*10/solve.wait))/64)
    if (!trial.best) {
      trial.times[turn].push(solve.tree+solve.wait)
      if (trial.times.every(t => t.length === TRIALS)) {
        // The first of each is warming up.
        const best = trial.times.map(t => Math.min(...t.slice(1)))
        trial.best = LEAVES[best.indexOf(Math.min(...best))]
        trial.note = `leaf ${trial.best} (${LEAVES.map((l,i) => `${l}: ${best[i].toFixed(0)}`).join(', ')} ms)`
      }
    }
    solve.leaf = trial.note
    try {
      if (failed) throw failed
      new Float32Array(e.memory.buffer,targets,count*4).set(new Float32Array(staging.getMappedRange(0,bytes)))
    } finally { staging.unmap() }
    const missing = e.integrate(p,count*8,targets,count*4,slots,count,.004,gravity)
    if (missing) throw Error(`no valid answer for ${missing} bodies`)
    return cells
  }
  solve.stalls = 0
  solve.chip = [adapter.info?.vendor, adapter.info?.architecture].filter(Boolean).join(' ') || 'unnamed GPU'
  solve.dispose = () => device.destroy()
  return solve
}
