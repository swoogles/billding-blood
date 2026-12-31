// The living highway: looking around it, causing trouble on it, and riding along.
import { appBar } from '/bar.js'
import { installed } from '/install.js'
import { homeScreen } from '/home.js'
import { kept } from '/outbox.js'
import { device, copy } from '/report.js'
import { highway, spot, ground, across, LANES, RAISED, STRETCH } from '/road.js'
import { scene } from '/scene.js'
import { aim, seen as onScreen } from '/view3d.js'
import { noise } from '/noise.js'

const RELEASE = 'APP-RELEASE' // the commit, from tools/site.mjs
const SIZES = [1000, 3000, 10000, 30000, 100000, 300000, 1000000]
const DENSITY = { light: 20, busy: 36, heavy: 48 } // cars to a kilometre of lane
const STEP = 100 // milliseconds of traffic at a time
const TOOLS = {
  brake: ['Brake', 'Tap a car to make it brake hard'],
  stall: ['Stall', 'Tap a car to break it down. Tap it again to fix it'],
  close: ['Close', 'Tap a lane or a ramp to close it. Tap the barrier to open it'],
  flood: ['Flood', 'Tap a ramp to send everyone down it. Tap it again to stop'],
  ride: ['Ride', 'Tap a car to ride along'],
}

document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/highway.css">')
document.body.classList.add('highway')
document.getElementById('stage').hidden = true
document.getElementById('dock').insertAdjacentHTML('beforebegin', `<main id="highway">
  <canvas tabindex="0" aria-label="A highway at dusk, in 3D. Drag to move, pinch or scroll to zoom, twist to turn, and drag two fingers up or down to tilt. Arrow keys move and plus and minus zoom."></canvas>
  <header><h1>Embouteillage</h1><output id="flow" aria-live="off">Getting everyone on the road…</output><output id="bound" aria-live="off"></output><button id="speed-note" title="Copy a report of how this is running"></button></header>
  <button id="more" aria-controls="dials-panel" aria-expanded="false">Settings</button>
  <div id="weather"><button id="rain" aria-pressed="false">Rain</button><button id="sound" aria-pressed="false">Sound</button></div>
  <aside id="dials-panel" aria-label="Settings" hidden>
    <label>Cars <select id="cars">${SIZES.map(n => `<option value="${n}"${n === 10000 ? ' selected' : ''}>${n.toLocaleString('en-US')}</option>`).join('')}</select></label>
    <label>Traffic <select id="density"><option value="light">Light</option><option value="busy" selected>Busy</option><option value="heavy">Heavy</option></select></label>
    <label>Speed limit <output id="limit-said">110 km/h</output><input id="limit" type="range" min="40" max="140" step="10" value="110"></label>
    <label>Lane changing <output id="eager-said">50%</output><input id="eager" type="range" min="0" max="100" step="10" value="50"></label>
    <button id="restart">Start over</button>
    <button id="bench">Benchmark</button>
    <a href="/?scene=ring-16">Small roads and junctions</a>
  </aside>
  <p id="hint" role="status"></p>
  <div id="riding" hidden><button id="seat">Driver's seat</button><button id="slam">Brake!</button><button id="out">Get out</button></div>
  <section aria-label="What to do">
    <div id="tools" role="group" aria-label="What a tap does">${Object.entries(TOOLS).map(([k, [name]]) => `<button data-tool="${k}" aria-pressed="${k === 'brake'}">${name}</button>`).join('')}</div>
    <div id="moves"><button id="play">Pause</button><button id="find">Find jam</button><button id="junction">Junction</button><button id="whole">See all</button><button id="clear">Clear up</button></div>
  </section>
  <div id="timing" role="status" hidden><strong></strong><progress max="1" value="0" aria-label="Benchmark progress"></progress><span>Leave it alone until it says it's finished.</span><button>Stop</button></div>
  <dialog id="report" aria-labelledby="report-name"><h2 id="report-name">Benchmark finished</h2><pre></pre><div><button id="report-copy">Copy results</button><button id="report-close">Close</button></div></dialog>
</main>`)

