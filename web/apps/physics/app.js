import { appBar } from '/bar.js'
import { installed } from '/install.js'
import { homeScreen } from '/home.js'
import { kept } from '/outbox.js'
import { starField } from './stars.js'
import { recorder } from '/bench.js'
import { device, copy } from '/report.js'

const $ = id => document.getElementById(id)
const RELEASE = 'APP-RELEASE' // the commit, from tools/site.mjs
// Phones get smaller GPU batches (gravity.js) and no million-body lab.
const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches)
const solver = $('solver')
const gpuOption = solver.querySelector('[value=gpu]')
// Left behind only if the page dies while the GPU is computing. The next visit
// then starts on the CPU; choosing Auto or WebGPU again is still allowed.
const GPU_RUN = 'physics-gpu-running'
let marked = false
function markGpu(on) {
  if (marked === on) return
  marked = on
  try { on ? localStorage.setItem(GPU_RUN, '1') : localStorage.removeItem(GPU_RUN) } catch {} // storage is off
}
let crashed = false
try { crashed = !!localStorage.getItem(GPU_RUN); localStorage.removeItem(GPU_RUN) } catch {}
if (crashed) {
  solver.value = 'cpu'
  $('lab').hidden = false
  $('lab').textContent = 'The last GPU run ended unexpectedly, so this one uses Blood CPU. Pick Auto under Controls, Performance details to try the GPU again.'
}
$('lab').onclick = () => { $('lab').hidden = true }
// Mobile browser chrome and the software keyboard can shrink the visual
// viewport without resizing the layout viewport.
function sizePage() {
  const viewport = window.visualViewport
  const height = viewport?.height ?? innerHeight, top = viewport?.offsetTop ?? 0
  const style = document.documentElement.style
  style.setProperty('--visible-height', `${height}px`)
  style.setProperty('--visible-top', `${top}px`)
  style.setProperty('--bottom-gap', `${Math.max(0,innerHeight-height-top)}px`)
}
sizePage()
window.addEventListener('resize', sizePage)
window.visualViewport?.addEventListener('resize', sizePage)
window.visualViewport?.addEventListener('scroll', sizePage)
function settings(open) {
  if ($('settings').classList.contains('open') === open) return
  $('settings').classList.toggle('open',open)
  $('toggle').setAttribute('aria-expanded',String(open))
  $('toggle').textContent = open ? 'Done' : 'Controls'
}
$('toggle').onclick = () => settings(!$('settings').classList.contains('open'))
// The numbers stay out of the way until asked for, and then stay open.
try { $('nerd').open = localStorage.getItem('physics-details') === 'open' } catch {}
$('nerd').ontoggle = () => { try { localStorage.setItem('physics-details', $('nerd').open ? 'open' : '') } catch {} }
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('settings').classList.contains('open')) {
    settings(false)
    $('toggle').focus()
  }
})
document.addEventListener('pointerdown', e => {
  if (!$('settings').contains(e.target) && !$('toggle').contains(e.target) && !e.target.closest('section')) settings(false)
})
const canvas = $('space'), ctx = canvas.getContext('2d')
const gpu = $('stars')
let renderStars, arrived = 0, blendTime = 0, frames = 0
function startGraphics() {
  try { renderStars = starField(gpu) }
  catch (error) { console.warn('Using canvas stars', error); renderStars = null }
}
startGraphics()
gpu.onwebglcontextlost = e => { e.preventDefault(); renderStars = null; dirty = true }
gpu.onwebglcontextrestored = () => { startGraphics(); dirty = true }
const worker = new Worker('/worker.js')
let yaw = -.46, tilt = .63, zoom = 1
let running = !matchMedia('(prefers-reduced-motion: reduce)').matches
let pending = false, reset = true, singles = 0, latest, spare, dirty = true
let last = 0, credit = 0
let refresh = false, elapsed = 0, ticks = 0, compute = 0, measuredAt = 0
let tracked = -1, trackedId = 0, tap, pick, displayed, prior, current
let aligned, previousSlot = new Uint32Array(101001)
let large = false
const record = recorder()
let aiming = false, drag, launches = [], origin = [0,0,0]
function arm(value) {
  aiming = value
  drag = null
  dirty = true
  $('guide').hidden = !value
  $('launch').setAttribute('aria-pressed', String(value))
  canvas.classList.toggle('aim', value)
}
$('launch').onclick = () => { settings(false); arm(!aiming) }
// Launches and black holes go on the plane through the camera focus. Its basis
// is the inverse of the two screen axes used by project() and the vertex shader.
function plane() {
  const w = canvas.clientWidth, h = canvas.clientHeight
  const scale = Math.min(w*.39,h*.42)*zoom
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(tilt), s = Math.sin(tilt)
  const world = (x,y) => [(x*a+y*b*c)/scale, (-x*b+y*a*c)/scale, -y*s/scale]
  return { world, at: ([x,y]) => world(x-w/2, h*.47-y).map((v,i) => v+origin[i]) }
}
function launch(start, end) {
  const { world, at } = plane()
  const position = at(start)
  const velocity = world(end[0]-start[0],start[1]-end[1])
  launches.push({ pose:[...position,...velocity], mass:Number($('mass').value) })
  arm(false)
}
const trail = []
function follow(index) {
  trackedId = index < 0 ? 0 : latest?.frame[index*8+7] ?? 0
  if (!trackedId) index = -1
  tracked = index
  trail.length = 0
  $('follow').textContent = index < 0 ? 'Follow a star' : `Release star #${trackedId} ×`
  $('details').hidden = index < 0
  $('inspection').hidden = index < 0
  dirty = true
}
$('follow').onclick = () => { settings(false); follow(tracked < 0 ? 0 : -1) }
$('release').onclick = () => follow(-1)
const fields = [...$('orbit').querySelectorAll('input')]
let edit, opening = false, original
$('edit').onclick = () => {
  play(false)
  arm(false)
  opening = true
  showEditor()
}
function showEditor() {
  if (!opening || pending || reset || refresh || singles || launches.length || edit) return
  opening = false
  if (tracked < 0) return
  $('editor-title').textContent = `Edit star #${trackedId}`
  $('invalid').textContent = ''
  $('remove').textContent = 'Delete'
  original = fields.map((field,i) => {
    const v = latest.frame[tracked*8+i] / (i === 6 ? latest.unit : 1)
    field.value = String(Number(v.toPrecision(7)))
    return field.value
  })
  $('editor').showModal()
}
$('cancel').onclick = () => $('editor').close()
$('remove').onclick = () => {
  if ($('remove').textContent === 'Delete') {
    $('remove').textContent = 'Confirm'
    return
  }
  edit = { id:trackedId, remove:true }
  follow(-1)
  $('editor').close()
  dispatch()
}
$('orbit').onsubmit = e => {
  e.preventDefault()
  const changes = []
  for (const [i,field] of fields.entries()) {
    // Preserve the worker's full precision for untouched components.
    if (field.value === original[i]) continue
    const text = field.value.trim().replace(',', '.')
    const v = Number(text)
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(v)
        || Math.abs(v) > 1e6 || (i === 6 && v < .000001)) {
      $('invalid').textContent = i === 6 ? 'Mass must be between 0.000001 and 1,000,000.' : 'Enter a number between −1,000,000 and 1,000,000.'
      field.focus()
      return
    }
    changes.push([i,v])
  }
  edit = { id:trackedId, changes }
  trail.length = 0
  $('editor').close()
  dispatch()
}
canvas.onkeydown = e => {
  if (e.key === 'Escape') { arm(false); follow(-1) }
  if (!latest?.count) return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    const delta = e.key === 'ArrowLeft' ? -1 : 1
    follow((latest.count + (tracked < 0 ? 0 : tracked + delta)) % latest.count)
  }
}
function play(value) {
  // A big scene shows each step while the next is worked out (worker.js), so catch up.
  if (running && !value && large) refresh = true
  running = value
  dirty = true
  blendTime = 0
  $('play').textContent = running ? 'Pause' : 'Play'
}
play(running)
function restart() {
  opening = false
  follow(-1)
  launches = []
  arm($('scene').value === 'empty')
  pick = null
  reset = true
  frames = ticks = compute = measuredAt = 0
  zoom = 1
  $('rate').textContent = ''
  record.clear()
  singles = credit = 0
  $('count').disabled = ['binary','empty'].includes($('scene').value)
  const requested = $('count').disabled ? 0 : Number($('count').value)
  // Hundreds of thousands of boxes are too many to draw.
  large = requested > 100000
  if (large) $('tree').checked = false
  $('tree').disabled = large
  if (previousSlot.length !== Math.max(101001,requested+1001)) {
    previousSlot = new Uint32Array(Math.max(101001,requested+1001))
    spare = null
  }
}
$('reset').onclick = $('scene').onchange = $('count').onchange = restart
function updateSolver() {
  const disabled = $('merge').checked
  if (solver.disabled !== disabled) solver.disabled = disabled
}
$('merge').onchange = updateSolver
$('play').onclick = () => play(!running)
$('step').onclick = () => { play(false); singles++ }
$('gravity').oninput = () => { $('strength').value = Number($('gravity').value).toFixed(1) }
$('tree').onchange = () => { dirty = refresh = true }
$('home').onclick = () => {
  follow(-1)
  yaw = -.46; tilt = .63
  zoom = latest?.count ? 1 / Math.max(.6, latest.frame[latest.count * 8 + 3]) : 1
  dirty = true
}
function magnify(factor) {
  zoom = Math.min(15, Math.max(.04, zoom * factor))
  dirty = true
}
canvas.onwheel = e => { e.preventDefault(); magnify(Math.exp(-e.deltaY * .001)) }
const touches = new Map()
// Holding a finger still makes a black hole under it, until it lifts. Dragging moves it.
const HOLD = 350
let hole = null, holding = null
function letGo() {
  clearTimeout(holding)
  holding = null
  if (hole) { hole = null; dirty = true }
}
function hint(show) {
  $('hint').hidden = !show
  if (!show) try { localStorage.setItem('physics-hint', 'seen') } catch {}
}
try { if (!localStorage.getItem('physics-hint')) { hint(true); setTimeout(() => hint(false), 8000) } } catch {}
function local(e) {
  const rect = canvas.getBoundingClientRect()
  return [e.clientX-rect.left,e.clientY-rect.top]
}
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId)
  tap = touches.size === 0 && e.button === 0 ? e : null
  touches.set(e.pointerId, e)
  if (aiming && tap) {
    drag = { start:local(e), end:local(e), id:e.pointerId }
    dirty = true
  } else if (drag) { drag = null; dirty = true }
  letGo()
  if (tap && !aiming) holding = setTimeout(() => {
    if (tap?.pointerId !== e.pointerId) return
    tap = null
    hole = { at:local(e), id:e.pointerId, since:performance.now() }
    hint(false)
    navigator.vibrate?.(15)
    dirty = true
  }, HOLD)
}
canvas.onpointerup = e => {
  letGo()
  if (drag?.id === e.pointerId) {
    launch(drag.start, tap ? drag.start : local(e))
  } else if (tap?.pointerId === e.pointerId && Math.hypot(e.clientX-tap.clientX, e.clientY-tap.clientY) < 8) {
    const rect = canvas.getBoundingClientRect()
    pick?.(e.clientX-rect.left, e.clientY-rect.top)
  }
  tap = null
}
canvas.onlostpointercapture = e => {
  touches.delete(e.pointerId)
  if (hole?.id === e.pointerId) letGo()
  if (drag?.id === e.pointerId) { drag = null; dirty = true }
}
canvas.onpointermove = e => {
  const prev = touches.get(e.pointerId)
  if (!prev) return
  if (tap && Math.hypot(e.clientX-tap.clientX, e.clientY-tap.clientY) >= 8) tap = null
  if (hole?.id === e.pointerId) { hole.at = local(e); touches.set(e.pointerId, e); dirty = true; return }
  if (drag?.id === e.pointerId) { drag.end = local(e); dirty = true; return }
  const other = [...touches.values()].find(t => t !== prev)
  if (other) {
    const span = t => Math.max(1, Math.hypot(t.clientX - other.clientX, t.clientY - other.clientY))
    magnify(span(e) / span(prev))
  } else {
    yaw += (e.clientX - prev.clientX) * .008
    tilt += (e.clientY - prev.clientY) * .008
  }
  touches.set(e.pointerId, e)
  dirty = true
}
new ResizeObserver(() => { dirty = true }).observe(canvas)

