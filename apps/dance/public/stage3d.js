// The stage in 3D, drawn with WebGL2 on the camera and helpers the traffic simulator uses (/view3d.js). It draws whatever
// `source` says each frame, so the flat stage stays the one place things are worked out: where everyone is, who's picked
// and who this person is. Stage units throughout; the world's y is the stage's turned round, so the audience is at less y
// and the view from it has the stage's right on the right, as on the flat stage.
import { aim, orbit, ease, seeing, seen, programs, buffer, layout, lathe } from './view3d.js'

const COMMON = `#version 300 es
precision highp float;
uniform mat4 seen;
uniform vec3 eye;
uniform float now;
`
const CORNERS = 'const vec2 corner[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));'
// Pools of coloured light on the floor and the wall behind, and the light that follows whoever is picked.
const LIGHT = `
uniform vec4 pools[6];
uniform vec3 tints[6];
uniform vec4 follow;
vec3 lit(vec2 p) {
  vec3 l = vec3(.42);
  for (int i = 0; i < 6; i++) { vec2 q = p-pools[i].xy; l += tints[i]*pools[i].w*exp(-dot(q,q)/(pools[i].z*pools[i].z)); }
  vec2 f = p-follow.xy;
  return l + vec3(1.,.95,.86)*follow.w*exp(-dot(f,f)/(follow.z*follow.z));
}
`
const SHADERS = {
  // The floor: boards on the stage, darker wings, a lip of light at the front, and dark beyond.
  floor: [`${CORNERS}
    uniform vec4 area;
    out vec2 at;
    void main() { at = mix(area.xy, area.zw, corner[gl_VertexID]); gl_Position = seen*vec4(vec3(at,0.)-eye,1.); }`,
  `${LIGHT}
    uniform vec3 size;
    in vec2 at; out vec4 o;
    void main() {
      vec2 p = vec2(at.x,-at.y);
      float w = size.x, d = size.y, wing = size.z;
      bool on = abs(p.x) < w && abs(p.y) < d, side = abs(p.x) < w+wing && abs(p.y) < d+.02;
      vec3 c = on ? vec3(.24,.19,.30) : side ? vec3(.13,.11,.17) : vec3(.05,.045,.07);
      if (on) {
        float board = fract(p.y*2.);
        c *= .93+.07*smoothstep(0.,.05,board)*smoothstep(1.,.95,board);
        vec2 g = abs(fract(p+.5)-.5);
        c += (1.-smoothstep(0.,.022,min(g.x,g.y)))*.04 + (1.-smoothstep(0.,.03,min(abs(p.x),abs(p.y))))*.07;
      }
      c *= on || side ? lit(p)*1.5 : vec3(1.);
      c += abs(p.x) < w ? (1.-smoothstep(0.,.09,abs(p.y-d)))*vec3(.6,.45,1.) : vec3(0.);
      o = vec4(mix(vec3(.03,.025,.05), c, exp(-length(vec3(at,0.)-eye)/70.)), 1.);
    }`],
  // A cyclorama behind the stage, washed by the lights.
  wall: [`${CORNERS}
    uniform vec4 area;
    out vec2 at;
    void main() { vec2 c = corner[gl_VertexID]; at = vec2(mix(area.x, area.z, c.x), c.y*area.w); gl_Position = seen*vec4(vec3(at.x, area.y, at.y)-eye,1.); }`,
  `${LIGHT}
    in vec2 at; out vec4 o;
    void main() {
      float h = at.y/5.;
      vec3 c = mix(vec3(.38,.16,.42), vec3(.05,.05,.13), smoothstep(0.,1.,h));
      c *= .55+.45*lit(vec2(at.x, 0.))*.8;
      o = vec4(c, 1.);
    }`],
  // A dancer: lit from the audience, with a rim of light behind, a little bigger and glowing when picked.
  figure: [`
    layout(location=0) in vec4 shape;
    layout(location=3) in vec4 bend;
    layout(location=1) in vec4 spot;
    layout(location=2) in vec4 tint;
    out vec3 n, colour, world;
    out float glow;
    void main() {
      vec3 p = shape.xyz*(1.+spot.z*.07);
      p.xy += spot.xy;
      world = p;
      n = bend.xyz;
      colour = mix(tint.rgb, vec3(.93,.85,.78), shape.w*.6);
      colour = mix(colour, vec3(dot(colour, vec3(.33))), tint.a*.75)*(1.-tint.a*.35);
      glow = spot.z*(.6+.4*sin(now*4.)) + spot.w*.5;
      gl_Position = seen*vec4(p-eye,1.);
    }`,
  `in vec3 n, colour, world; in float glow; out vec4 o;
    void main() {
      vec3 N = normalize(n), V = normalize(eye-world);
      float key = max(dot(N, normalize(vec3(.35,-1.,1.3))), 0.), fill = .32+.22*N.z, rim = pow(1.-max(dot(N,V),0.), 3.);
      o = vec4(colour*(key*.85+fill) + rim*vec3(.75,.6,1.)*.55 + glow*vec3(.55,.45,1.)*.3, 1.);
    }`],
  // On the floor under each: a soft shadow, a breathing ring for the picked, a gold one for this person.
  mark: [`${CORNERS}
    layout(location=1) in vec4 spot;
    layout(location=2) in vec4 tint;
    out vec2 uv; out vec4 colour; out float kind;
    void main() {
      uv = corner[gl_VertexID]*2.-1.;
      colour = tint; kind = spot.z;
      gl_Position = seen*vec4(vec3(spot.xy+uv*spot.w, .006+kind*.002)-eye,1.);
    }`,
  `in vec2 uv; in vec4 colour; in float kind; out vec4 o;
    void main() {
      float r = length(uv);
      if (kind < .5) { o = vec4(0.,0.,0., .6*smoothstep(1.,.15,r)); return; }
      float ring = exp(-pow((r-.78)*(kind < 1.5 ? 10. : 14.), 2.));
      float beat = kind < 1.5 ? .65+.35*sin(now*4.) : .9;
      o = vec4(colour.rgb, ring*beat*colour.a);
    }`],
  // Each dancer's path through the whole song, rising with time: a band turned to face whoever is looking.
  ribbon: [`
    layout(location=0) in vec4 place;
    layout(location=1) in vec4 way;
    layout(location=2) in vec4 tint;
    uniform float high;
    out vec4 colour; out float near;
    void main() {
      vec3 p = place.xyz, side = normalize(cross(way.xyz, eye-p)+vec3(1e-5));
      p += side*place.w*.1;
      near = exp(-abs(place.z-high)*5.);
      colour = tint;
      gl_Position = seen*vec4(p-eye,1.);
    }`,
  `in vec4 colour; in float near; out vec4 o;
    void main() { o = vec4(colour.rgb*(.75+near*.8), colour.a*(.45+near*.5)); }`],
  // Where each dancer is on their ribbon now.
  bead: [`
    layout(location=0) in vec4 place;
    layout(location=2) in vec4 tint;
    uniform float focal;
    out vec4 colour;
    void main() {
      colour = tint;
      vec3 p = place.xyz-eye;
      gl_Position = seen*vec4(p,1.);
      gl_PointSize = clamp(.32*focal/length(p), 3., 40.);
    }`,
  `in vec4 colour; out vec4 o;
    void main() { float r = length(gl_PointCoord-.5)*2.; if (r > 1.) discard; o = vec4(mix(vec3(1.), colour.rgb, smoothstep(0.,.6,r)), 1.); }`],
}