const $ = id => document.getElementById(id), root = $('highway'), canvas = root.querySelector('canvas')
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let picture, trouble = ''
try { picture = scene(canvas) } catch (error) { trouble = error.message; console.error(JSON.stringify({ stage: 'scene', detail: trouble })) }

const worker = new Worker('/drive.js')
let road, round = 0, frame = null, next = null, began = 0, lasts = STEP, asked = false, spare = [], acts = [], waiting = []
let flooded = null, raining = false, sound = null
let playing = true, tool = 'brake', restless = !calm, still = false
let picked = null, chosenAt = 0, ride = null

// ---- Traffic ----

const limit = () => Number($('limit').value) / 3.6
const orders = () => ({ limit: limit(), eager: Number($('eager').value) / 100, wet: raining ? 1 : 0 })
function begin() {
  const count = Number($('cars').value)
  road = highway(count / LANES / DENSITY[$('density').value] * 1000)
  picture.lay(road)
  frame = next = null
  picked = ride = null
  acts = []
  waiting = []
  spare = []
  flooded = null
  round++
  asked = true
  $('flow').textContent = 'Getting everyone on the road…'
  worker.postMessage({ start: true, round, count, ways: road.ways, ramps: road.ramps, segment: road.segment, close: near(), ...orders() })
  riding()
}
const near = () => picture.close(view.eye, Math.min(650, 300 + 200 * Math.min(2, devicePixelRatio)))

function ask(steps) {
  if (asked) return
  asked = true
  const old = spare.pop()
  waiting = acts.map(a => a.then)
  worker.postMessage({ round, steps, ride, close: near(), acts: acts.map(({ then, ...a }) => a), ...old, ...orders() }, old ? [old.frame.buffer, old.who.buffer] : [])
  acts = []
}
worker.onmessage = ({ data }) => {
  if (data.round !== round) return
  asked = false
  if (data.error) { $('flow').textContent = `${data.error}. Pick fewer cars under Settings.`; frame = null; return }
  data.done.forEach((ok, i) => waiting[i]?.(ok))
  waiting = []
  steps.push(data.ms)
  if (steps.length > 200) steps.shift()
  if (!frame || !data.moved) { const at = part(); swap(data); if (!data.moved) began = performance.now() - at * lasts }
  else next = data
}
worker.onerror = e => { $('flow').textContent = `The traffic stopped: ${e.message}` }
function swap(data) {
  if (frame && spare.length < 2) spare.push({ frame: frame.frame, who: frame.who })
  frame = data
  began = performance.now()
  if (ride !== null) frame.rider = frame.who.subarray(0, frame.here).indexOf(ride)
  if (picked !== null) frame.picked = frame.who.subarray(0, frame.here).indexOf(picked)
  if (performance.now() - said > 450) say()
}
const part = () => frame ? Math.min(1, (performance.now() - began) / lasts) : 0
const act = (a, then) => { acts.push({ ...a, then }); if (!playing) ask(0) }

let said = 0, steps = [], drawn = []
const middle = (list, at = .5) => list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * at))] : 0
const fps = () => drawn.length > 1 ? (drawn.length - 1) / (drawn.at(-1) - drawn[0]) * 1000 : 0
function say() {
  said = performance.now()
  $('flow').textContent = `${frame.count.toLocaleString('en-US')} cars · ${Math.round(frame.mean * 3.6)} km/h · ${frame.standing.toLocaleString('en-US')} standing still`
  $('speed-note').textContent = `${Math.round(fps())} fps · ${middle(steps).toFixed(1)} ms a step`
  $('bound').textContent = ride === null ? '' : going(frame.bound)
}
// Where whoever we're riding with is going.
function going(bound) {
  if (!bound) return ''
  const ramp = road.roads[2 + (bound.on ?? bound.exit)], to = ramp && (ramp.to < LANES ? 'the highway' : 'the ring road')
  if (bound.on !== undefined) return `On the ramp to ${to}`
  if (!ramp) return 'Nowhere to turn off'
  const far = bound.far < 950 ? `${Math.max(50, Math.round(bound.far / 50) * 50)} m` : `${(bound.far / 1000).toFixed(bound.far < 9950 ? 1 : 0)} km`
  return `To ${to} at interchange ${ramp.junction + 1} · ${far}`
}

