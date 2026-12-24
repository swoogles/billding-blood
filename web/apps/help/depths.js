// Moves a check-in from one question to the next in 3D, with WebGL2. The page is drawn by Blood on canvases; just before
// a tap this takes a picture of it, and once the next screen is drawn, a picture of that, and moves between the two. Which
// way to go, how long for and the feeling's color come from help/depths.blood.
const VERTEX = `#version 300 es
in vec3 p; in vec2 uv; in vec3 extra;
uniform vec3 eye; uniform float focal, aspect;
out vec2 at; out vec3 more;
void main() {
  vec3 v = p - eye; v.y = -v.y;
  float near = 1., far = 40000.;
  gl_Position = vec4(focal / aspect * v.x, focal * v.y, (far + near) / (near - far) * v.z + 2. * far * near / (near - far), -v.z);
  at = uv; more = extra;
}`
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; in vec3 more;
uniform sampler2D before, after;
uniform vec3 ink;
uniform vec3 ripple; // where, in the picture, and how much
uniform float now;
out vec4 color;
void main() {
  float layer = more.x, alpha = more.y, light = more.z;
  vec3 c;
  if (layer < .5) {
    vec2 d = at - ripple.xy;
    float r = length(d * vec2(1., 1.6));
    vec2 uv = at + (r > 0. ? d / r : vec2(0.)) * sin(r * 60. - now * 9.) * ripple.z * .006 * exp(-r * 2.5);
    c = texture(before, uv).rgb;
  } else if (layer < 1.5) c = texture(after, at).rgb;
  else c = mix(ink, vec3(1.), at.y * .5);
  color = vec4(c * light, alpha);
}`
const STRIDE = 8

const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
const out = t => 1 - Math.pow(1 - t, 3)
const inward = t => t * t * t
// How far through `from`..`to` the whole of it is at `t`.
const span = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)))
const mix = (a, b, k) => a + (b - a) * k
const rgb = ink => [(ink >> 16 & 255) / 255, (ink >> 8 & 255) / 255, (ink & 255) / 255]
// The same color, deeper, for looking down into.
const deep = ([r, g, b], k) => [r * k, g * k, b * k]

// A point turned `angle` about an axis through `pivot`: 'x' tips it toward you, 'y' swings it like a door.
function turn([x, y, z], axis, angle, [px, py, pz]) {
  const c = Math.cos(angle), s = Math.sin(angle)
  if (axis === 'y') { const dx = x - px, dz = z - pz; return [px + dx * c + dz * s, y, pz - dx * s + dz * c] }
  const dy = y - py, dz = z - pz
  return [x, py + dy * c - dz * s, pz + dy * s + dz * c]
}

export function depths(surface) {
  let press = null, before = null, canvas = null, gl = null, program = null, buffer = null, textures = null, running = 0

  const still = () => document.documentElement.dataset.motion === 'Minimal' || matchMedia('(prefers-reduced-motion: reduce)').matches

  // The page as it looks now, from every canvas Blood draws on, over the page's own background.
  function picture() {
    const box = surface.getBoundingClientRect(), scale = devicePixelRatio || 1
    const shot = document.createElement('canvas')
    shot.width = Math.max(1, Math.round(box.width * scale))
    shot.height = Math.max(1, Math.round(box.height * scale))
    const ink = shot.getContext('2d', { willReadFrequently: true })
    let behind = 'rgb(255,255,255)'
    for (let el = surface; el; el = el.parentElement) {
      const c = getComputedStyle(el).backgroundColor
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) { behind = c; break }
    }
    ink.fillStyle = behind
    ink.fillRect(0, 0, shot.width, shot.height)
    for (const c of surface.querySelectorAll('canvas')) {
      const r = c.getBoundingClientRect()
      if (r.width && r.height) ink.drawImage(c, (r.left - box.left) * scale, (r.top - box.top) * scale, r.width * scale, r.height * scale)
    }
    return shot
  }

  // The tile under a finger: as far each way as its color goes, past the thin strokes of its letters.
  function tileAt(shot, x, y) {
    const scale = shot.width / surface.getBoundingClientRect().width
    const px = Math.round(x * scale), py = Math.round(y * scale), W = shot.width, H = shot.height
    const data = shot.getContext('2d').getImageData(0, 0, W, H).data
    const at = (i, j) => (j * W + i) * 4
    // The finger may be on a letter: the tile is the color most of the points around it are.
    const seen = new Map()
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const i = Math.min(W - 1, Math.max(0, px + a * 6 * scale)), j = Math.min(H - 1, Math.max(0, py + b * 6 * scale)), q = at(Math.round(i), Math.round(j))
      const key = `${data[q] >> 3},${data[q + 1] >> 3},${data[q + 2] >> 3}`
      seen.set(key, [(seen.get(key)?.[0] ?? 0) + 1, q])
    }
    const k = [...seen.values()].sort((a, b) => b[0] - a[0])[0][1], base = [data[k], data[k + 1], data[k + 2]]
    const same = (i, j) => { const q = at(i, j); return Math.abs(data[q] - base[0]) + Math.abs(data[q + 1] - base[1]) + Math.abs(data[q + 2] - base[2]) < 30 }
    const reach = (di, dj) => {
      let i = px, j = py, off = 0, last = 0
      for (let n = 1; ; n++) {
        i += di; j += dj
        if (i < 0 || j < 0 || i >= W || j >= H) break
        if (same(i, j)) { off = 0; last = n } else if (++off > 14 * scale) break
      }
      return last
    }
    const left = reach(-1, 0), right = reach(1, 0), up = reach(0, -1), down = reach(0, 1)
    // Too small to be a tile, or the whole page: a square around the finger instead.
    if (left + right < 40 * scale || up + down < 30 * scale || (left + right) > W * .96) {
      const s = Math.min(W, H) * .18
      return { x0: x - s / scale, y0: y - s / scale * .6, x1: x + s / scale, y1: y + s / scale * .6 }
    }
    return { x0: (px - left) / scale, y0: (py - up) / scale, x1: (px + right) / scale, y1: (py + down) / scale }
  }

  // Where the finger came down, and the page just before.
  function grab(e) {
    const box = surface.getBoundingClientRect()
    press = e && 'clientX' in e ? { x: e.clientX - box.left, y: e.clientY - box.top } : { x: box.width / 2, y: box.height / 2 }
    before = picture()
  }

  function setUp() {
    canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    Object.assign(canvas.style, { position: 'fixed', pointerEvents: 'none', zIndex: 50 })
    gl = canvas.getContext('webgl2', { alpha: false, antialias: true })
    if (!gl) return false
    const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s }
    program = gl.createProgram()
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    buffer = gl.createBuffer()
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (const [name, size, offset] of [['p', 3, 0], ['uv', 2, 3], ['extra', 3, 5]]) {
      const where = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(where)
      gl.vertexAttribPointer(where, size, gl.FLOAT, false, STRIDE * 4, offset * 4)
    }
    textures = [gl.createTexture(), gl.createTexture()]
    for (const t of textures) {
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    gl.useProgram(program)
    gl.uniform1i(gl.getUniformLocation(program, 'before'), 0)
    gl.uniform1i(gl.getUniformLocation(program, 'after'), 1)
    return true
  }

  function load(i, shot) {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, textures[i])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, shot)
  }

  async function play(move) {
    if (still() || !before) return
    if (!gl && !setUp()) return
    const turnNow = ++running
    const box = surface.getBoundingClientRect(), W = box.width, H = box.height, scale = devicePixelRatio || 1
    Object.assign(canvas.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${W}px`, height: `${H}px` })
    canvas.width = Math.round(W * scale)
    canvas.height = Math.round(H * scale)
    document.body.append(canvas)
    // Whatever happens, the page is never left covered.
    try { await run(move, turnNow, W, H) } finally { if (turnNow === running) canvas.remove() }
  }

  async function run(move, turnNow, W, H) {
    const from = before, spot = press ?? { x: W / 2, y: H / 2 }
    const tile = tileAt(from, spot.x, spot.y)
    before = null
    load(0, from)
    // Until the next screen is drawn, the one before stays.
    const scene = scenes[move.way] ?? scenes.Arrive
    const ink = rgb(move.ink), ctx = { W, H, tile, spot, ink, focal: H / 2 / Math.tan(Math.PI * 20 / 180) }
    draw(scene(0, ctx, false), ctx)
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    if (turnNow !== running) return
    load(1, picture())
    const started = performance.now(), length = move.seconds * 1000
    await new Promise((done, failed) => {
      const frame = () => {
        if (turnNow !== running) return done()
        const t = Math.min(1, (performance.now() - started) / length)
        ctx.now = (performance.now() - started) / 1000
        try { draw(scene(t, ctx, true), ctx) } catch (err) { return failed(err) }
        if (t < 1) requestAnimationFrame(frame); else done()
      }
      requestAnimationFrame(frame)
    })
  }

  function draw({ eye, quads, sky, ripple = [0, 0, 0] }, ctx) {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(sky[0], sky[1], sky[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(program)
    gl.uniform3f(gl.getUniformLocation(program, 'eye'), eye[0], eye[1], eye[2])
    gl.uniform1f(gl.getUniformLocation(program, 'focal'), 1 / Math.tan(Math.PI * 20 / 180))
    gl.uniform1f(gl.getUniformLocation(program, 'aspect'), ctx.W / ctx.H)
    gl.uniform3f(gl.getUniformLocation(program, 'ink'), ctx.ink[0], ctx.ink[1], ctx.ink[2])
    gl.uniform3f(gl.getUniformLocation(program, 'ripple'), ripple[0], ripple[1], ripple[2])
    gl.uniform1f(gl.getUniformLocation(program, 'now'), ctx.now ?? 0)
    const data = new Float32Array(quads.length * 6 * STRIDE)
    let n = 0
    for (const q of quads) for (const i of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z] = q.at[i], [u, v] = q.uv[i]
      data.set([x, y, z, u, v, q.layer, q.alpha, q.light ?? 1], n)
      n += STRIDE
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, quads.length * 6)
  }

  return { grab, play }
}

