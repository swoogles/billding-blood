// Pictures of the page, for depths.js (web/apps/help/depths.js, unchanged), which moves between pictures of the canvases in what it's
// given. The canvas page is drawn on canvases; this one is HTML, so `standIn` is a hidden layer over the window with one canvas, and
// `paint` puts a picture of the page in it: a copy of what's on screen, each element with the styles it has now, drawn as an SVG.
const XHTML = 'http://www.w3.org/1999/xhtml', SKIP = new Set(['SCRIPT', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'STYLE', 'META', 'TITLE'])

// The hidden layer, and its canvas. Leave it, and any [data-unpictured], out of pictures.
export function standIn() {
  const layer = document.createElement('div'), canvas = document.createElement('canvas')
  layer.dataset.unpictured = ''
  layer.setAttribute('aria-hidden', 'true')
  Object.assign(layer.style, { position: 'fixed', inset: '0', visibility: 'hidden', pointerEvents: 'none' })
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' })
  layer.append(canvas)
  document.body.append(layer)
  return layer
}

// Draws a picture (from `picture`) on a canvas, the layer's or another.
export function paint(canvas, shot) {
  const scale = devicePixelRatio || 1
  canvas.width = Math.round(shot.width * scale)
  canvas.height = Math.round(shot.height * scale)
  canvas.getContext('2d').drawImage(shot, 0, 0, canvas.width, canvas.height)
}

// The page as it is now. The copy is made at once, so it's of this moment; the picture of it is ready when the promise is.
export function picture() {
  const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight
  const frame = document.createElementNS(XHTML, 'div')
  frame.setAttribute('style', `width:${W}px;height:${H}px;overflow:hidden;position:relative;background:${getComputedStyle(document.documentElement).backgroundColor}`)
  const body = copy(document.body, null, 'div')
  if (body) frame.append(body)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${new XMLSerializer().serializeToString(frame)}</foreignObject></svg>`
  // As data, not a blob: a picture from a blob of HTML is taken as another site's, and could no longer be read.
  const img = new Image(W, H)
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  return img.decode().then(() => img)
}

// What a property is when nothing sets it, from a page with no styles of its own.
let blank = null
const plain = new Map()
function defaults(el) {
  const key = `${el.namespaceURI} ${el.localName}`
  if (plain.has(key)) return plain.get(key)
  if (!blank) {
    blank = document.createElement('iframe')
    blank.dataset.unpictured = ''
    blank.setAttribute('aria-hidden', 'true')
    blank.tabIndex = -1
    Object.assign(blank.style, { position: 'fixed', width: '0', height: '0', border: '0', visibility: 'hidden' })
    document.body.append(blank)
  }
  const doc = blank.contentDocument, probe = doc.createElementNS(el.namespaceURI, el.localName)
  doc.body.append(probe)
  const seen = getComputedStyle(probe), out = {}
  for (const n of seen) out[n] = seen.getPropertyValue(n)
  probe.remove()
  plain.set(key, out)
  return out
}

// Every property that differs from both what it would be by itself and what it would take from its parent. A form control gets all of
// them: WebKit draws one as the system does unless its borders are all said, as the page's CSS says them.
const CONTROLS = new Set(['button', 'input', 'select', 'textarea'])
function styleOf(style, el, parent) {
  const base = defaults(el), parts = [], every = !parent || CONTROLS.has(el.localName)
  for (const n of style) {
    const v = style.getPropertyValue(n)
    if (!every && v === base[n] && v === parent.getPropertyValue(n)) continue
    parts.push(`${n}:${v}`)
  }
  return parts.join(';')
}

function copy(el, parentStyle, as) {
  if (el.nodeType === Node.TEXT_NODE) return document.createTextNode(el.data)
  if (el.nodeType !== Node.ELEMENT_NODE || SKIP.has(el.tagName) || el.dataset?.unpictured !== undefined) return null
  const style = getComputedStyle(el)
  if (style.display === 'none') return null
  const html = el.namespaceURI === XHTML, out = document.createElementNS(el.namespaceURI, as ?? el.localName)
  for (const a of el.attributes) if (a.name !== 'style' && a.name !== 'id' && !a.name.startsWith('on') && !(html && a.name === 'src')) out.setAttribute(a.name, a.value)
  const css = styleOf(style, el, parentStyle)
  if (el.localName === 'input') { if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) out.setAttribute('checked', '') } else out.setAttribute('value', el.value) }
  const kids = [pseudo(el, '::before')]
  if (el.localName === 'textarea') kids.push(document.createTextNode(el.value))
  else for (const c of el.childNodes) kids.push(copy(c, style))
  kids.push(pseudo(el, '::after'))
  // What's scrolled stays where it was: everything in it moves up and left by as much, without moving anything else.
  const up = el.scrollTop, left = el.scrollLeft
  for (const k of kids) {
    if (!k) continue
    if ((up || left) && k.nodeType === Node.ELEMENT_NODE && !/(^|;)position:(absolute|fixed|sticky)/.test(k.getAttribute('style'))) k.setAttribute('style', `${k.getAttribute('style') ?? ''};position:relative;top:${-up}px;left:${-left}px`)
    out.append(k)
  }
  out.setAttribute('style', css)
  return out
}

// A ::before or ::after, as a span of its own.
function pseudo(el, which) {
  const style = getComputedStyle(el, which), content = style.getPropertyValue('content')
  if (!content || content === 'none' || content === 'normal' || style.display === 'none') return null
  const out = document.createElementNS(XHTML, 'span'), parts = []
  for (const n of style) if (n !== 'content') parts.push(`${n}:${style.getPropertyValue(n)}`)
  out.setAttribute('style', parts.join(';'))
  const text = content.match(/^"(.*)"$/)
  if (text) out.textContent = text[1].replace(/\\(.)/g, '$1')
  return out
}