// ---- Looking ----

// What we look at, from which way and how far. `goal` is where that's heading.
const view = { eye: [0, 0, 100], ahead: [0, 1, 0], side: [1, 0, 0], up: [0, 0, 1], focal: 600, wet: 0 }
let goal = { x: 0, y: 0, yaw: 0, pitch: .3, far: 700 }, now = { ...goal, z: 0 }, turned = { yaw: 0, pitch: .2, far: 15 }, seat = false
const FIELDS = ['x', 'y', 'yaw', 'pitch', 'far']
const widest = () => road.reach * 3.2

// Over an interchange, looking `yaw`.
function over([x, y], yaw) { return { x, y, yaw, pitch: .62, far: 400 } }
function opening() {
  if (road.centers.length) {
    // The one with the most of the town between it and the sunset, a little to one side of the sun.
    goal = over([...road.centers].sort((a, b) => b[0] * .8 - b[1] * .6 - a[0] * .8 + a[1] * .6)[0], .65)
    goal.pitch = .42
    now = { ...goal, z: ground(goal.x, goal.y) + RAISED }
    return
  }
  // Low over the road, looking along it into the sunset.
  let best = 0, most = -Infinity, yaw = 0
  const { first, n } = road.roads[0]
  for (let i = first; i < first + n - 60; i += 8) {
    const a = spot(road, i, 0), b = spot(road, i + 60, 0), dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], far = Math.hypot(dx, dy)
    for (const way of [1, -1]) {
      const score = (dx * -.8 + dy * .6) * way / far + 2 * far / (60 * road.segment) + .3 * (a.at[0] * .8 - a.at[1] * .6) / road.reach
      if (score > most) { most = score; best = i + (way > 0 ? 14 : 46); yaw = Math.atan2(-dx * way, dy * way) }
    }
  }
  const { at } = spot(road, best, 0)
  goal = { x: at[0], y: at[1], yaw: yaw + .3, pitch: .24, far: 95 }
  now = { ...goal, z: at[2] }
}
function everything() {
  leave()
  restless = !calm
  goal = { x: 0, y: 0, yaw: goal.yaw, pitch: 1.05, far: Math.min(widest(), road.reach * Math.max(1.95 * view.focal / canvas.width, 2 * view.focal / canvas.height)) }
}

function look(seconds) {
  const { width, height } = canvas
  view.wet = Math.abs(raining - view.wet) < .01 ? Number(raining) : view.wet + (raining - view.wet) * (1 - Math.exp(-seconds * 1.6))
  // As much to see on a tall phone as on a wide screen.
  view.focal = Math.sqrt(width * height)
  // The controls cover the bottom, so what's looked at goes above them.
  view.lift = ride === null ? .12 : .06
  const follow = 1 - Math.exp(-seconds * 7)
  const car = ride !== null && frame?.rider >= 0 ? place(frame.rider) : null
  let eye, yaw, pitch
  if (car) {
    const heading = Math.atan2(-car.way[0], car.way[1])
    if (now.riding === undefined) now.riding = heading
    now.riding += Math.atan2(Math.sin(heading - now.riding), Math.cos(heading - now.riding)) * (1 - Math.exp(-seconds * (seat ? 14 : 3)))
    yaw = now.riding - turned.yaw
    const tall = car.kind === 2 ? 2.6 : car.kind === 1 ? 2 : 1.5
    if (seat) {
      pitch = turned.pitch - .2 + .05
      const forward = car.kind === 2 ? 6.9 : car.kind === 1 ? .9 : .1
      eye = car.at.map((v, i) => v + car.way[i] * forward - car.right[i] * .35 + (i === 2 ? tall : 0))
    } else {
      pitch = turned.pitch
      const back = turned.far + (car.kind === 2 ? 9 : 0), c = Math.cos(pitch)
      eye = [car.at[0] + Math.sin(yaw) * c * back, car.at[1] - Math.cos(yaw) * c * back, car.at[2] + 1.4 + Math.sin(pitch) * back]
    }
    goal.x = now.x = car.at[0]
    goal.y = now.y = car.at[1]
    now.z = car.at[2]
  } else {
    if (restless && playing) goal.yaw += seconds * .022
    for (const k of FIELDS) now[k] += (k === 'far' ? now.far * (Math.exp(Math.log(goal.far / now.far) * follow) - 1) : (goal[k] - now[k]) * follow)
    now.z = ground(now.x, now.y) + RAISED
    yaw = now.yaw
    pitch = now.pitch
    const c = Math.cos(pitch)
    eye = [now.x + Math.sin(yaw) * c * now.far, now.y - Math.cos(yaw) * c * now.far, now.z + Math.sin(pitch) * now.far]
  }
  eye[2] = Math.max(eye[2], ground(eye[0], eye[1]) + RAISED + .7)
  Object.assign(view, aim(eye, yaw, pitch), { away: car ? 0 : now.far })
}