// Additive sprites keep the densest parts of each cloud luminous.
const stars = ['#68d9ff', '#ffa060'].map(color => {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 48
  const c = tile.getContext('2d'), g = c.createRadialGradient(24, 24, 0, 24, 24, 24)
  for (const [r, ink] of [[0, 'white'], [.13, color], [.2, color+'88'], [.45, color+'28'], [1, color+'00']]) g.addColorStop(r, ink)
  c.fillStyle = g
  c.fillRect(0, 0, 48, 48)
  return tile
})
// Big enough to see around the finger holding it: a halo, a spinning disk, and rings falling in.
function drawHole(x, y, seconds) {
  const grow = Math.min(1, seconds/.25), r = 120*(1-(1-grow)**3)
  const halo = ctx.createRadialGradient(x,y,r*.15,x,y,r)
  halo.addColorStop(0,'#ffb46a66')
  halo.addColorStop(.35,'#c86cff2e')
  halo.addColorStop(1,'#c86cff00')
  ctx.fillStyle = halo
  ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill()
  ctx.lineCap = 'round'
  for (let k = 0; k < 3; k++) {
    // Each ring takes 1.2 s to shrink from the edge to the core, brightening as it goes.
    const t = (seconds/1.2 + k/3) % 1, ring = r*(1-t*.8)
    ctx.strokeStyle = `rgba(255,214,160,${(t*.7).toFixed(3)})`
    ctx.lineWidth = 1.5 + t*2
    ctx.beginPath(); ctx.arc(x,y,ring,0,2*Math.PI); ctx.stroke()
  }
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(1,.45)
  for (let k = 0; k < 6; k++) {
    const start = seconds*2.4 + k*Math.PI/3
    ctx.strokeStyle = k % 2 ? '#ffe7c4' : '#ff9a50'
    ctx.lineWidth = 6
    ctx.beginPath(); ctx.arc(0,0,r*.42,start,start+.7); ctx.stroke()
  }
  ctx.restore()
  ctx.fillStyle = '#000'
  ctx.shadowColor = '#ffcf94'
  ctx.shadowBlur = 18
  ctx.beginPath(); ctx.arc(x,y,r*.2,0,2*Math.PI); ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = '#fff1d6'
  ctx.lineWidth = 2
  ctx.stroke()
}
function draw(snapshot, alpha) {
  const { frame: f, count, boxLength } = snapshot
  const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio, 2)
  if (canvas.width !== Math.round(w*d) || canvas.height !== Math.round(h*d)) {
    canvas.width = Math.round(w*d); canvas.height = Math.round(h*d)
    gpu.width = canvas.width; gpu.height = canvas.height
  }
  ctx.setTransform(d, 0, 0, d, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(tilt), s = Math.sin(tilt)
  const scale = Math.min(w * .39, h * .42) * zoom
  let remapped = false
  // The worker reuses transferred buffers. Keep the two displayed poses for
  // picking against the same interpolation as the GPU, even when paused.
  if (snapshot !== displayed) {
    const n = count*8
    if (!current || current.length < n || (snapshot.tick === 0 && current.length > Math.max(808000, n))) {
      current = new Float32Array(n)
      prior = new Float32Array(n)
    }
    const old = prior
    prior = current
    current = old
    current.set(f.subarray(0, n))
    if (!displayed || snapshot.tick === 0) prior.set(current)
    else if (displayed.count > count) {
      // A merge compacts the live prefix. Interpolate by ID so an unrelated
      // star never flies across the viewport to fill a vacated slot.
      if (!aligned || aligned.length < n) aligned = new Float32Array(n)
      previousSlot.fill(0)
      for (let i = 0; i < displayed.count*8; i += 8) previousSlot[prior[i+7]] = i+1
      for (let i = 0; i < n; i += 8) {
        const from = (previousSlot[current[i+7]] || 0)-1
        for (let k = 0; k < 3; k++) aligned[i+k] = from < 0 ? current[i+k] : prior[from+k]
      }
      prior.set(aligned.subarray(0,n))
      remapped = true
    }
    displayed = snapshot
  }
  const at = j => prior[j] + (current[j]-prior[j])*alpha
  if (tracked >= count) follow(-1)
  const j = tracked*8
  const center = tracked < 0 ? [0,0,0] : [at(j), at(j+1), at(j+2)]
  origin = center
  function project(x, y, z) {
    x -= center[0]; y -= center[1]; z -= center[2]
    const v = x*b + y*a, depth = 4 - (v*s + z*c) * Math.min(1, zoom)
    const k = 4 / Math.max(.1, depth)
    return [w/2 + (x*a-y*b)*scale*k, h*.47 - (v*c-z*s)*scale*k, depth > .1 ? k : 0]
  }
  pick = (x, y) => {
    let closest = -1, best = (count === 2 ? 36 : 22) ** 2
    for (let i = 0; i < count; i++) {
      const k = i*8
      const [u,v,visible] = project(at(k), at(k+1), at(k+2))
      const distance = (x-u)**2 + (y-v)**2
      if (visible && distance < best) { closest = i; best = distance }
    }
    follow(closest)
  }
  if (tracked >= 0) {
    const speed = Math.hypot(current[j+3],current[j+4],current[j+5])
    $('details').textContent = `XYZ ${center.map(n => n.toFixed(2)).join('  ')}\nSpeed ${speed.toFixed(3)} · Mass ${Number((current[j+6]/snapshot.unit).toPrecision(6))}×`
    if (trail.at(-1)?.tick !== snapshot.tick) {
      trail.push({ tick: snapshot.tick, position: [current[j],current[j+1],current[j+2]] })
      if (trail.length > 180) trail.shift()
    }
    ctx.beginPath()
    for (const point of trail) {
      const [u,v,k] = project(...(point.tick === snapshot.tick ? center : point.position))
      if (k) ctx.lineTo(u,v)
    }
    ctx.lineWidth = 1.6
    ctx.strokeStyle = '#fff3afcb'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(w/2, h*.47, count === 2 ? 26 : 12, 0, Math.PI*2)
    ctx.strokeStyle = '#fff3af'
    ctx.shadowColor = '#071020'
    ctx.shadowBlur = 4
    ctx.stroke()
    ctx.shadowBlur = 0
  }
  if ($('tree').checked) {
    ctx.strokeStyle = '#85cdff38'
    ctx.lineWidth = .7
    ctx.beginPath()
    for (let i = count*8, end = i + boxLength; i < end; i += 4) {
      const r = f[i+3]
      if (!r) break
      if (r * scale < 14) continue
      const corners = []
      for (let j = 0; j < 8; j++) {
        const p = project(f[i]+(j&1?r:-r), f[i+1]+(j&2?r:-r), f[i+2]+(j&4?r:-r))
        corners.push(p)
        for (const bit of [1,2,4]) if (j & bit) {
          const q = corners[j-bit]
          if (p[2] && q[2]) { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) }
        }
      }
    }
    ctx.stroke()
  }
  if (drag) {
    const [x,y] = drag.start, [u,v] = drag.end, angle = Math.atan2(v-y,u-x)
    ctx.strokeStyle = '#ffca81'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(x,y,7,0,2*Math.PI)
    ctx.moveTo(x,y); ctx.lineTo(u,v)
    for (const side of [-.45,.45]) {
      ctx.moveTo(u,v); ctx.lineTo(u-13*Math.cos(angle+side),v-13*Math.sin(angle+side))
    }
    ctx.stroke()
  }
  if (hole) drawHole(...hole.at, (performance.now()-hole.since)/1000)
  const diameter = snapshot.unit >= .5 ? 52 : Math.max(snapshot.unit < 1e-5 ? 1.3 : 2.5, Math.min(14, 630*Math.sqrt(snapshot.unit)))
  if (renderStars) return renderStars(snapshot, [a,b,c,s], scale, zoom, diameter*d, alpha, center, remapped ? prior : null)
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < count; i++) {
    const j = i*8, [x,y,k] = project(f[j], f[j+1], f[j+2])
    const size = diameter * k * Math.min(5,Math.cbrt(f[j+6]/snapshot.unit))
    if (k) ctx.drawImage(stars[(f[j+7]-1)%2], x-size/2, y-size/2, size, size)
  }
  ctx.globalCompositeOperation = 'source-over'
}
function fail(message) {
  stopBench(message)
  worker.terminate()
  $('stats').value = $('lab').textContent = `Simulation stopped: ${message}`
  $('lab').hidden = false
  pending = true
  play(false)
}
worker.onerror = e => fail(e.message)
worker.onmessage = ({ data }) => {
  if (data.reduce) {
    stopBench('there was not enough memory')
    pending = false
    play(false)
    $('count').value = '25000'
    restart()
    $('lab').hidden = false
    $('lab').textContent = `Not enough memory for that many bodies (${data.reduce}). Back to 25,000, paused.`
    return
  }
  if (data.error) return fail(data.error)
  pending = false
  const now = performance.now()
  blendTime = running && data.steps && latest?.count >= data.count && latest.tick < data.tick
    ? Math.min(450, now - arrived) : 0
  arrived = now
  spare = latest?.frame.byteLength > Math.max(101000, data.count+1000)*48 ? null : latest?.frame.buffer
  latest = data
  // A recycled buffer can still contain old IDs beyond the live prefix.
  if (trackedId && (tracked >= data.count || data.frame[tracked*8+7] !== trackedId)) {
    let i = 0
    while (i < data.count && data.frame[i*8+7] !== trackedId) i++
    if (i === data.count) follow(-1)
    else tracked = i
  }
  if ($('follow').disabled !== !data.count) $('follow').disabled = !data.count
  if ($('launch').disabled !== data.full) {
    $('launch').disabled = data.full
    $('launch').textContent = data.full ? 'At capacity' : '+ Launch'
  }
  // A native Android picker can rebuild while open even when assigned
  // the same disabled flag. Only touch options on a capability transition.
  if (data.unavailable && !gpuOption.disabled) {
    if (solver.value === 'gpu') solver.value = 'cpu'
    gpuOption.disabled = true
  }
  dirty = true
  if (data.steps) {
    elapsed = data.ms / data.steps
    ticks += data.steps
    compute += data.ms
    building += data.tree
    waiting += data.wait
    record.step(data)
  } else if (!data.tick) {
    frames = ticks = compute = building = waiting = measuredAt = 0
    $('rate').textContent = ''
  }
  const metric = !data.cells ? 'no tree yet' : data.merges ? `${data.merges} merged` : `${data.cells} cells`
  $('stats').value = `${data.count} ${data.count === 1 ? 'body' : 'bodies'} · ${metric} · t ${(data.tick*.004).toFixed(3)}`
  showEditor()
  // A slow solve can finish between display frames. Start the next one immediately.
  if (!document.hidden) dispatch()
}
document.addEventListener('visibilitychange', () => {
  last = credit = 0
  record.clear()
  if (document.hidden) {
    markGpu(false)
    stopBench('the page was hidden')
  }
})
window.addEventListener('pagehide', () => markGpu(false))
function dispatch() {
  if (document.hidden) return
  if (!pending && (reset || edit || refresh || launches.length || singles || (running && credit >= 1))) {
    const scene = $('scene').value, count = scene === 'binary' ? 2 : Number($('count').value)
    const steps = reset || edit || refresh || launches.length ? 0 : singles ? 1 : Math.min(elapsed > 12 ? 1 : 3, Math.floor(credit))
    if (steps && singles) singles--
    else credit -= steps
    if (reset && spare?.byteLength > (count+1000)*48) spare = null
    markGpu(running && solver.value !== 'cpu' && !$('merge').checked && (count >= 10000 || solver.value === 'gpu'))
    worker.postMessage({ scene, count, reset, steps, gravity: Number($('gravity').value),
      followed: trackedId, merging: $('merge').checked, mobile, solver:solver.value, launch: launches.shift(), edit,
      hole: hole && plane().at(hole.at),
      theta: Number($('theta').value), playing:running && !singles, showTree: $('tree').checked, buffer: spare }, spare ? [spare] : [])
    pending = true
    edit = null
    reset = refresh = false
    spare = undefined
  }
}
// Everything needed to compare two runs, as text.
const chosen = id => $(id).selectedOptions[0].textContent
const setup = async () => [
  `Physics Sandbox ${RELEASE} · ${new Date().toISOString()}`,
  await device(),
  [latest?.gpuNote, `solver ${chosen('solver')}`, renderStars ? 'WebGL' : 'Canvas 2D', `freezes: GPU ${latest?.stalls ?? 0}, screen ${frozen}`].filter(Boolean).join(' · '),
  `${chosen('scene')} · ${latest?.count.toLocaleString('en-US')} bodies · gravity ${$('gravity').value} · speed ${chosen('speed')}${$('merge').checked ? ' · merging' : ''}${$('tree').checked ? ' · octree shown' : ''}`,
].join('\n')
let told = 0
async function hand(button, text, label) {
  const ok = await copy(text)
  told = performance.now()+1500
  button.textContent = ok ? 'Copied' : 'Copying was refused'
  setTimeout(() => { button.textContent = label() }, 1500)
}
$('gpu-note').onclick = async () => {
  const now = $('gpu-note').textContent
  hand($('gpu-note'), `${await setup()}\n\n${chosen('theta')}, ${running ? 'playing' : 'paused'}\n${record.summary()}`, () => now)
}
for (const id of ['theta','solver','gravity','speed','merge','tree']) $(id).addEventListener('change', () => record.clear())