// A dancer about 1.7 tall: feet, legs, waist, chest, shoulders, neck; then a head.
function figure() {
  const out = []
  lathe(out, 0, 0, [[0, 0], [.17, 0], [.15, .45], [.12, .8], [.15, .95], [.19, 1.2], [.21, 1.32], [.12, 1.4], [.05, 1.45], [0, 1.45]], 18)
  const head = []
  for (let i = 0; i <= 8; i++) { const a = Math.PI * (i / 8 - .5); head.push([Math.cos(a) * .12, 1.58 + Math.sin(a) * .13]) }
  lathe(out, 0, 1, head, 16)
  return new Float32Array(out)
}

// The colours of the page's own variables as numbers from 0 to 1, whatever way they're written.
const scratch = document.createElement('canvas').getContext('2d')
function rgb(css) {
  scratch.fillStyle = '#000'
  scratch.fillStyle = css.trim() || '#888'
  const hex = scratch.fillStyle
  if (hex.startsWith('#')) return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  return (hex.match(/[\d.]+/g) ?? [136, 136, 136]).slice(0, 3).map(n => Number(n) / 255)
}

export const CAMERAS = ['Top', 'Balcony', 'Front row', 'Wings', 'My view', 'Director']

// `source` gives, each frame: spots() as [x, y] or null for each person, picked(id), me() and label(i); playing() and
// moment() ([formation, how far walked]) while it plays; time() for the ribbons. `tap(x, y, reach)` is a tap on the
// floor in stage units, or on a dancer, who is given as their own spot.
// `keep` keeps each picture until the next, so it can be copied, as a recording does; `scale` fixes its pixels to a dot.
export function stage3d(holder, { stage, people, source, tap, keep = false, scale = 0 }) {
  const canvas = document.createElement('canvas')
  canvas.className = 'stage3d'
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'The stage in 3D. Drag to look around, pinch to come closer.')
  const tags = document.createElement('div')
  tags.className = 'stage3d-tags'
  holder.append(canvas, tags)
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: keep })
  if (!gl) { canvas.remove(); tags.remove(); return null }
  const { half_width: w, half_depth: d, wing } = stage
  const shown = programs(gl, COMMON, SHADERS)
  const shape = figure(), body = buffer(gl, shape), spots = buffer(gl), tints = buffer(gl), marks = buffer(gl), markTints = buffer(gl)
  const ribbonPlaces = buffer(gl), beads = buffer(gl), beadTints = buffer(gl)
  const ways = {
    none: gl.createVertexArray(),
    figures: layout(gl, [[0, body, 4, 32, 0, 0], [3, body, 4, 32, 16, 0], [1, spots, 4, 0, 0, 1], [2, tints, 4, 0, 0, 1]]),
    marks: layout(gl, [[1, marks, 4, 0, 0, 1], [2, markTints, 4, 0, 0, 1]]),
    ribbons: layout(gl, [[0, ribbonPlaces, 4, 48, 0, 0], [1, ribbonPlaces, 4, 48, 16, 0], [2, ribbonPlaces, 4, 48, 32, 0]]),
    beads: layout(gl, [[0, beads, 4, 0, 0, 0], [2, beadTints, 4, 0, 0, 0]]),
  }
  const colours = getComputedStyle(document.documentElement)
  const groupColour = people.map(p => rgb(colours.getPropertyValue(`--group${p.color}`)))
  const violet = rgb(colours.getPropertyValue('--violet') || '#8a6cff')
  // Warm from the front, cool from the sides, a wash of the piece's own colours behind.
  const groupTints = [...new Set(people.map(p => p.color))].slice(0, 2).map(c => groupColour[people.findIndex(p => p.color === c)])
  const pools = [[0, d * .4, w * .9, .55], [-w * .6, -d * .3, w * .55, .4], [w * .6, -d * .3, w * .55, .4], [0, -d * .7, w * .7, .35], [-w, d, w * .5, .18], [w, d, w * .5, .18]]
  const poolTints = [[1, .82, .62], groupTints[0] ?? [.5, .4, 1], groupTints[1] ?? groupTints[0] ?? [.9, .4, .7], [.45, .4, 1], [.6, .5, 1], [.6, .5, 1]]
  const labels = people.map(p => { const t = document.createElement('span'); t.style.setProperty('--group', `var(--group${p.color})`); tags.append(t); return t })

  // The camera circles the stage, or stands where this person stands, facing the audience.
  const wide = 2 * (w + wing)
  const fit = () => wide / 2 * 1.08 * view.focal / (canvas.width / 2 || 1)
  const view = { focal: 600, lift: 0 }
  let mode = 'Balcony', goal = null, now = null, standing = 0, beside = { yaw: Math.PI, pitch: .42, far: 5.2 }, mine = null
  function preset(name) {
    const far = fit()
    return {
      Top: { x: 0, y: 0, z: 0, yaw: 0, pitch: 1.53, far: far * 1.02 },
      Balcony: { x: 0, y: d * .1, z: .4, yaw: 0, pitch: .62, far: far * 1.12 },
      'Front row': { x: 0, y: -d * .1, z: 1, yaw: 0, pitch: .1, far: d + 4.5 },
      Wings: { x: 0, y: 0, z: .7, yaw: 1.25, pitch: .32, far: far * .95 },
    }[name] ?? { x: 0, y: 0, z: .4, yaw: 0, pitch: .7, far }
  }
  function choose(name) {
    mode = name
    // Worked out on the next frame, once the canvas knows its size.
    if (CAMERAS.includes(name) && name !== 'My view' && name !== 'Director') goal = null
  }

  // Ribbons: built once for the song, drawn rising to `tall`.
  const tall = Math.max(4, d * 1.4)
  let ribbonCount = 0, ribbonEnd = 1, withRibbons = false
  function ribbons(paths, end) {
    ribbonEnd = Math.max(1, end)
    const out = []
    paths.forEach((path, n) => {
      if (!path || path.length < 2) return
      const [r, g, b] = groupColour[n]
      const at = path.map(([t, x, y]) => [x, -y, .02 + t / ribbonEnd * tall])
      for (let k = 0; k + 1 < at.length; k++) {
        const a = at[k], c = at[k + 1], way = c.map((v, i) => v - a[i])
        for (const [p, side] of [[a, -1], [c, -1], [c, 1], [a, -1], [c, 1], [a, 1]]) out.push(...p, side, ...way, 0, r, g, b, .85)
      }
    })
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonPlaces)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW)
    ribbonCount = out.length / 12
  }

  // Fingers: one looks around, two pinch closer and turn; a short tap picks.
  const fingers = new Map()
  let moved = 0, pair = null
  const both = () => { const [a, b] = [...fingers.values()]; return { apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), turn: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 } }
  const free = () => { if (mode !== 'Free') { goal = { ...now }; mode = 'Free'; changed?.(mode) } }
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId)
    if (!fingers.size) moved = 0
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, from: performance.now() })
    pair = fingers.size === 2 ? both() : null
    if (fingers.size > 1) moved = 99
  }
  canvas.onpointermove = e => {
    const f = fingers.get(e.pointerId)
    if (!f) return
    const dx = e.clientX - f.x, dy = e.clientY - f.y
    if (fingers.size === 1) {
      moved += Math.hypot(dx, dy)
      if (moved < 8) return
      if (mode === 'My view') { beside.yaw -= dx * .006; beside.pitch = Math.max(.08, Math.min(1.2, beside.pitch + dy * .005)) }
      else { free(); goal.yaw -= dx * .006; goal.pitch = Math.max(.05, Math.min(1.55, goal.pitch + dy * .005)) }
    }
    f.x = e.clientX
    f.y = e.clientY
    if (fingers.size !== 2 || !pair) return
    const g = both()
    if (mode !== 'My view') {
      free()
      goal.far = Math.max(2, Math.min(fit() * 3, goal.far * pair.apart / g.apart))
      goal.yaw -= Math.atan2(Math.sin(g.turn - pair.turn), Math.cos(g.turn - pair.turn))
    }
    pair = g
  }
  canvas.onpointerup = e => {
    const f = fingers.get(e.pointerId)
    fingers.delete(e.pointerId)
    pair = null
    if (f && moved < 8 && !fingers.size && performance.now() - f.from < 600) picked(e)
  }
  canvas.onpointercancel = e => { fingers.delete(e.pointerId); pair = null }
  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    if (mode === 'My view') return
    free()
    goal.far = Math.max(2, Math.min(fit() * 3, goal.far * Math.exp(e.deltaY * .0015)))
  }, { passive: false })
  let changed = null

  // A tap near a dancer is theirs; anywhere else is the floor there.
  function picked(e) {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    let best = -1, least = 30
    last.forEach((at, n) => {
      if (!at) return
      for (const z of [.4, 1, 1.5]) {
        const s = seen(view, [at[0], -at[1], z], canvas)
        const far = s && Math.hypot(s.x - x, s.y - y)
        if (s && far < least) { least = far; best = n }
      }
    })
    if (best >= 0) { tap(last[best][0], last[best][1], .1); return }
    const ray = rayAt(x, y)
    if (!ray) return
    const { point, unit } = ray
    tap(point[0], -point[1], 22 * unit)
  }
  function rayAt(x, y) {
    const k = view.focal / canvas.width * canvas.clientWidth
    const sx = (x - canvas.clientWidth / 2) / k, sy = (canvas.clientHeight / 2 - y) / k
    const dir = [0, 1, 2].map(i => view.ahead[i] + view.side[i] * sx + view.up[i] * sy)
    if (dir[2] > -1e-4) return null
    const t = -view.eye[2] / dir[2]
    return { point: [0, 1].map(i => view.eye[i] + dir[i] * t), unit: t * Math.hypot(...dir) / k }
  }

  // Each frame: where everyone is, eased so they glide, and the camera.
  let last = people.map(() => null), drawn = people.map(() => null), before = performance.now(), frame = 0, alive = true
  function draw(time) {
    if (!alive) return
    frame = requestAnimationFrame(draw)
    if (!canvas.isConnected) { stop(); return }
    if ((document.hidden && !keep) || !canvas.clientWidth) return
    const seconds = Math.min(.1, (time - before) / 1000)
    before = time
    const k = scale || Math.min(devicePixelRatio, 2), cw = Math.round(canvas.clientWidth * k), ch = Math.round(canvas.clientHeight * k)
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
    // Wide enough across on a tall phone.
    view.focal = Math.min(Math.sqrt(cw * ch) * .95, cw * .95)
    if (!goal) goal = preset(mode === 'Director' || mode === 'My view' ? 'Balcony' : mode)
    if (!now) now = { ...goal }
    const playing = source.playing()
    last = source.spots()
    const follow = 1 - Math.exp(-seconds * (playing ? 40 : 9))
    drawn = last.map((at, n) => !at ? null : !drawn[n] ? [...at] : [drawn[n][0] + (at[0] - drawn[n][0]) * follow, drawn[n][1] + (at[1] - drawn[n][1]) * follow])
    // The director: overhead as a formation lands, low and to one side on the walk, swinging the other way on the next.
    if (mode === 'Director') {
      const [i, walked] = playing ? source.moment() : [0, 0]
      const swing = Math.sin(Math.PI * walked), sideways = i % 2 ? 1 : -1
      goal = { x: 0, y: d * .05, z: .5, yaw: sideways * .95 * swing, pitch: 1.25 - .95 * swing, far: fit() * (1.08 - .3 * swing) }
    }
    ease(now, goal, seconds, mode === 'Director' ? 2.4 : 6)
    mine = source.me()
    const meAt = people.findIndex(p => p.id === mine)
    const wanted = mode === 'My view' && meAt >= 0 && drawn[meAt] ? 1 : 0
    standing += (wanted - standing) * (1 - Math.exp(-seconds * 4))
    const round = orbit(now)
    if (standing > .001 && meAt >= 0 && drawn[meAt]) {
      const [x, y] = drawn[meAt]
      // Just behind and above their own shoulders, looking out the way they face.
      const stood = orbit({ x, y: -y, z: 1.1, ...beside })
      const s = standing * standing * (3 - 2 * standing), mix = (a, b) => a.map((v, i) => v + (b[i] - v) * s)
      const yaw = Math.atan2(Math.sin(beside.yaw - now.yaw), Math.cos(beside.yaw - now.yaw)) * s + now.yaw
      Object.assign(view, aim(mix(round.eye, stood.eye), yaw, now.pitch + (beside.pitch - now.pitch) * s))
    } else Object.assign(view, round)
    paint(playing)
    place(meAt)
  }

  function paint(playing) {
    const { width, height } = canvas
    const use = name => {
      const { program, at } = shown[name]
      gl.useProgram(program)
      gl.uniformMatrix4fv(at.seen, false, seeing(view, width, height, .05, 400))
      if (at.eye) gl.uniform3fv(at.eye, view.eye)
      if (at.now) gl.uniform1f(at.now, performance.now() / 1000 % 1000)
      if (at['pools[0]']) {
        gl.uniform4fv(at['pools[0]'], pools.flatMap(([x, y, r, s]) => [x, y, r, s * (playing ? 1.25 : 1)]))
        gl.uniform3fv(at['tints[0]'], poolTints.flat())
        const chosen = last.filter((at, n) => at && source.picked(people[n].id))
        const cx = chosen.reduce((s, a) => s + a[0], 0) / (chosen.length || 1), cy = chosen.reduce((s, a) => s + a[1], 0) / (chosen.length || 1)
        gl.uniform4f(at.follow, cx, cy, 1.6 + Math.sqrt(chosen.length) * .5, chosen.length ? .9 : 0)
      }
      return at
    }
    gl.viewport(0, 0, width, height)
    gl.clearColor(.03, .025, .05, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.disable(gl.CULL_FACE)
    gl.bindVertexArray(ways.none)
    let at = use('floor')
    gl.uniform4f(at.area, -(w + wing + 6), -(d + 8), w + wing + 6, d + .6)
    gl.uniform3f(at.size, w, d, wing)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
    at = use('wall')
    gl.uniform4f(at.area, -(w + wing), d + .6, w + wing, 5)
    gl.drawArrays(gl.TRIANGLES, 0, 6)

    // Everyone, then what's on the floor and the ribbons, which are seen through.
    const spotData = [], tintData = [], markData = [], markTint = []
    people.forEach((p, n) => {
      const at = drawn[n]
      if (!at) return
      const pick = source.picked(p.id) ? 1 : 0, me = p.id === mine ? 1 : 0
      spotData.push(at[0], -at[1], pick, me)
      tintData.push(...groupColour[n], 0)
      markData.push(at[0], -at[1], 0, .42)
      markTint.push(0, 0, 0, 1)
      if (pick) { markData.push(at[0], -at[1], 1, .62); markTint.push(...violet, 1) }
      if (me) { markData.push(at[0], -at[1], 2, .55); markTint.push(1, .8, .3, 1) }
    })
    const count = spotData.length / 4
    gl.bindBuffer(gl.ARRAY_BUFFER, spots); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spotData), gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, tints); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tintData), gl.DYNAMIC_DRAW)
    use('figure')
    gl.bindVertexArray(ways.figures)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, shape.length / 8, count)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    gl.bindBuffer(gl.ARRAY_BUFFER, marks); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(markData), gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, markTints); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(markTint), gl.DYNAMIC_DRAW)
    use('mark')
    gl.bindVertexArray(ways.marks)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, markData.length / 4)
    if (withRibbons && ribbonCount) {
      const high = .02 + Math.max(0, Math.min(1, source.time() / ribbonEnd)) * tall
      at = use('ribbon')
      gl.uniform1f(at.high, high)
      gl.bindVertexArray(ways.ribbons)
      gl.drawArrays(gl.TRIANGLES, 0, ribbonCount)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      const beadData = [], beadTint = []
      drawn.forEach((at, n) => { if (at) { beadData.push(at[0], -at[1], high, 1); beadTint.push(...groupColour[n], 1) } })
      gl.bindBuffer(gl.ARRAY_BUFFER, beads); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(beadData), gl.DYNAMIC_DRAW)
      gl.bindBuffer(gl.ARRAY_BUFFER, beadTints); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(beadTint), gl.DYNAMIC_DRAW)
      at = use('bead')
      gl.uniform1f(at.focal, view.focal)
      gl.bindVertexArray(ways.beads)
      gl.drawArrays(gl.POINTS, 0, beadData.length / 4)
    }
    gl.depthMask(true)
  }

  // Each one's number, or name, over their head.
  function place(meAt) {
    people.forEach((p, n) => {
      const at = drawn[n], tag = labels[n]
      const s = at ? seen(view, [at[0], -at[1], 1.95], canvas) : null
      if (!s || s.x < -40 || s.x > canvas.clientWidth + 40 || s.y < -20 || s.y > canvas.clientHeight + 20) { tag.hidden = true; return }
      tag.hidden = false
      tag.textContent = source.label(n)
      tag.className = source.picked(p.id) ? 'picked' : p.id === mine ? 'me' : ''
      tag.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%) scale(${Math.max(.6, Math.min(1.15, 9 / s.deep))})`
    })
  }

  function stop() { alive = false; cancelAnimationFrame(frame) }
  frame = requestAnimationFrame(draw)
  return {
    canvas,
    choose,
    get mode() { return mode },
    onchange(f) { changed = f },
    ribbons,
    showRibbons(on) { withRibbons = on },
    // Where a dancer is on the screen, for tests and for anything laid over the canvas.
    where(id) {
      const n = people.findIndex(p => p.id === id), at = drawn[n]
      return at ? seen(view, [at[0], -at[1], 1], canvas) : null
    },
    dispose() { stop(); canvas.remove(); tags.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}

// Every dancer's path through the song, as [time, x, y] every so often: `at(t)` says where everyone is then.
export function pathsThrough(people, end, at, step = .2) {
  const out = people.map(() => [])
  for (let t = 0; t <= end + 1e-6; t += step) {
    const spots = at(t)
    people.forEach((p, n) => { const s = spots[n]; if (s) out[n].push([t, s[0], s[1]]) })
  }
  return out
}