// Where number `i` of the frame is now, as the graphics chip has it.
function place(i) {
  const f = frame.frame, o = i * 8, t = part(), way = f[o + 5]
  const p = spot(road, f[o] + (f[o + 1] + f[o + 2] * t) / road.segment, f[o + 3] - f[o + 7] * (1 - t))
  return { at: p.at, way: p.way.map(v => v * way), right: p.right.map(v => v * way), kind: Math.floor(f[o + 4]) % 8, speed: f[o + 6] }
}
// Where something is on the screen, in the page's own dots, and how far away.
function seen(p) {
  const at = onScreen(view, p, canvas)
  return at && at.deep > .5 ? at : null
}
function carAt(x, y, wanted = () => true) {
  let best = null, least = 34
  for (let i = 0; i < frame.here; i++) {
    const car = place(i)
    if (!wanted(car)) continue
    const s = seen(car.at)
    if (!s) continue
    // A car near by may be bigger than a fingertip.
    const off = Math.max(0, Math.hypot(s.x - x, s.y - y) - 2 * view.focal / devicePixelRatio / s.deep) + s.deep * .002
    if (off < least) { least = off; best = i }
  }
  return best
}
const middleOf = i => [...road.points.subarray(i * 4, i * 4 + 3)]
function laneAt(x, y, rampsOnly = false) {
  let best = null, least = 60
  for (const r of road.roads) for (let k = 0; k < r.n; k++) {
    const i = r.first + k
    const middle = seen([road.points[i * 4], road.points[i * 4 + 1], road.points[i * 4 + 2]])
    if (!middle || Math.hypot(middle.x - x, middle.y - y) > 70 + 22 * view.focal / middle.deep) continue
    for (let lane = 0; lane < (r.ramp ? 1 : LANES); lane++) {
      if (rampsOnly && !r.ramp) continue
      const s = seen(r.ramp ? middleOf(i) : spot(road, i, across(lane)).at)
      const off = s && Math.hypot(s.x - x, s.y - y) + s.deep * .002
      if (s && off < least) { least = off; best = { lane: r.lane + lane, s: (r.ramp || lane < LANES / 2 ? k : (r.n - k) % r.n) * road.segment } }
    }
  }
  return best
}

// ---- Trouble ----

let fading
function hint(text, stays) {
  $('hint').textContent = text
  $('hint').classList.add('on')
  clearTimeout(fading)
  if (!stays) fading = setTimeout(() => $('hint').classList.remove('on'), 4200)
}
function pick(i) { picked = frame.who[i]; frame.picked = i; chosenAt = performance.now() }
const held = i => Math.floor(frame.frame[i * 8 + 4] / 8) >= 6 && Math.floor(frame.frame[i * 8 + 4]) % 8 !== 3

