// A radix sort on the GPU: a list of keys, each carrying a value, four bits a pass. One invocation
// takes a block of 256 from start to end, so equal keys keep their order without any locking.
// GPUs differ a lot in how fast an invocation's own arrays are, so its counts can be in private or
// in workgroup memory.
const BLOCK = 256, DIGITS = 16, LANES = 32
const sortShader = memory => {
  const own = memory === 'private'
  const at = own ? 'mine[' : `mine[lane*${DIGITS}u+`
  return `
struct Pass { count: u32, blocks: u32, shift: u32, chunks: u32 }
@group(0) @binding(0) var<storage, read> source: array<vec2u>;
@group(0) @binding(1) var<storage, read_write> sorted: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> counts: array<u32>;
@group(0) @binding(3) var<storage, read_write> sums: array<u32>;
@group(0) @binding(4) var<uniform> step: Pass;
var<${own ? 'private' : 'workgroup'}> mine: array<u32, ${own ? DIGITS : DIGITS*LANES}>;

@compute @workgroup_size(${LANES})
fn tally(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (id.x >= step.blocks) { return; }
  for (var d = 0u; d < ${DIGITS}u; d++) { ${at}d] = 0u; }
  let end = min((id.x+1u)*${BLOCK}u, step.count);
  for (var i = id.x*${BLOCK}u; i < end; i++) { ${at}((source[i].x >> step.shift) & 15u)]++; }
  for (var d = 0u; d < ${DIGITS}u; d++) { counts[d*step.blocks + id.x] = ${at}d]; }
}

// Running totals of the counts: a total for each chunk, those added up, then each chunk filled in.
@compute @workgroup_size(${LANES})
fn total(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= step.chunks) { return; }
  var sum = 0u;
  let end = min((id.x+1u)*${BLOCK}u, step.blocks*${DIGITS}u);
  for (var i = id.x*${BLOCK}u; i < end; i++) { sum += counts[i]; }
  sums[id.x] = sum;
}
@compute @workgroup_size(1)
fn add() {
  var sum = 0u;
  for (var i = 0u; i < step.chunks; i++) { let n = sums[i]; sums[i] = sum; sum += n; }
}
@compute @workgroup_size(${LANES})
fn fill(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= step.chunks) { return; }
  var sum = sums[id.x];
  let end = min((id.x+1u)*${BLOCK}u, step.blocks*${DIGITS}u);
  for (var i = id.x*${BLOCK}u; i < end; i++) { let n = counts[i]; counts[i] = sum; sum += n; }
}

@compute @workgroup_size(${LANES})
fn move_all(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (id.x >= step.blocks) { return; }
  for (var d = 0u; d < ${DIGITS}u; d++) { ${at}d] = counts[d*step.blocks + id.x]; }
  let end = min((id.x+1u)*${BLOCK}u, step.count);
  for (var i = id.x*${BLOCK}u; i < end; i++) {
    let item = source[i];
    let d = (item.x >> step.shift) & 15u;
    sorted[${at}d]] = item;
    ${at}d]++;
  }
}`
}