// A flat piece of a page, x0..x1 by y0..y1 of it, moved by `place`, which takes and gives a point.
function piece(W, H, x0, y0, x1, y1, layer, alpha, place = p => p, light = 1) {
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  return { at: corners.map(([x, y]) => place([x, y, 0])), uv: corners.map(([x, y]) => [x / W, y / H]), layer, alpha, light }
}
// A piece of the feeling's own color, its corners where they're given.
function wall(at, alpha, light, low = 0, high = 1) { return { at, uv: [[0, low], [1, low], [1, high], [0, high]], layer: 2, alpha, light } }
const page = (W, H, layer, alpha, place, light) => piece(W, H, 0, 0, W, H, layer, alpha, place, light)
const shift = (dx, dy, dz) => ([x, y, z]) => [x + dx, y + dy, z + dz]
const home = c => [c.W / 2, c.H / 2, c.focal]

// Small squares of light drifting past, `way` 1 for up the screen and -1 for down.
function motes(c, t, way, count, alpha) {
  const out = []
  const fract = v => v - Math.floor(v)
  for (let i = 0; i < count; i++) {
    const f = fract(Math.sin(i * 91.7) * 43758.5), g = fract(Math.sin(i * 12.9) * 9137.1)
    const x = f * c.W, z = -g * c.H * .8, s = 3 + f * 5, along = fract(t * (.6 + f) + g) * c.H * 1.4
    const y = way > 0 ? c.H * 1.2 - along : along - c.H * .2
    out.push(wall([[x, y, z], [x + s, y, z], [x + s, y + s, z], [x, y + s, z]], alpha * Math.sin(Math.PI * Math.min(1, t * 1.4)), 1.4, .9, 1))
  }
  return out
}

