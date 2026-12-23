// A drawing with things moving over it, and dials to turn, both on top of the surface. Blood says what
// they are (kit/drawing.blood lists it); this only draws them and says when a frame or a turn comes.
export function drawing(layer, frame) {
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d')
  canvas.className = 'drawing'
  canvas.setAttribute('role', 'img')
  const still = document.createElement('canvas'), stillInk = still.getContext('2d')
  let what = null, wide = 0, high = 0, ratio = 1, boxes = [], request = 0, last = 0

  // The drawing's own units to dots on the screen: all of its frame, as big as fits, in the middle.
  function aim(c) {
    const f = what.frame, scale = Math.min(wide / f.wide, high / f.high) * ratio
    c.setTransform(scale, 0, 0, scale, (wide * ratio - f.wide * scale) / 2 - f.x * scale, (high * ratio - f.high * scale) / 2 - f.y * scale)
  }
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
    drawStill()
    draw()
  }
  addEventListener('resize', fit)
  return {
    show({ top, high: tall, drawing }) {
      if (!canvas.isConnected) layer.append(canvas)
      what = drawing
      wide = layer.clientWidth
      high = tall
      canvas.style.top = `${top}px`
      canvas.style.height = `${tall}px`
      canvas.setAttribute('aria-label', drawing.about)
      drawStill()
      draw()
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
