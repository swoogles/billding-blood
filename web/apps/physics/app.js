import { appBar } from '/bar.js'
import { installed } from '/install.js'
import { homeScreen } from '/home.js'
import { kept } from '/outbox.js'
import { starField } from './stars.js'

const $ = id => document.getElementById(id)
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
let tracked = -1, tap, pick, displayed, prior, current
const trail = []
function follow(index) {
  tracked = index
  trail.length = 0
  $('follow').textContent = index < 0 ? 'Follow a star' : `Release star #${index+1} ×`
  $('details').hidden = index < 0
  dirty = true
}
$('follow').onclick = () => follow(tracked < 0 ? 0 : -1)
canvas.onkeydown = e => {
  if (!latest) return
  if (e.key === 'Escape') follow(-1)
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    const delta = e.key === 'ArrowLeft' ? -1 : 1
    follow((latest.count + (tracked < 0 ? 0 : tracked + delta)) % latest.count)
  }
}
function play(value) {
  running = value
  dirty = true
  blendTime = 0
  $('play').textContent = running ? 'Pause' : 'Play'
}
play(running)
function restart() {
  follow(-1)
  pick = null
  reset = true
  frames = ticks = compute = measuredAt = 0
  zoom = 1
  $('rate').textContent = ''
  singles = credit = 0
  $('count').disabled = $('scene').value === 'binary'
}
$('reset').onclick = $('scene').onchange = $('count').onchange = restart
$('play').onclick = () => play(!running)
$('step').onclick = () => { play(false); singles++ }
$('gravity').oninput = () => { $('strength').value = Number($('gravity').value).toFixed(1) }
$('tree').onchange = () => { dirty = refresh = true }
$('home').onclick = () => {
  follow(-1)
  yaw = -.46; tilt = .63
  zoom = latest ? 1 / Math.max(.6, latest.frame[latest.count * 6 + 3]) : 1
  dirty = true
}
function magnify(factor) {
  zoom = Math.min(15, Math.max(.04, zoom * factor))
  dirty = true
}
canvas.onwheel = e => { e.preventDefault(); magnify(Math.exp(-e.deltaY * .001)) }
const touches = new Map()
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId)
  tap = touches.size === 0 && e.button === 0 ? e : null
  touches.set(e.pointerId, e)
}
canvas.onpointerup = e => {
  if (tap?.pointerId === e.pointerId && Math.hypot(e.clientX-tap.clientX, e.clientY-tap.clientY) < 8) {
    const rect = canvas.getBoundingClientRect()
    pick?.(e.clientX-rect.left, e.clientY-rect.top)
  }
  tap = null
}
canvas.onlostpointercapture = e => touches.delete(e.pointerId)
canvas.onpointermove = e => {
  const prev = touches.get(e.pointerId)
  if (!prev) return
  if (tap && Math.hypot(e.clientX-tap.clientX, e.clientY-tap.clientY) >= 8) tap = null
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
  // The worker reuses transferred buffers. Keep the two displayed poses for
  // picking against the same interpolation as the GPU, even when paused.
  if (snapshot !== displayed) {
    const n = count*6
    if (current?.length !== n) {
      current = new Float32Array(n)
      prior = new Float32Array(n)
    }
    const old = prior
    prior = current
    current = old
    current.set(f.subarray(0, n))
    if (!displayed || displayed.count !== count || snapshot.tick === 0) prior.set(current)
    displayed = snapshot
  }
  const at = j => prior[j] + (current[j]-prior[j])*alpha
  if (tracked >= count) follow(-1)
  const j = tracked*6
  const center = tracked < 0 ? [0,0,0] : [at(j), at(j+1), at(j+2)]
  function project(x, y, z) {
    x -= center[0]; y -= center[1]; z -= center[2]
    const v = x*b + y*a, depth = 4 - (v*s + z*c) * Math.min(1, zoom)
    const k = 4 / Math.max(.1, depth)
    return [w/2 + (x*a-y*b)*scale*k, h*.47 - (v*c-z*s)*scale*k, depth > .1 ? k : 0]
  }
  pick = (x, y) => {
    let closest = -1, best = (count === 2 ? 36 : 22) ** 2
    for (let i = 0; i < count; i++) {
      const k = i*6
      const [u,v,visible] = project(at(k), at(k+1), at(k+2))
      const distance = (x-u)**2 + (y-v)**2
      if (visible && distance < best) { closest = i; best = distance }
    }
    follow(closest)
  }
  if (tracked >= 0) {
    const speed = Math.hypot(current[j+3],current[j+4],current[j+5])
    $('details').textContent = `XYZ ${center.map(n => n.toFixed(2)).join('  ')}\nSpeed ${speed.toFixed(3)}`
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
    for (let i = count*6, end = i + boxLength; i < end; i += 4) {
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
  const diameter = count === 2 ? 96 : Math.max(4, Math.min(14, 630 / Math.sqrt(count)))
  if (renderStars) return renderStars(snapshot, [a,b,c,s], scale, zoom, diameter*d, alpha, center)
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < count; i++) {
    const j = i*6, [x,y,k] = project(f[j], f[j+1], f[j+2])
    const size = diameter * k
    if (k) ctx.drawImage(stars[i%2], x-size/2, y-size/2, size, size)
  }
  ctx.globalCompositeOperation = 'source-over'
}
function fail(message) { $('stats').value = `Simulation stopped: ${message}`; pending = true; play(false) }
worker.onerror = e => fail(e.message)
worker.onmessage = ({ data }) => {
  if (data.error) return fail(data.error)
  pending = false
  const now = performance.now()
  blendTime = running && data.steps && latest?.count === data.count && latest.tick < data.tick
    ? Math.min(150, now - arrived) : 0
  arrived = now
  spare = latest?.frame.buffer
  latest = data
  dirty = true
  if (data.steps) {
    elapsed = data.ms / data.steps
    ticks += data.steps
    compute += data.ms
  }
  $('stats').value = `${data.count} bodies · ${data.cells} cells · t ${(data.tick*.004).toFixed(3)}`
  // A slow solve can finish between display frames. Start the next one immediately.
  if (!document.hidden) dispatch()
}
function dispatch() {
  if (!pending && (reset || refresh || singles || (running && credit >= 1))) {
    const scene = $('scene').value, count = scene === 'binary' ? 2 : Number($('count').value)
    const steps = reset || refresh ? 0 : singles ? 1 : Math.min(elapsed > 12 ? 1 : 3, Math.floor(credit))
    if (steps && singles) singles--
    else credit -= steps
    worker.postMessage({ scene, count, reset, steps, gravity: Number($('gravity').value),
      theta: Number($('theta').value), showTree: $('tree').checked, buffer: spare }, spare ? [spare] : [])
    pending = true
    reset = refresh = false
    spare = undefined
  }
}
function animate(now) {
  if (!measuredAt) measuredAt = now
  if (now - measuredAt >= 1000) {
    const seconds = (now-measuredAt)/1000
    $('rate').textContent = ticks ? `${Math.round(frames/seconds)} fps · ${(ticks/seconds).toFixed(1)} steps/s · ${(compute/ticks).toFixed(1)} ms/step` : 'Paused'
    frames = ticks = compute = 0
    measuredAt = now
  }
  if (dirty && latest) {
    const alpha = renderStars && blendTime ? Math.min(1, Math.max(0, (now-arrived)/blendTime)) : 1
    draw(latest, alpha)
    frames++
    dirty = alpha < 1
  }
  if (running) credit = Math.min(3, credit + (now-last)*.06*Number($('speed').value))
  last = now
  dispatch()
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
installed(() => false)
const saved = kept('physics')
appBar('physics', saved, path => {
  if (path === '/auth/logout') {
    if (!navigator.onLine) return alert("You're offline. Connect to sign out.")
    saved.clear()
  }
  location.assign(path)
}, homeScreen('Physics', '/icon.svg'))
