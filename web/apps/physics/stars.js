// Keep two completed physics snapshots on the GPU. Only a new snapshot needs
// a transfer; orbiting and interpolation change uniforms, never the simulation.
export function starField(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false })
  if (!gl) return null
  const program = gl.createProgram()
  function shader(type, source) {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(program, s)
    gl.deleteShader(s)
  }
  shader(gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec3 previous;
    layout(location=1) in vec3 current;
    layout(location=2) in vec2 body;
    uniform float unitMass;
    uniform vec4 rotation;
    uniform vec4 view;
    uniform vec2 timing;
    uniform vec3 focus;
    out vec3 color;
    void main() {
      vec3 p = mix(previous, current, timing.x) - focus;
      float v = dot(p.xy, rotation.yx);
      float depth = 4. - (v*rotation.w + p.z*rotation.z)*view.w;
      float k = 4. / max(.1, depth);
      vec2 xy = vec2(p.x*rotation.x - p.y*rotation.y, v*rotation.z - p.z*rotation.w);
      gl_Position = vec4(xy * view.z * k * 2. / view.xy + vec2(0.,.06), depth > .1 ? 0. : 2., 1.);
      gl_PointSize = timing.y * k * clamp(pow(body.x/unitMass, 0.333), 1., 5.);
      color = int(body.y) % 2 == 1 ? vec3(.41,.85,1.) : vec3(1.,.63,.38);
    }`)
  shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision mediump float;
    in vec3 color;
    out vec4 pixel;
    void main() {
      float r = length(gl_PointCoord - .5) * 2.;
      float alpha = .8 * (1. - smoothstep(.08,.29,r)) + .2 * (1. - smoothstep(.16,1.,r));
      pixel = vec4(mix(vec3(1.), color, smoothstep(0.,.15,r)), 1.) * alpha;
    }`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)
  const rotation = gl.getUniformLocation(program, 'rotation')
  const view = gl.getUniformLocation(program, 'view')
  const timing = gl.getUniformLocation(program, 'timing')
  const focus = gl.getUniformLocation(program, 'focus')
  const unit = gl.getUniformLocation(program, 'unitMass')
  const buffers = [gl.createBuffer(), gl.createBuffer()]
  let last
  return (snapshot, camera, scale, zoom, size, alpha, center, remapped) => {
    const { frame, count } = snapshot
    if (!count) { gl.clear(gl.COLOR_BUFFER_BIT); last = null; return }
    if (last !== snapshot) {
      buffers.reverse()
      if (remapped) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0])
        gl.bufferData(gl.ARRAY_BUFFER, remapped.subarray(0, count*8), gl.DYNAMIC_DRAW)
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1])
      gl.bufferData(gl.ARRAY_BUFFER, frame.subarray(0, count * 8), gl.DYNAMIC_DRAW)
      for (let i = 0; i < 2; i++) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[remapped || last?.count === count ? i : 1])
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 32, 0)
      }
      gl.enableVertexAttribArray(2)
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24)
      last = snapshot
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform4fv(rotation, camera)
    gl.uniform4f(view, canvas.clientWidth, canvas.clientHeight, scale, Math.min(1, zoom))
    gl.uniform2f(timing, alpha, size)
    gl.uniform3fv(focus, center)
    gl.uniform1f(unit, snapshot.unit)
    gl.drawArrays(gl.POINTS, 0, count)
  }
}