function tap(x, y) {
  if (!frame) return
  restless = false
  if (tool === 'close') {
    const barrier = carAt(x, y, c => c.kind === 3)
    if (barrier !== null) { act({ free: frame.who[barrier] }); return hint('Lane open again') }
    const at = laneAt(x, y)
    if (!at) return hint('Tap on the road itself')
    return act(at, ok => hint(ok ? 'Lane closed. Watch them squeeze over' : 'No room there. Try a gap between cars'))
  }
  if (tool === 'flood') {
    if (!road.centers.length) return hint('No room for ramps here. Try lighter traffic or more cars')
    const at = laneAt(x, y, true)
    if (!at) return hint(TOOLS.flood[1])
    const ramp = at.lane - LANES * 2
    flooded = flooded === ramp ? null : ramp
    act({ flood: flooded })
    return hint(flooded === null ? 'Back to normal. Give it a while to clear' : 'Everyone wants that ramp now. Watch it back up')
  }
  const i = carAt(x, y, c => c.kind !== 3)
  if (i === null) return hint(TOOLS[tool][1])
  const who = frame.who[i]
  pick(i)
  if (tool === 'ride') return board(who)
  if (tool === 'stall' && held(i)) { act({ free: who }); return hint('Fixed, and on its way') }
  act({ hold: who, seconds: tool === 'stall' ? undefined : 8 })
  hint(tool === 'stall' ? 'Broken down. Tap it again to fix it' : 'It\'s braking. Watch the red spread backward')
}
function board(who) {
  ride = who
  frame.rider = frame.who.subarray(0, frame.here).indexOf(who)
  now.riding = undefined
  turned = { yaw: 0, pitch: .2, far: 15 }
  picked = null
  riding()
  hint('Drag to look around')
}
function leave() {
  if (ride === null) return
  goal = { ...goal, yaw: view.ahead[0] || view.ahead[1] ? Math.atan2(-view.ahead[0], view.ahead[1]) : 0, pitch: .35, far: 90 }
  now = { ...goal, far: 20, z: now.z }
  ride = null
  riding()
}
function riding() { $('riding').hidden = ride === null; $('seat').textContent = seat ? 'From behind' : 'Driver\'s seat' }

// Goes to wherever the most cars are standing still.
function findJam() {
  // A stretch at a time, which is always all one road.
  const bins = new Map(), f = frame.frame
  for (let i = 0; i < frame.here; i++) {
    if (f[i * 8 + 6] > 2.5 || Math.floor(f[i * 8 + 4]) % 8 === 3) continue
    const k = Math.floor(f[i * 8] / STRETCH) * f[i * 8 + 5]
    const b = bins.get(k) ?? { n: 0, sum: 0 }
    b.n++
    b.sum += f[i * 8]
    bins.set(k, b)
  }
  const worst = [...bins.values()].sort((a, b) => b.n - a.n)[0]
  leave()
  if (!worst || worst.n < 3) return hint('No jams right now. Brake a car to start one')
  const { at, way } = spot(road, worst.sum / worst.n, 0)
  restless = !calm
  goal = { x: at[0], y: at[1], yaw: Math.atan2(-way[0], way[1]) + .5, pitch: .45, far: 330 }
  while (goal.yaw - now.yaw > Math.PI) goal.yaw -= 2 * Math.PI
  while (goal.yaw - now.yaw < -Math.PI) goal.yaw += 2 * Math.PI
  hint(`${worst.n} cars at a standstill here`)
}

// Goes to the nearest interchange, or on to the next one from there.
let visited = -1
function junction() {
  const all = road.centers
  if (!all.length) return hint('No room for an interchange here. Try lighter traffic or more cars')
  leave()
  const far = c => Math.hypot(c[0] - now.x, c[1] - now.y)
  const nearest = all.reduce((best, c, i) => far(c) < far(all[best]) ? i : best, 0)
  visited = far(all[nearest]) < 250 ? (nearest + 1) % all.length : nearest
  restless = !calm
  goal = over(all[visited], goal.yaw)
  hint(all.length > 1 ? `Interchange ${visited + 1} of ${all.length}` : 'The interchange')
}