// Pauses when it has what it needs. Fast, Fine, then Fast again: if the last differs from the first, the device has slowed down.
let bench = null
function stopBench(why) { if (bench) bench.stopped ??= why }
async function benchmark() {
  const run = bench = { stopped:null }
  const before = ['theta','speed'].map(id => [id,$(id).value]), checks = ['merge','tree'].map(id => [id,$(id).checked])
  const results = [], rows = []
  let lock
  try { lock = await navigator.wakeLock?.request('screen') } catch {} // low battery, or not allowed
  $('bench').disabled = true
  $('benching').hidden = false
  settings(false)
  for (const [id] of checks) $(id).checked = false
  updateSolver()
  $('speed').value = '1'
  // `far` is how much of this part is done, from 0 to 1. Warming up is the first third of a mode.
  const until = async (label, far, enough) => {
    while (!run.stopped && !enough()) {
      $('stage').textContent = label
      $('done').value = far()
      await new Promise(r => setTimeout(r, 200))
    }
  }
  // The most this can run is what's worth timing: the biggest scene there is, or without WebGPU the
  // biggest that finishes in a minute or two.
  if ($('count').disabled) $('scene').value = 'pair'
  const slow = () => latest?.unavailable || solver.value === 'cpu'
  const frontier = () => slow() ? '100000' : $('count').options[$('count').options.length-1].value
  $('count').value = frontier()
  const plan = [['Fast','0.85'],['Fine','0.5'],['Fast again','0.85']]
  for (let i = 0; i < plan.length && !run.stopped; i++) {
    const [name,theta] = plan[i]
    $('theta').value = theta
    restart()
    play(true)
    // Let Auto pick a solver and the GPU a leaf size before measuring.
    let tick = 0
    await until(`${name}, ${i+1} of 3: warming up`, () => (i + Math.min(1, tick/14)/3)/3, () => {
      if (reset || !latest?.tick) return false
      tick = latest.tick
      const gpuDone = latest.backend === 'WebGPU' && latest.leaf && tick >= 5
      const cpuDone = latest.backend === 'Blood' && (tick >= 40 || tick >= 5 && (latest.unavailable || solver.value === 'cpu'))
      return gpuDone || cpuDone || slow() && $('count').value !== frontier() || record.seconds() > 90
    })
    // WebGPU can turn out not to work once it's tried.
    if (!run.stopped && slow() && $('count').value !== frontier()) {
      $('count').value = frontier()
      results.length = rows.length = 0
      i = -1
      continue
    }
    record.clear()
    await until(`${name}, ${i+1} of 3: measuring`, () => (i + 1/3 + Math.min(1, record.seconds()/12, record.count()/20)*2/3)/3, () => record.seconds() >= 12 && record.count() >= 20 || record.seconds() > 45)
    rows.push([name, record.brief()])
    results.push(`${name}${run.stopped ? ` (stopped: ${run.stopped})` : ''}\n${record.summary()}`)
  }
  play(false)
  let sorting = ''
  if (!run.stopped && !slow()) {
    // Groundwork for keeping everything on the GPU: how fast can this one sort?
    $('stage').textContent = 'Last bit: sorting on the GPU'
    $('done').value = 1
    while (pending || refresh) await new Promise(r => setTimeout(r, 50))
    const { probeSort } = await import('/sort.js')
    sorting = `\n\nGPU sort of ${latest.count.toLocaleString('en-US')} keys, 8 passes: ${await probeSort(latest.count).catch(error => error.message)}`
  }
  const report = `${await setup()}\nBenchmark: each mode restarts the scene, warms up, then is measured for 12 s or 20 steps\n\n${results.join('\n\n')}${sorting}`
  for (const [id,value] of before) $(id).value = value
  for (const [id,value] of checks) $(id).checked = value
  updateSolver()
  record.clear()
  play(false)
  lock?.release().catch(() => {})
  bench = null
  $('bench').disabled = false
  $('benching').hidden = true
  $('report-title').textContent = run.stopped ? 'Benchmark stopped' : 'Benchmark finished'
  $('report-about').textContent = `${chosen('scene')} · ${latest?.count.toLocaleString('en-US')} bodies · ${run.stopped ? `because ${run.stopped}` : 'paused'}`
  $('report-rows').replaceChildren(...rows.flatMap(row => row.map((text,k) => Object.assign(document.createElement(k ? 'dd' : 'dt'), { textContent:text }))))
  $('results').onclick = () => hand($('results'), report, () => 'Copy results')
  $('report').showModal()
}
$('report-close').onclick = () => $('report').close()
$('bench').onclick = benchmark
$('stop').onclick = () => stopBench('you stopped it')
// Touching the experiment ends it. Setting a control from here doesn't fire these.
$('settings').addEventListener('change', () => stopBench('you changed a setting'))
$('scene').addEventListener('change', () => stopBench('you changed the scene'))
$('count').addEventListener('change', () => stopBench('you changed the number of stars'))
for (const id of ['play','step','reset','launch']) $(id).addEventListener('click', () => stopBench(`you pressed ${$(id).textContent.trim()}`))

