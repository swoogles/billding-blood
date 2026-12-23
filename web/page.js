// What every app's page does for the Blood module: draws it, carries out what it asks (network,
// address bar), and tells it what happened.
import { start, fail } from './host.js'
import { EV } from './abi.js'

const EVENT = { widths: 1, place: 2, answer: 3, key: 4, scroll: 7 }

let app, send, carryOut, placeKeys

export function tell(kind, text) {
  if (!app.event(kind, text)) console.error(JSON.stringify({ stage: 'app-event', kind, detail: text.slice(0, 200) }))
  send()
}

// Character widths at 16 px, in 1/64 px, in the order client/page.blood reads them.
function widths() {
  const ink = document.createElement('canvas').getContext('2d')
  const codes = [...Array(0x250).keys(), ...Array.from({ length: 0x40 }, (_, i) => 0x2000 + i)]
  const measure = weight => {
    ink.font = `${weight} 16px system-ui,sans-serif`
    return codes.map(c => c < 32 ? 0 : Math.ceil(ink.measureText(String.fromCodePoint(c)).width * 64))
  }
  return JSON.stringify({ regular: measure(400), bold: measure(600) })
}

function placeInAddress() {
  const query = new URLSearchParams(location.search)
  return JSON.stringify(Object.fromEntries(Object.entries(placeKeys).map(([k, q]) => [k, query.get(q) ?? ''])))
}

function setAddress(method, body) {
  const place = JSON.parse(body), query = new URLSearchParams()
  for (const [k, q] of Object.entries(placeKeys)) if (place[k]) query.set(q, place[k])
  const url = query.size ? `?${query}` : location.pathname
  if (method === 'push') history.pushState(null, '', url)
  else history.replaceState(null, '', url)
}

async function answerTo({ key, method, path, body, tries }) {
  for (let turn = 1; ; turn++) {
    try {
      const r = await fetch(path, { method, signal: AbortSignal.timeout(15000), ...(body && { body, headers: { 'content-type': 'application/json' } }) })
      return { key, status: r.status, body: await r.text() }
    } catch (err) {
      console.error(JSON.stringify({ stage: `fetch-${key}`, path, turn, detail: String(err) }))
      if (turn >= tries) return { key, status: 0, body: '' }
      await new Promise(go => setTimeout(go, turn * 1000))
    }
  }
}

// One at a time, in the order asked, so a later change never overtakes an earlier one.
let last = Promise.resolve(), fetching = 0
export const isFetching = () => fetching > 0
function fetchFor(r) {
  fetching++
  last = last.then(async () => {
    const answer = await answerTo(r)
    fetching--
    carryOut.answered?.(r, answer)
    tell(EVENT.answer, JSON.stringify(answer))
  }).catch(err => console.error(JSON.stringify({ stage: `answer-${r.key}`, detail: String(err) })))
}

function carry(r) {
  if (r.op === 'fetch') fetchFor(r)
  else if (r.op === 'url') setAddress(r.method, r.body)
  else if (r.op === 'leave') { if (carryOut.leaving?.(r.path) !== false) location.assign(r.path) }
  else if (carryOut[r.op]) carryOut[r.op](r)
  else console.error(JSON.stringify({ stage: 'request', detail: `unknown op ${r.op}` }))
}

addEventListener('popstate', () => tell(EVENT.place, placeInAddress()))
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.target.matches?.('#add input') || e.metaKey || e.ctrlKey || e.altKey) return
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Escape'].includes(e.key)) {
    if (e.key !== 'Escape') { e.preventDefault(); e.stopPropagation() }
    tell(EVENT.key, e.key)
  }
}, true)

// Scrolling goes straight to the list, whole points at a time.
const surface = document.getElementById('surface')
let owed = 0
function scroll(down) {
  owed += down
  const whole = Math.trunc(owed)
  if (whole) { owed -= whole; tell(EVENT.scroll, String(whole)) }
}
surface.addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey) return
  e.preventDefault()
  e.stopPropagation()
  scroll(e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? innerHeight : 1))
}, { capture: true, passive: false })

// Blood's page host has no touch scrolling. Once a finger moves, cancel the press it began and
// scroll instead, carrying on a little after it lifts.
let finger = null, glide = 0
surface.addEventListener('pointerdown', e => {
  cancelAnimationFrame(glide)
  finger = e.pointerType === 'touch' && e.isPrimary ? { y: e.clientY, at: e.timeStamp, speed: 0, moving: false } : null
}, true)
surface.addEventListener('pointermove', e => {
  if (!finger || !e.isPrimary) return
  const dy = e.clientY - finger.y
  if (!finger.moving && Math.abs(dy) < 8) return
  e.stopPropagation()
  if (!finger.moving) { finger.moving = true; send(EV.blur) }
  finger.speed = dy / Math.max(1, e.timeStamp - finger.at)
  finger.y = e.clientY
  finger.at = e.timeStamp
  scroll(-dy)
}, true)
surface.addEventListener('pointerup', e => {
  if (!finger?.moving) { finger = null; return }
  let speed = e.timeStamp - finger.at < 60 ? finger.speed : 0, last = performance.now()
  finger = null
  const step = now => {
    const dt = Math.min(now - last, 40)
    last = now
    speed *= Math.exp(-dt / 325)
    if (Math.abs(speed) < 0.03) return
    scroll(-speed * dt)
    glide = requestAnimationFrame(step)
  }
  glide = requestAnimationFrame(step)
}, true)

// Starts an app. `keys` are what its address holds, `ops` does what only this app asks for, and
// `first` runs before it's told where it is.
export function begin({ keys, ops, first }) {
  placeKeys = keys
  carryOut = ops
  start({
    captureScroll: true,
    onOpen(surface) {
      ({ app, send } = surface)
      app.event(EVENT.widths, widths())
      first?.(app)
      app.event(EVENT.place, placeInAddress())
    },
    onFrame() { app?.requests().forEach(r => queueMicrotask(() => carry(r))) },
  }).catch(fail)
}