function choose(name) {
  tool = name
  for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool === name)
  hint(TOOLS[name][1])
}
$('tools').onclick = e => { const b = e.target.closest('button'); if (b) choose(b.dataset.tool) }
function play(on) {
  if (playing === on) return
  // Holds everyone exactly where they are, and carries on from there.
  if (!on) still = part()
  else began = performance.now() - still * lasts
  playing = on
  $('play').textContent = on ? 'Pause' : 'Go'
}
$('play').onclick = () => play(!playing)
$('find').onclick = () => { if (frame) findJam() }
$('whole').onclick = everything
$('junction').onclick = () => { if (frame) junction() }
$('rain').onclick = () => {
  raining = !raining
  $('rain').setAttribute('aria-pressed', raining)
  if (!playing) act({})
  hint(raining ? 'Everyone slows down and leaves more room' : 'Drying up')
}
$('sound').onclick = () => {
  sound ??= noise()
  if (!sound) return hint('This browser has no sound')
  sound.turn(!sound.on)
  $('sound').setAttribute('aria-pressed', sound.on)
}
$('clear').onclick = () => { flooded = null; act({ clear: true }); hint('Everything cleared away') }
$('seat').onclick = () => { seat = !seat; now.riding = undefined; turned = { yaw: 0, pitch: .2, far: 15 }; riding() }
$('slam').onclick = () => { act({ hold: ride, seconds: 5 }); hint('Sorry, everyone behind') }
$('out').onclick = leave
$('more').onclick = () => { const open = $('dials-panel').hidden; $('dials-panel').hidden = !open; $('more').setAttribute('aria-expanded', open) }
$('limit').oninput = () => { $('limit-said').textContent = `${$('limit').value} km/h` }
$('eager').oninput = () => { $('eager-said').textContent = `${$('eager').value}%` }
function restart(quiet) { begin(); opening(); play(true); if (!quiet) hint(TOOLS[tool][1]) }
$('cars').onchange = $('density').onchange = $('restart').onclick = () => { restart(); restless = !calm }

// ---- Fingers ----

const fingers = new Map()
let moved = 0, gesture = null
const both = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), turn: Math.atan2(b.y - a.y, b.x - a.x) } }
function pan(dx, dy) {
  const k = now.far / (view.focal / canvas.width * canvas.clientWidth), c = Math.cos(now.yaw), s = Math.sin(now.yaw), deep = dy / Math.max(.3, Math.sin(now.pitch))
  goal.x -= (c * dx + s * deep) * k
  goal.y -= (s * dx - c * deep) * k
  const off = Math.hypot(goal.x, goal.y), most = road.reach * 1.2
  if (off > most) { goal.x *= most / off; goal.y *= most / off }
}
function zoom(by) {
  if (ride !== null) { turned.far = Math.min(80, Math.max(6, turned.far * by)); return }
  goal.far = Math.min(widest(), Math.max(14, goal.far * by))
}
function tilt(by) { goal.pitch = Math.min(1.5, Math.max(.04, goal.pitch + by)) }
function around(dx, dy) {
  if (ride !== null) {
    turned.yaw += dx * .006
    turned.pitch = Math.min(seat ? .9 : 1.4, Math.max(seat ? -.5 : .03, turned.pitch + dy * .005))
  } else { goal.yaw += dx * .006; tilt(dy * .005) }
}
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId)
  if (!fingers.size) moved = 0
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, from: performance.now(), turning: e.button === 2 || e.shiftKey })
  gesture = fingers.size === 2 ? both() : null
  if (fingers.size > 1) moved = 99
}
canvas.onpointermove = e => {
  const f = fingers.get(e.pointerId)
  if (!f || !frame) return
  const dx = e.clientX - f.x, dy = e.clientY - f.y
  if (fingers.size === 1) {
    moved += Math.hypot(dx, dy)
    if (moved < 9) return
    restless = false
    if (ride !== null || f.turning) around(dx, dy); else pan(dx, dy)
  }
  f.x = e.clientX
  f.y = e.clientY
  if (fingers.size !== 2 || !gesture) return
  restless = false
  const g = both(), twist = Math.atan2(Math.sin(g.turn - gesture.turn), Math.cos(g.turn - gesture.turn))
  zoom(gesture.apart / g.apart)
  if (ride === null) { goal.yaw += twist; tilt((g.y - gesture.y) * .006); pan(g.x - gesture.x, 0) }
  gesture = g
}
canvas.onpointerup = e => {
  const f = fingers.get(e.pointerId)
  fingers.delete(e.pointerId)
  gesture = null
  if (f && moved < 9 && !fingers.size && performance.now() - f.from < 600) { const r = canvas.getBoundingClientRect(); tap(e.clientX - r.left, e.clientY - r.top) }
}
canvas.onpointercancel = e => { fingers.delete(e.pointerId); gesture = null }
canvas.oncontextmenu = e => e.preventDefault()
canvas.addEventListener('wheel', e => { e.preventDefault(); restless = false; if (e.ctrlKey || !e.shiftKey) zoom(Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0015))) }, { passive: false })
canvas.onkeydown = e => {
  const go = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]
  if (go) { restless = false; if (ride !== null) around(...go); else pan(...go) }
  else if (e.key === '+' || e.key === '=') zoom(.8)
  else if (e.key === '-') zoom(1.25)
  else if (e.key === ' ') play(!playing)
  else if (e.key === 'Enter') tap(canvas.clientWidth / 2, canvas.clientHeight / 2)
  else if (e.key === 'Escape') leave()
  else return
  e.preventDefault()
}