// What the GPU is doing, once a second: its choice, where a step's time goes, and any freezes.
let building = 0, waiting = 0, frozen = 0
function describe() {
  const parts = [latest?.gpuNote, latest?.leaf]
  if (waiting && ticks) parts.push(`Each step: tree ${(building/ticks).toFixed(0)} + GPU ${(waiting/ticks).toFixed(0)} + other ${((compute-building-waiting)/ticks).toFixed(0)} ms`)
  if (latest?.stalls || frozen) parts.push(`Freezes: GPU ${latest.stalls}, screen ${frozen}`)
  const note = [...parts.filter(Boolean), 'Tap to copy'].join(' · ')
  if (performance.now() > told && $('gpu-note').textContent !== note) $('gpu-note').textContent = note
}
function earn(now) {
  if (running && last) credit = Math.min(3, credit + (now-last)*.06*Number($('speed').value))
  last = now
}
// The browser can stop asking for frames. Physics carries on without them.
setInterval(() => {
  const now = performance.now()
  if (document.hidden || !running || !last || now-last < 500) return
  if (now-shown > 500) { frozen++; shown = Infinity }
  earn(now)
  dispatch()
}, 250)
let shown = 0, drawn = 0
function animate(now) {
  shown = now
  if (!measuredAt) measuredAt = now
  if (now - measuredAt >= 1000) {
    const seconds = (now-measuredAt)/1000
    $('rate').textContent = ticks ? `${latest.backend} · ${Math.round(frames/seconds)} fps · ${(ticks/seconds).toFixed(1)} steps/s · ${(compute/ticks).toFixed(1)} ms/step` : running ? 'Computing…' : 'Paused'
    describe()
    frames = ticks = compute = building = waiting = 0
    measuredAt = now
  }
  // Leave the GPU time for gravity: at most about 60 pictures a second, and ten once they'd all be the
  // same. Never none, or Chrome's graphics process can doze off.
  if (latest && now-drawn > (dirty ? 12 : running ? 100 : Infinity)) {
    drawn = now
    const alpha = renderStars && blendTime ? Math.min(1, Math.max(0, (now-arrived)/blendTime)) : 1
    draw(latest, alpha)
    frames++
    record.frame(now)
    dirty = alpha < 1 || !!hole // the hole keeps moving, even paused
  }
  earn(now)
  dispatch()
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
installed(() => !!bench)
const saved = kept('physics')
appBar('physics', saved, path => {
  if (path === '/auth/logout') {
    if (!navigator.onLine) return alert("You're offline. Connect to sign out.")
    saved.clear()
  }
  location.assign(path)
}, homeScreen('Physics', '/icon.svg'))
