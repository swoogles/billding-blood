// What the apps drawn in 3D share: a camera that circles what it looks at, the matrix the graphics chip draws with, where
// a point lands on the screen, and the few WebGL2 chores every scene has. x to the right, y forwards, z up.

// The camera looking `yaw` around and `pitch` down from its eye, as the way it faces, its right and its up.
export function aim(eye, yaw, pitch) {
  const c = Math.cos(pitch), s = Math.sin(pitch), a = [-Math.sin(yaw), Math.cos(yaw)]
  return { eye, ahead: [a[0] * c, a[1] * c, -s], side: [a[1], -a[0], 0], up: [a[0] * s, a[1] * s, c] }
}

// Circling a point `far` away: with no yaw it stands behind (less y) looking forwards, and pitch lifts it.
export function orbit({ x, y, z = 0, yaw, pitch, far }) {
  const c = Math.cos(pitch)
  return aim([x + Math.sin(yaw) * c * far, y - Math.cos(yaw) * c * far, z + Math.sin(pitch) * far], yaw, pitch)
}

// Brings `now` part of the way to `goal`, as much in `seconds` whatever the frame rate. `far` eases in proportion.
export function ease(now, goal, seconds, rate = 7) {
  const follow = 1 - Math.exp(-seconds * rate)
  for (const k of Object.keys(goal)) {
    if (now[k] === undefined) { now[k] = goal[k]; continue }
    if (k === 'far') now.far *= Math.exp(Math.log(goal.far / now.far) * follow)
    else if (k === 'yaw') now.yaw += Math.atan2(Math.sin(goal.yaw - now.yaw), Math.cos(goal.yaw - now.yaw)) * follow
    else now[k] += (goal[k] - now[k]) * follow
  }
  return now
}

// The matrix for points given from the eye (the point less `view.eye`), so far-off things keep their precision.
// `focal` is in the canvas's own pixels, and `lift` moves what's looked at up the screen.
export function seeing(view, width, height, near, end) {
  const { ahead, side, up, focal, lift = 0 } = view
  const a = 2 * focal / width, b = 2 * focal / height, c = (end + near) / (end - near), d = -2 * end * near / (end - near)
  return new Float32Array([0, 1, 2].flatMap(i => [side[i] * a, up[i] * b + ahead[i] * lift, ahead[i] * c, ahead[i]]).concat([0, 0, d, 0]))
}

// Where a point is on the canvas, in the page's own pixels, and how far in front; null if it's behind.
export function seen(view, p, canvas) {
  const d = p.map((v, i) => v - view.eye[i]), dot = q => d[0] * q[0] + d[1] * q[1] + d[2] * q[2], deep = dot(view.ahead)
  const k = view.focal / canvas.width * canvas.clientWidth / deep
  return deep > .05 ? { x: canvas.clientWidth / 2 + dot(view.side) * k, y: canvas.clientHeight / 2 * (1 - (view.lift ?? 0)) - dot(view.up) * k, deep } : null
}

// Compiles each of `shaders` ({ name: [vertex, fragment] }) with `common` in front, and finds their uniforms.
export function programs(gl, common, shaders) {
  const out = {}
  for (const [name, [vertex, fragment]] of Object.entries(shaders)) {
    const program = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, common + text)
      gl.compileShader(s)
      gl.attachShader(program, s)
      program[type] = s
    }
    gl.linkProgram(program)
    out[name] = { program, at: {} }
  }
  // Asked for only now, so the browser can work on all of them at once.
  for (const [name, { program, at }] of Object.entries(out)) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(`${name}: ${gl.getShaderInfoLog(program[gl.VERTEX_SHADER]) || gl.getShaderInfoLog(program[gl.FRAGMENT_SHADER]) || gl.getProgramInfoLog(program)}`)
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const { name: u } = gl.getActiveUniform(program, i); at[u] = gl.getUniformLocation(program, u) }
  }
  return out
}

export function buffer(gl, data) {
  const b = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, b)
  if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  return b
}

// `parts` are [place, buffer, numbers, bytes to the next, bytes in, one for each of these].
export function layout(gl, parts) {
  const v = gl.createVertexArray()
  gl.bindVertexArray(v)
  for (const [i, b, size, stride, from, every] of parts) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, from)
    gl.vertexAttribDivisor(i, every)
  }
  gl.bindVertexArray(null)
  return v
}

// A box whose top may be smaller than its bottom, as triangles of [x, y, z, look, normal x, y, z, kind].
export function box(out, kind, look, [x0, x1, y0, y1, z0], [X0, X1, Y0, Y1, z1]) {
  const a = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [X0, Y0, z1], [X1, Y0, z1], [X1, Y1, z1], [X0, Y1, z1]]
  for (const f of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) {
    const [p, q, , s] = f.map(i => a[i]), u = q.map((v, i) => v - p[i]), w = s.map((v, i) => v - p[i])
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1
    for (const i of [0, 1, 2, 0, 2, 3]) out.push(...a[f[i]], look, ...n.map(v => v / l), kind)
  }
}

// A shape turned on a lathe: `profile` is [radius, height] from the bottom up, in the same layout as a box.
export function lathe(out, kind, look, profile, around = 20) {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, z0] = profile[i], [r1, z1] = profile[i + 1], slope = Math.atan2(r0 - r1, z1 - z0)
    for (let j = 0; j < around; j++) {
      const t0 = 2 * Math.PI * j / around, t1 = 2 * Math.PI * (j + 1) / around
      const p = (r, z, t) => [r * Math.cos(t), r * Math.sin(t), z], n = t => [Math.cos(t) * Math.cos(slope), Math.sin(t) * Math.cos(slope), Math.sin(slope)]
      for (const [r, z, t] of [[r0, z0, t0], [r1, z1, t0], [r1, z1, t1], [r0, z0, t0], [r1, z1, t1], [r0, z0, t1]]) out.push(...p(r, z, t), look, ...n(t), kind)
    }
  }
}
