// Loaded only by the simulation worker. Blood builds the same preorder tree
// for either solver. Each GPU invocation walks it for one target.
const gravityShader = crowd => `
struct Cell { mean: vec4f, links: vec4f }
struct Settings { count: u32, cells: u32, theta2: f32, start: u32 }
@group(0) @binding(0) var<storage, read> tree: array<Cell>;
@group(0) @binding(1) var<storage, read> bodies: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4f>;
@group(0) @binding(3) var<uniform> settings: Settings;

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
      a += d * (cell.mean.w * inv * inv * inv);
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
}

// One walk for a run of neighbors. A cell has to be far enough from the box around all of them, so
// this is never less accurate, and reads each cell once instead of once a body.
const crowd = ${crowd}u;
@group(0) @binding(4) var<storage, read> groups: array<vec2u>;
var<private> at: array<vec3f, crowd>;
var<private> pull: array<vec3f, crowd>;
@compute @workgroup_size(64)
fn together(@builtin(global_invocation_id) id: vec3u) {
  let g = id.x + settings.start;
  if (g >= settings.count) { return; }
  let mine = groups[g];
  let n = min(mine.y - mine.x, crowd);
  var low = bodies[mine.x].xyz;
  var high = low;
  for (var k = 0u; k < n; k++) {
    at[k] = bodies[mine.x+k].xyz;
    pull[k] = vec3f(0.);
    low = min(low, at[k]);
    high = max(high, at[k]);
  }
  var i = 0u;
  while (i < settings.cells) {
    let cell = tree[i];
    let first = u32(cell.links.z);
    let end = u32(cell.links.w);
    let gap = max(max(low - cell.mean.xyz, cell.mean.xyz - high), vec3f(0.));
    let apart = end <= mine.x || first >= mine.y;
    let next = u32(cell.links.y);
    if (apart && cell.links.x < settings.theta2*dot(gap,gap)) {
      for (var k = 0u; k < n; k++) {
        let d = cell.mean.xyz - at[k];
        let inv = inverseSqrt(dot(d,d) + 0.0004);
        pull[k] += d * (cell.mean.w * inv * inv * inv);
      }
      i = next;
    } else {
      i++;
      if (next == i) {
        for (var j = first; j < end; j++) {
          let b = bodies[j];
          for (var k = 0u; k < n; k++) {
            let d = b.xyz - at[k];
            let inv = inverseSqrt(dot(d,d) + 0.0004);
            pull[k] += d * (b.w * inv * inv * inv);
          }
        }
      }
    }
  }
  for (var k = 0u; k < n; k++) { result[mine.x+k] = vec4f(pull[k],1.); }
}`

// Bodies per leaf. More makes a smaller tree to build, send and walk, but more pairs to add up.
const LEAF = 8