const scenes = {
  // The tile is pushed in, the page breaks from there, and you fall through to the next one, below.
  Through(t, c, moving) {
    const { W, H, tile } = c, D = H * 1.3, cx = (tile.x0 + tile.x1) / 2, cy = (tile.y0 + tile.y1) / 2
    const dent = out(span(t, 0, .14)), burst = span(t, .12, .7), fall = ease(span(t, .1, 1))
    const eye = [W / 2, H / 2, c.focal - D * fall]
    const quads = []
    if (moving) quads.push(page(W, H, 1, 1, shift(0, 0, -D)))
    // The shaft, in rings that get lighter toward the bottom.
    const RINGS = 10
    for (let k = RINGS - 1; k >= 0; k--) {
      const z0 = -D * k / RINGS, z1 = -D * (k + 1) / RINGS, light = .45 + .55 * (k + 1) / RINGS, a = moving ? 1 : 0
      quads.push(wall([[0, 0, z0], [W, 0, z0], [W, 0, z1], [0, 0, z1]], a, light * .9))
      quads.push(wall([[0, H, z0], [W, H, z0], [W, H, z1], [0, H, z1]], a, light * .8))
      quads.push(wall([[0, 0, z0], [0, H, z0], [0, H, z1], [0, 0, z1]], a, light * .85))
      quads.push(wall([[W, 0, z0], [W, H, z0], [W, H, z1], [W, 0, z1]], a, light * .85))
    }
    const COLS = 7, ROWS = Math.max(6, Math.round(7 * H / W)), shards = []
    const most = Math.hypot(W, H)
    for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) {
      const x0 = W * i / COLS, x1 = W * (i + 1) / COLS, y0 = H * j / ROWS, y1 = H * (j + 1) / ROWS
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = mx - cx, dy = my - cy, far = Math.hypot(dx, dy) / most
      const late = span(burst, far * .6, far * .6 + .4), go = inward(late)
      const r = Math.sin(i * 12.9 + j * 78.2) * 43758.5, wild = r - Math.floor(r)
      const sunk = -40 * dent * Math.exp(-far * 6)
      const place = p => {
        let q = turn(p, 'x', go * (wild - .5) * 4, [mx, my, 0])
        q = turn(q, 'y', go * (wild - .3) * 3, [mx, my, 0])
        return [q[0] + dx * go * 1.4, q[1] + dy * go * 1.4, q[2] + sunk + go * c.focal * (.3 + .35 * wild)]
      }
      shards.push({ q: piece(W, H, x0, y0, x1, y1, 0, 1 - span(late, .7, 1), place, 1 - .25 * go), z: go })
    }
    shards.sort((a, b) => a.z - b.z)
    for (const s of shards) quads.push(s.q)
    return { eye, quads, sky: deep(c.ink, .35) }
  },

  // The tile lifts off and carries you up, the page falling away below, and opens into the next one.
  Rise(t, c, moving) {
    const { W, H, tile } = c
    const lift = out(span(t, 0, .45)), drop = inward(span(t, .15, .75)), open = ease(span(t, .45, 1))
    const quads = []
    quads.push(...motes(c, t, -1, moving ? 26 : 0, .5))
    quads.push(page(W, H, 0, 1 - span(t, .2, .55), p => turn(shift(0, H * .5 * drop, -H * drop)(p), 'x', -.5 * drop, [W / 2, H, 0]), 1 - .3 * drop))
    // Where the tile was, a shadow.
    const shadow = .35 * lift * (1 - drop)
    quads.push(wall([[tile.x0, tile.y0, 1], [tile.x1, tile.y0, 1], [tile.x1, tile.y1, 1], [tile.x0, tile.y1, 1]], shadow, .2))
    // The tile, up toward you, growing into the next page.
    const hz = c.focal * .3 * lift * (1 - open)
    const wob = Math.sin(t * 9) * .05 * (1 - open)
    const rect = [mix(tile.x0, 0, open), mix(tile.y0, 0, open), mix(tile.x1, W, open), mix(tile.y1, H, open)]
    const place = uvRect => p => {
      // From the piece's own place to where the tile is now.
      const kx = (p[0] - uvRect[0]) / (uvRect[2] - uvRect[0]), ky = (p[1] - uvRect[1]) / (uvRect[3] - uvRect[1])
      const q = [mix(rect[0], rect[2], kx), mix(rect[1], rect[3], ky), hz]
      return turn(q, 'x', wob, [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2, hz])
    }
    if (moving) quads.push(page(W, H, 1, Math.min(1, open * 1.6), place([0, 0, W, H])))
    quads.push(piece(W, H, tile.x0, tile.y0, tile.x1, tile.y1, 0, 1 - span(open, .2, .7), place([tile.x0, tile.y0, tile.x1, tile.y1]), 1 + .15 * lift))
    return { eye: home(c), quads, sky: c.ink.map(v => mix(v, 1, .35)) }
  },

  // The page is water: it ripples where it was touched, and you go down through it, slowly, to the next one.
  Sink(t, c, moving) {
    const { W, H, spot } = c
    const under = ease(span(t, .15, .8)), rise = out(span(t, .35, 1))
    const quads = []
    quads.push(...motes(c, t, 1, moving ? 30 : 0, .35))
    if (moving) quads.push(page(W, H, 1, rise, shift(0, H * .08 * (1 - rise), -H * .9 * (1 - rise)), .75 + .25 * rise))
    quads.push(page(W, H, 0, 1 - under, shift(0, -H * .15 * under, c.focal * .75 * under), 1 + .1 * under))
    const ripple = [spot.x / W, spot.y / H, Math.sin(Math.PI * span(t, 0, .7)) * 1.2]
    return { eye: home(c), quads, sky: deep(c.ink, .6), ripple }
  },

  // A breath, and the page opens in two like doors, on the next one, waiting steady behind.
  Doors(t, c, moving) {
    const { W, H } = c
    const breath = Math.sin(Math.PI * span(t, 0, .35)), swing = ease(span(t, .28, .95)), come = out(span(t, .4, 1))
    const quads = []
    if (moving) quads.push(page(W, H, 1, mix(.35, 1, come), shift(0, 0, -H * .35 * (1 - come)), mix(1.15, 1, come)))
    const lean = p => turn(p, 'x', breath * .045, [W / 2, H / 2, 0])
    const angle = swing * Math.PI * .58
    quads.push(piece(W, H, 0, 0, W / 2, H, 0, 1, p => lean(turn(p, 'y', angle, [0, 0, 0])), 1 - .5 * Math.sin(angle)))
    quads.push(piece(W, H, W / 2, 0, W, H, 0, 1, p => lean(turn(p, 'y', -angle, [W, 0, 0])), 1 - .5 * Math.sin(angle)))
    return { eye: home(c), quads, sky: deep(c.ink, .8) }
  },

  // On to the word: toward the tile, and the next one comes up through it.
  Arrive(t, c, moving) {
    const { W, H, tile } = c, cx = (tile.x0 + tile.x1) / 2, cy = (tile.y0 + tile.y1) / 2
    const go = ease(t), quads = []
    if (moving) quads.push(page(W, H, 1, span(t, .2, .8), shift(0, 0, -120 * (1 - go))))
    quads.push(page(W, H, 0, 1 - span(t, .25, .75), shift((W / 2 - cx) * go * .4, (H / 2 - cy) * go * .4, c.focal * .3 * go)))
    return { eye: home(c), quads, sky: c.ink.map(v => mix(v, 1, .5)) }
  },

  // Back up to the first question: this one falls away, and that one comes down into place.
  Return(t, c, moving) {
    const { W, H } = c, go = ease(t), quads = []
    quads.push(page(W, H, 0, 1 - span(t, 0, .6), shift(0, 0, -H * .7 * go), 1 - .3 * go))
    if (moving) quads.push(page(W, H, 1, span(t, .15, .7), shift(0, 0, c.focal * .35 * (1 - go))))
    return { eye: home(c), quads, sky: c.ink.map(v => mix(v, 1, .4)) }
  },
}