// ---- Drawing ----

function fit() {
  const k = Math.min(devicePixelRatio, 2), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
}
let before = 0, checked = 0
function paint(seconds, at) {
  fit()
  look(seconds)
  sound?.listen(frame.near, place, { ...view, own: ride !== null && frame.rider >= 0 ? frame.frame[frame.rider * 8 + 6] : null, still: !playing })
  const i = ride === null && performance.now() - chosenAt < 5000 && picked !== null ? frame.picked : -1
  view.flooded = flooded
  return picture.draw(frame, view, at, performance.now() / 1000 % 1000, i >= 0 ? frame.frame.subarray(i * 8, i * 8 + 8) : null)
}
function tick(time) {
  requestAnimationFrame(tick)
  const seconds = Math.min(.1, (time - before) / 1000)
  before = time
  if (!frame || timing?.busy) return
  drawn.push(time)
  if (drawn.length > 60) drawn.shift()
  if (!playing) {
    began = performance.now() - still * lasts
    // Cars that come close still have to be asked for.
    if (time - checked > 200) { checked = time; ask(0) }
  } else {
    if (next && performance.now() - began >= lasts) { const late = performance.now() - began - lasts; swap(next); next = null; began -= Math.min(late, 30) }
    if (!next) ask(1)
  }
  paint(seconds, playing ? part() : still)
}
document.addEventListener('visibilitychange', () => { drawn = []; sound?.hide(document.hidden) })

// ---- Benchmark ----