// `batch` targets go in each submission, so a phone's GPU can draw the screen
// in between instead of being held by one long job. A multiple of 64. `adapt` tunes it as it runs.
async function createGravity(e, capacity, batch, leaf = LEAF, adapt = false, walk = null, crowd = 8) {
  // The second try accepts OpenGL ES drivers, for phones whose Vulkan one is refused.
  const adapter = await navigator.gpu.requestAdapter() ?? await navigator.gpu.requestAdapter({ featureLevel:'compatibility' })
  if (!adapter) throw Error('the browser found no GPU it will use')
  const device = await adapter.requestDevice()
  let failed
  device.lost.then(info => { failed = Error(info.message || 'GPU disconnected') })
  device.onuncapturederror = event => { failed = event.error }
  const module = device.createShaderModule({ code: gravityShader(crowd) })
  const kinds = [0,1,2,3,4].map(binding => ({ binding, visibility:GPUShaderStage.COMPUTE,
    buffer:{ type:binding === 2 ? 'storage' : binding === 3 ? 'uniform' : 'read-only-storage' } }))
  const bindings = device.createBindGroupLayout({ entries:kinds })
  const layout = device.createPipelineLayout({ bindGroupLayouts:[bindings] })
  // Which way of walking is faster depends on the GPU, so the first steps time both.
  const walks = [
    { name:'gravity', label:'one walk each' },
    { name:'together', label:'shared walks' },
  ].map(w => ({ ...w, batch, times:[] }))
  const compile = w => device.createComputePipelineAsync({ layout, compute:{ module, entryPoint:w.name } })
  walks[0].pipeline = await compile(walks[0])
  let chosen = walks.find(w => w.name === walk)
  try { walks[1].pipeline = await compile(walks[1]) }
  catch (error) { console.warn('No shared walks:', error.message); chosen = walks[0] }
  const usage = GPUBufferUsage
  const make = (size, flags) => device.createBuffer({ size, usage:flags })
  const maxCells = leaf > 1 ? capacity : capacity * 3
  const nodes = make(maxCells*32, usage.STORAGE | usage.COPY_DST)
  const input = make(capacity*16, usage.STORAGE | usage.COPY_DST)
  const output = make(capacity*16, usage.STORAGE | usage.COPY_SRC)
  const staging = make(capacity*16, usage.MAP_READ | usage.COPY_DST)
  const runs = make((capacity+1)*8, usage.STORAGE | usage.COPY_DST)
  const params = make(16, usage.UNIFORM | usage.COPY_DST)
  const group = device.createBindGroup({
    layout:bindings,
    entries:[nodes,input,output,params,runs].map((buffer,binding) => ({binding,resource:{buffer}}))
  })
  const packed = e.blood_alloc(maxCells*32,16), targets = e.blood_alloc(capacity*16,16), slots = e.blood_alloc(capacity*4,16), groups = e.blood_alloc((capacity+1)*8,16)
  if (!packed || !targets || !slots || !groups) throw Error('Cannot allocate GPU staging memory')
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
  const solve = async (p, count, q, boxLength, theta, gravity) => {
    if (failed) throw failed
    const began = performance.now()
    const cells = e.pack_tree(p,count*8,q,boxLength,packed,maxCells*8,targets,count*4,slots,count,leaf,groups,count*2+2,crowd)
    if (!cells) return 0 // Unusually deep tree: solve this tick on the CPU.
    const built = performance.now()
    const bytes = count*16
    const way = chosen ?? walks[walks[0].times.length > walks[1].times.length ? 1 : 0]
    let units = count
    if (way === walks[1]) {
      const list = new Uint32Array(e.memory.buffer,groups,count*2+2)
      units = 0
      while (list[units*2+1]) units++
      device.queue.writeBuffer(runs,0,e.memory.buffer,groups,units*8)
    }
    settings[0] = units
    settings[1] = cells
    new Float32Array(settings.buffer)[2] = theta*theta
    device.queue.writeBuffer(nodes,0,e.memory.buffer,packed,cells*32)
    device.queue.writeBuffer(input,0,e.memory.buffer,targets,bytes)
    for (let start = 0; start < units; start += way.batch) {
      const size = Math.min(way.batch,units-start)
      settings[3] = start
      device.queue.writeBuffer(params,0,settings)
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      pass.setPipeline(way.pipeline)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(Math.ceil(size/64))
      pass.end()
      if (start+size === units) encoder.copyBufferToBuffer(output,0,staging,0,bytes)
      device.queue.submit([encoder.finish()])
    }
    await finished(bytes, 10 + Math.ceil(count/50000))
    solve.tree = built-began
    solve.wait = performance.now()-built
    // Aim for 10 ms a submission: short enough to draw in between, long enough to be worth sending.
    if (adapt && units > way.batch) way.batch = 64*Math.round(Math.min(way.batch*2, Math.max(1024, units*10/solve.wait))/64)
    if (!chosen) {
      way.times.push(solve.wait)
      if (walks[1].times.length === 5) {
        // The first two of each are warming up.
        const [a,b] = walks.map(w => Math.min(...w.times.slice(2)))
        chosen = walks[b < a ? 1 : 0]
        solve.walk = `${chosen.label} (${Math.min(a,b).toFixed(0)} ms, not ${Math.max(a,b).toFixed(0)})`
      }
    }
    try {
      if (failed) throw failed
      const a = new Float32Array(staging.getMappedRange(0,bytes))
      for (let i=0; i<a.length; i+=4) {
        if (a[i+3] !== 1 || !Number.isFinite(a[i]+a[i+1]+a[i+2])) throw Error('Invalid acceleration')
      }
      new Float32Array(e.memory.buffer,targets,count*4).set(a)
    } finally { staging.unmap() }
    e.integrate(p,count*8,targets,count*4,slots,count,.004,gravity)
    return cells
  }
  solve.stalls = 0
  solve.chip = [adapter.info?.vendor, adapter.info?.architecture].filter(Boolean).join(' ') || 'unnamed GPU'
  solve.dispose = () => device.destroy()
  return solve
}
