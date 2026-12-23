import { filmstrip } from '/filmstrip.js'

// Blood supplies ordered formations, identities and group colors. SVG uses
// stage units directly: the origin is center, positive y toward the audience.
const css = document.createElement('link')
css.rel = 'stylesheet'
css.href = '/stage.css'
document.head.append(css)

function svg(parent, tag, attrs, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (text !== undefined) el.textContent = text
  parent.append(el)
  return el
}

export function floor(parent, { half_width: w, half_depth: d, wing }) {
  const width = 2 * (w + wing)
  const map = svg(parent, 'svg', { viewBox: `${-w-wing-.5} ${-d-.5} ${width+1} ${2*d+1.6}`, role: 'img' })
  svg(map, 'rect', { x: -w-wing, y: -d, width, height: 2*d, fill: 'var(--tint)' })
  svg(map, 'rect', { x: -w, y: -d, width: 2*w, height: 2*d, fill: 'var(--card)', stroke: 'var(--soft)', 'stroke-width': .05 })
  // Uploaded stage dimensions have no upper bound. Limit grid density.
  const step = Math.max(1, Math.ceil(Math.max(w, d) / 30))
  for (let i = -30; i <= 30; i++) {
    const n = i * step, line = { stroke: i ? 'var(--edge)' : 'var(--soft)', 'stroke-width': i ? .03 : .05 }
    if (Math.abs(n) < w) svg(map, 'line', { x1: n, x2: n, y1: -d, y2: d, ...line })
    if (Math.abs(n) < d) svg(map, 'line', { x1: -w, x2: w, y1: n, y2: n, ...line })
  }
  svg(map, 'text', { y: d+.78, 'font-size': .48, 'letter-spacing': .12, fill: 'var(--soft)' }, 'AUDIENCE')
  return map
}

export function closeStage() { document.querySelector('#formations')?.close() }

export function stage({ body }) {
  const model = JSON.parse(body)
  const { title, people, forms, chapters, times } = model
  let index = model.index
  const panel = document.createElement('dialog')
  panel.id = 'formations'
  panel.setAttribute('aria-labelledby', 'piece-name')
  panel.innerHTML = `
    <header><strong id="piece-name"></strong><button type="button">Close</button></header>
    <main></main>
    <aside>
      <div role="group" aria-label="Song sections"></div>
      <div role="group" aria-label="Section formations"></div>
    </aside>
    <nav aria-label="Formations">
      <button aria-label="Previous formation">‹</button>
      <div aria-live="polite"><strong></strong><small></small></div>
      <button aria-label="Next formation">›</button>
    </nav>
    <section><label><input type="checkbox"> Show names</label><ul></ul></section>`
  const find = s => panel.querySelector(s)
  find('header strong').textContent = title
  find('header button').onclick = () => panel.close()
  const [prev, next] = panel.querySelectorAll('nav button')
  const names = find('input')
  names.parentElement.lastChild.textContent = people.some(p => p.name) ? ' Show names' : ' Show group labels'
  const map = floor(find('main'), model.stage)
  const dots = people.map(p => {
    const dot = svg(map, 'g', { 'data-dancer': p.id })
    svg(dot, 'circle', { r: .43, fill: `var(--group${p.color})`, stroke: 'var(--ink)', 'stroke-width': .04 })
    svg(dot, 'text', { y: .15, 'font-weight': 700, 'font-size': .42 }, p.id)
    svg(dot, 'title', {}, `${p.name || p.label} · #${p.id}`)
    const entry = document.createElement('li')
    entry.style.borderColor = `var(--group${p.color})`
    entry.textContent = `${p.label} (#${p.id})${p.name ? ' · ' + p.name : ''}`
    find('ul').append(entry)
    return dot
  })
  const colors = getComputedStyle(document.documentElement)
  const palette = people.map(p => colors.getPropertyValue(`--group${p.color}`))
  function preview(i) {
    const canvas = document.createElement('canvas')
    canvas.width = 204
    canvas.height = 76
    const ctx = canvas.getContext('2d')
    const { half_width: w, half_depth: d, wing } = model.stage
    const scale = Math.min(98/(w+wing), 34/d)
    ctx.translate(102, 38)
    ctx.strokeStyle = colors.getPropertyValue('--soft')
    ctx.strokeRect(-w*scale, -d*scale, w*2*scale, d*2*scale)
    people.forEach((p, n) => {
      const [x, y] = forms[i].dancers[p.id]
      ctx.fillStyle = palette[n]
      ctx.beginPath()
      ctx.arc(x*scale, y*scale, 3.5, 0, 2*Math.PI)
      ctx.fill()
    })
    return canvas
  }
  let chapter = -1, part = 0
  const sections = filmstrip(find('aside div'), c => show(c, 0))
  const parts = filmstrip(find('aside div:last-child'), j => show(chapter, j))
  sections.set(chapters.map(({ name, first, starts }, c) => ({
    title: name, caption: `${times[c]} · ${starts.length || 'Empty'}`,
    preview: starts.length ? preview(first) : null
  })))
  function show(c, j) {
    const current = chapters[c]
    if (!current) return
    const { first, starts, name } = current
    if (chapter !== c) {
      parts.set(starts.map((at, k) => ({
        title: String.fromCharCode(65+k), caption: `Count ${at}`, preview: preview(first+k)
      })))
      sections.select(c)
    }
    chapter = c
    part = j
    parts.select(j)
    index = first + j
    prev.disabled = c === 0 && j === 0
    next.disabled = c === chapters.length-1 && j+1 >= starts.length
    find('nav strong').textContent = name
    find('nav small').textContent = starts.length ? `${index+1} of ${forms.length}` : 'No formation yet'
    for (const dot of dots) dot.style.display = starts.length ? '' : 'none'
    if (!starts.length) { map.setAttribute('aria-label', `${name}: empty stage`); return }
    const form = forms[index]
    map.setAttribute('aria-label', `${form.name}. Audience below. ` + people.map(p =>
      `${p.label} (#${p.id}) ${p.name}: ${form.dancers[p.id]?.join(', ')}`).join('; '))
    people.forEach((p, n) => {
      const [x, y] = form.dancers[p.id]
      dots[n].setAttribute('transform', `translate(${x} ${y})`)
    })
  }
  names.onchange = () => people.forEach((p, n) => {
    const text = dots[n].querySelector('text')
    const label = names.checked ? (p.name && p.name.length <= 4 ? p.name : p.label.length <= 4 ? p.label : p.id) : p.id
    text.textContent = label
    text.setAttribute('font-size', Math.min(.42, 1.4 / label.length))
  })
  prev.onclick = () => part ? show(chapter, part-1) : show(chapter-1, Math.max(0, (chapters[chapter-1]?.starts.length ?? 0)-1))
  next.onclick = () => part+1 < chapters[chapter].starts.length ? show(chapter, part+1) : show(chapter+1, 0)
  panel.onkeydown = e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      if (e.key === 'ArrowLeft') prev.click()
      else next.click()
    }
  }
  panel.onclose = () => { sections.dispose(); parts.dispose(); panel.remove() }
  const start = chapters.findIndex(c => index >= c.first && index < c.first + c.starts.length)
  show(start, index - chapters[start].first)
  document.body.append(panel)
  panel.showModal()
}