// `list` holds pairs of key and value. An even number of passes leaves the result in it.
export async function createSort(device, list, count, bits, memory) {
  const passes = 2*Math.ceil(bits/8), blocks = Math.ceil(count/BLOCK), chunks = Math.ceil(blocks*DIGITS/BLOCK)
  const module = device.createShaderModule({ code:sortShader(memory) })
  const layout = device.createBindGroupLayout({ entries:['read-only-storage','storage','storage','storage','uniform'].map((type,binding) => ({ binding, visibility:GPUShaderStage.COMPUTE, buffer:{ type } })) })
  const stages = await Promise.all(['tally','total','add','fill','move_all'].map(entryPoint =>
    device.createComputePipelineAsync({ layout:device.createPipelineLayout({ bindGroupLayouts:[layout] }), compute:{ module, entryPoint } })))
  const sizes = [blocks, chunks, 1, chunks, blocks].map((n,i) => i === 2 ? 1 : Math.ceil(n/LANES))
  const make = (size, usage) => device.createBuffer({ size, usage })
  const other = make(count*8, GPUBufferUsage.STORAGE), counts = make(blocks*DIGITS*4, GPUBufferUsage.STORAGE), sums = make(chunks*4, GPUBufferUsage.STORAGE)
  const settings = [], groups = []
  for (let i = 0; i < passes; i++) {
    const step = make(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST)
    device.queue.writeBuffer(step, 0, new Uint32Array([count, blocks, i*4, chunks]))
    settings.push(step)
    groups.push(device.createBindGroup({ layout, entries:[i%2 ? other : list, i%2 ? list : other, counts, sums, step].map((buffer,binding) => ({ binding, resource:{ buffer } })) }))
  }
  return {
    passes,
    encode(encoder) {
      for (const group of groups) for (const [i,stage] of stages.entries()) {
        const pass = encoder.beginComputePass()
        pass.setPipeline(stage)
        pass.setBindGroup(0, group)
        pass.dispatchWorkgroups(sizes[i])
        pass.end()
      }
    },
    dispose() { for (const buffer of [other,counts,sums,...settings]) buffer.destroy() },
  }
}

// Times both kinds of memory on this GPU, and checks the order that comes out.
export async function probeSort(count) {
  if (!navigator.gpu) return 'no WebGPU'
  const adapter = await navigator.gpu.requestAdapter()
  if (!adapter) return 'no adapter'
  const device = await adapter.requestDevice()
  let failed
  device.onuncapturederror = e => { failed ??= e.error.message }
  // See gravity.js: Chrome may only notice finished work when it's sent more.
  const settled = async promise => {
    const nudge = setInterval(() => device.queue.submit([]), 5)
    let late
    try { return await Promise.race([promise, new Promise((_,no) => { late = setTimeout(() => no(Error('no answer in 20 s')), 20000) })]) }
    finally { clearInterval(nudge); clearTimeout(late) }
  }
  const items = new Uint32Array(count*2)
  let state = 48192
  for (let i = 0; i < count; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    items[i*2] = state
    items[i*2+1] = i
  }
  const list = device.createBuffer({ size:count*8, usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC })
  const staging = device.createBuffer({ size:count*8, usage:GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
  const results = []
  try {
    for (const memory of ['private','workgroup']) {
      const sort = await createSort(device, list, count, 32, memory), times = []
      for (let i = 0; i < 6; i++) {
        device.queue.writeBuffer(list, 0, items)
        await settled(device.queue.onSubmittedWorkDone())
        const began = performance.now(), encoder = device.createCommandEncoder()
        sort.encode(encoder)
        device.queue.submit([encoder.finish()])
        await settled(device.queue.onSubmittedWorkDone())
        times.push(performance.now()-began)
      }
      const encoder = device.createCommandEncoder()
      encoder.copyBufferToBuffer(list, 0, staging, 0, count*8)
      device.queue.submit([encoder.finish()])
      await settled(staging.mapAsync(GPUMapMode.READ))
      const out = new Uint32Array(staging.getMappedRange())
      let wrong = 0
      for (let i = 0; i < count; i++) {
        const key = out[i*2], from = out[i*2+1]
        if (items[from*2] !== key || i && (out[i*2-2] > key || out[i*2-2] === key && out[i*2-1] >= from)) wrong++
      }
      staging.unmap()
      sort.dispose()
      results.push(`${memory} ${Math.min(...times.slice(1)).toFixed(1)} ms${wrong ? ` WRONG in ${wrong} places` : ''}${failed ? ` (${failed})` : ''}`)
    }
  } catch (error) { results.push(`failed: ${error.message}`) }
  finally { device.destroy() }
  return results.join(', ')
}