let timing = null
const pause = ms => new Promise(r => setTimeout(r, ms))
async function until(ready, most = 60000) {
  const from = performance.now()
  while (!ready()) { if (timing.stopped) throw Error('stopped'); if (performance.now() - from > most) throw Error('took too long'); await pause(50) }
}
async function measure(name, seconds) {
  drawn = []
  await pause(700)
  const times = [], was = frame.tick, from = performance.now()
  steps = []
  await new Promise(done => {
    let last = 0
    const each = t => { if (last) times.push(t - last); last = t; performance.now() - from < seconds * 1000 && !timing.stopped ? requestAnimationFrame(each) : done() }
    requestAnimationFrame(each)
  })
  if (timing.stopped) throw Error('stopped')
  const rate = (frame.tick - was) / ((performance.now() - from) / 1000)
  // Drawing the same thing over and over, waiting each time, says what a frame costs however often the screen shows one.
  timing.busy = true
  picture.settle()
  const start = performance.now()
  let n = 0, last
  while (n < 40 && performance.now() - start < 1200) { last = paint(0, part()); picture.settle(); n++ }
  const cost = (performance.now() - start) / n
  timing.busy = false
  const total = times.reduce((a, b) => a + b, 0)
  return `  ${name}: ${(times.length / total * 1000).toFixed(0)} fps, 1 in 10 frames over ${middle(times, .9).toFixed(0)} ms, longest ${Math.max(...times).toFixed(0)} · ${cost.toFixed(1)} ms to draw (${last.cars} whole cars) · ${middle(steps).toFixed(1)} ms a step, ${rate.toFixed(1)} of 10 steps/s`
}
$('bench').onclick = async () => {
  const box = $('timing'), kept = $('cars').value, lines = []
  timing = { stopped: false, busy: false }
  $('dials-panel').hidden = true
  $('more').setAttribute('aria-expanded', false)
  box.hidden = false
  document.body.classList.add('timing')
  box.querySelector('button').onclick = () => { timing.stopped = true }
  const sizes = SIZES.filter(n => n >= 10000)
  let error = ''
  try {
    for (const [i, n] of sizes.entries()) {
      box.querySelector('strong').textContent = `${n.toLocaleString('en-US')} cars, ${i + 1} of ${sizes.length}`
      box.querySelector('progress').value = i / sizes.length
      $('cars').value = n
      $('flow').textContent = ''
      restart(true)
      restless = false
      await until(() => frame || $('flow').textContent.includes('Pick fewer'))
      if (!frame) throw Error($('flow').textContent)
      lines.push(`${n.toLocaleString('en-US')} cars on ${(road.around / 1000).toFixed(0)} km`)
      lines.push(await measure('by the road', 4))
      box.querySelector('progress').value = (i + .5) / sizes.length
      everything()
      restless = false
      now = { ...goal, z: now.z }
      lines.push(await measure('all of it', 4))
    }
  } catch (e) { error = e.message }
  const stopped = timing.stopped
  timing = null
  box.hidden = true
  document.body.classList.remove('timing')
  $('cars').value = kept
  restart(true)
  if (stopped) return hint('Benchmark stopped')
  const text = `${await about()}\nBenchmark: ${$('density').selectedOptions[0].text} traffic, ${$('limit').value} km/h${raining ? ', in the rain' : ''}, each view for 4 s\n\n${lines.join('\n')}${error ? `\nEnded early: ${error}` : ''}\n`
  const dialog = $('report')
  dialog.querySelector('pre').textContent = text
  $('report-copy').textContent = 'Copy results'
  $('report-copy').onclick = async () => { $('report-copy').textContent = await copy(text) ? 'Copied' : 'Select the text to copy it' }
  $('report-close').onclick = () => dialog.close()
  dialog.showModal()
}
async function about() {
  const { gl } = picture, info = gl.getExtension('WEBGL_debug_renderer_info')
  return `Embouteillage ${RELEASE} · ${new Date().toISOString()}\n${await device()}\n${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'WebGL2'} · drawn at ${canvas.width}×${canvas.height}`
}
$('speed-note').onclick = async () => {
  if (!frame) return
  const text = `${await about()}\n${$('flow').textContent} · ${$('density').value}, ${$('limit').value} km/h${raining ? ', in the rain' : ''}\n${$('speed-note').textContent} · ${frame.near} whole cars · from ${Math.round(now.far)} m\n`
  hint(await copy(text) ? 'Report copied' : 'Could not copy the report')
}

canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); frame = null; hint('The graphics stopped. Reload the page to carry on.', true) })

if (picture) {
  restart()
  requestAnimationFrame(tick)
} else {
  $('flow').textContent = trouble ? 'The highway could not be drawn here.' : 'The highway needs WebGL 2, which this browser does not have.'
  $('more').click()
}
installed(() => !!timing)
const saved = kept('traffic')
appBar('traffic', saved, path => {
  if (path === '/auth/logout') {
    if (!navigator.onLine) return alert("You're offline. Connect to sign out.")
    saved.clear()
  }
  location.assign(path)
}, homeScreen('Traffic', '/icon.svg'), { other: false })
