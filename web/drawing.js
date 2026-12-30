// A drawing with things moving over it, and dials to turn, both on top of the surface. Blood says what
// they are (kit/drawing.blood lists it); this only draws them and says when a frame or a turn comes.
export function drawing(layer, frame) {
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d')
  canvas.className = 'drawing'
  canvas.setAttribute('role', 'img')
  const still = document.createElement('canvas'), stillInk = still.getContext('2d')
  const whole = document.createElement('button')
  whole.className = 'whole'
  whole.textContent = 'Show all'
  // How many times as big as fits it's shown, and how far its middle is moved, in points on the screen.
  let zoom = 1, across = 0, down = 0
  let what = null, wide = 0, high = 0, ratio = 1, boxes = [], request = 0, last = 0

  // The drawing's own units to dots on the screen: all of its frame, as big as fits, in the middle, unless someone's looking closer.
  function aim(c) {
    const f = what.frame, scale = Math.min(wide / f.wide, high / f.high) * zoom * ratio
    c.setTransform(scale, 0, 0, scale, (wide / 2 + across) * ratio - (f.x + f.wide / 2) * scale, (high / 2 + down) * ratio - (f.y + f.high / 2) * scale)
  }
  // Grows what's shown about a point, and moves it, but never past its own edges.
  function look(times, x, y, right = 0, lower = 0) {
    const to = Math.min(8, Math.max(1, zoom * times)), by = to / zoom, f = what.frame, fit = Math.min(wide / f.wide, high / f.high) * to
    const most = [Math.max(0, f.wide * fit - wide) / 2, Math.max(0, f.high * fit - high) / 2]
    const [cx, cy] = [x - wide / 2, y - high / 2]
    across = Math.min(most[0], Math.max(-most[0], cx - (cx - across) * by + right))
    down = Math.min(most[1], Math.max(-most[1], cy - (cy - down) * by + lower))
    zoom = to
    whole.hidden = zoom === 1
    // One finger scrolls the page until there's something to move here.
    canvas.style.touchAction = zoom === 1 ? 'pan-y' : 'none'
    drawStill()
    draw()
  }
  const all = () => look(0, 0, 0)
  whole.onclick = all
  // Two fingers grow and move it; one moves it. A finger's own spot stays under it.
  const fingers = new Map()
  const spot = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const middle = () => {
    const all = [...fingers.values()], x = all.reduce((n, f) => n + f[0], 0) / all.length, y = all.reduce((n, f) => n + f[1], 0) / all.length
    return { x, y, apart: all.length > 1 ? Math.max(20, Math.hypot(all[0][0] - all[1][0], all[0][1] - all[1][1])) : 0 }
  }
  canvas.onpointerdown = e => { if (fingers.size < 2) { fingers.set(e.pointerId, spot(e)); canvas.setPointerCapture(e.pointerId) } }
  canvas.onpointermove = e => {
    if (!fingers.has(e.pointerId)) return
    const before = middle()
    fingers.set(e.pointerId, spot(e))
    const now = middle()
    if (fingers.size > 1 || zoom > 1) look(before.apart ? now.apart / before.apart : 1, before.x, before.y, now.x - before.x, now.y - before.y)
  }
  canvas.onpointerup = canvas.onpointercancel = e => fingers.delete(e.pointerId)
  canvas.ondblclick = e => { const [x, y] = spot(e); zoom > 1 ? all() : look(3, x, y) }
  // A trackpad's pinch comes as a wheel with Ctrl held.
  canvas.addEventListener('wheel', e => {
    if (!e.ctrlKey && zoom === 1) return
    e.preventDefault()
    const [x, y] = spot(e)
    e.ctrlKey ? look(Math.exp(-e.deltaY / 100), x, y) : look(1, x, y, -e.deltaX, -e.deltaY)
  }, { passive: false })
  function drawStill() {
    ratio = Math.min(devicePixelRatio || 1, 3)
    for (const c of [canvas, still]) { c.width = Math.round(wide * ratio); c.height = Math.round(high * ratio) }
    aim(stillInk)
    for (const l of what.lines) {
      const path = new Path2D(l.path)
      stillInk.setLineDash(l.dash)
      stillInk.lineWidth = l.width
      stillInk.strokeStyle = stillInk.fillStyle = l.ink
      if (l.width) stillInk.stroke(path); else stillInk.fill(path)
    }
    const family = getComputedStyle(document.body).fontFamily
    for (const w of what.labels ?? []) {
      stillInk.font = `${w.bold ? 600 : 400} ${w.size}px ${family}`
      stillInk.textAlign = w.align
      stillInk.fillStyle = w.ink
      stillInk.fillText(w.text, w.x, w.y)
    }
  }
  function draw() {
    ink.setTransform(1, 0, 0, 1, 0, 0)
    ink.clearRect(0, 0, canvas.width, canvas.height)
    ink.drawImage(still, 0, 0)
    aim(ink)
    const at = ink.getTransform()
    for (let i = 0; i + 5 < boxes.length; i += 6) {
      const [x, y, turn, long, broad, tone] = boxes.slice(i, i + 6)
      ink.setTransform(at)
      ink.translate(x, y)
      ink.rotate(turn)
      ink.fillStyle = what.inks[tone]
      ink.beginPath()
      ink.roundRect(-long / 2, -broad / 2, long, broad, Math.min(long, broad) / 4)
      ink.fill()
    }
  }
  function next(now) {
    request = requestAnimationFrame(next)
    const seconds = Math.max(0, now - last) / 1000
    last = now
    frame(seconds)
  }
  function fit() {
    if (!what || !canvas.isConnected || layer.clientWidth === wide) return
    wide = layer.clientWidth
    look(1, 0, 0)
  }
  addEventListener('resize', fit)
  return {
    show({ top, high: tall, drawing }) {
      if (!canvas.isConnected) layer.append(canvas, whole)
      what = drawing
      wide = layer.clientWidth
      high = tall
      canvas.style.top = `${top}px`
      canvas.style.height = `${tall}px`
      whole.style.top = `${top + 8}px`
      canvas.setAttribute('aria-label', drawing.about)
      all()
    },
    boxes(numbers) { boxes = numbers; if (what) draw() },
    run(on) {
      cancelAnimationFrame(request)
      if (!on) return
      last = performance.now()
      request = requestAnimationFrame(next)
    },
  }
}

export function dials(layer, turned) {
  const box = document.createElement('div')
  box.className = 'dials'
  function dial(d) {
    const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), value = document.createElement('output')
    input.type = 'range'
    name.textContent = d.label
    input.oninput = () => turned(d.key, Number(input.value))
    row.append(name, input, value)
    row.key = d.key
    row.sync = d => {
      Object.assign(input, { min: d.least, max: d.most, step: d.step })
      if (Number(input.value) !== d.at) input.value = d.at
      input.setAttribute('aria-valuetext', d.value)
      if (value.textContent !== d.value) value.textContent = d.value
    }
    return row
  }
  return ({ top, wide, dials }) => {
    if (!box.isConnected) layer.append(box)
    box.style.top = `${top}px`
    box.style.width = `${wide}px`
    const rows = [...box.children]
    // Those still there are kept, so a finger on one doesn't lose it.
    if (dials.map(d => d.key).join() !== rows.map(r => r.key).join()) box.replaceChildren(...dials.map(d => rows.find(r => r.key === d.key) ?? dial(d)))
    dials.forEach((d, i) => box.children[i].sync(d))
  }
}
