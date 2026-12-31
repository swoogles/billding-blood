// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Bus). Remove each part when it does.
import { start, props, reply } from './start.js'
import { kept } from './outbox.js'

const island = document.getElementById('bus'), saved = kept('bus')

// 1. Trips stay on this device, under the canvas page's own keys (bus.kept.*), so a person's trips are the same on both pages.
//    What's kept opens the island (bus.client.Kept); then the island puts what to keep on #kept as data-<key>, and it's written
//    back. With it, what the Scala CB Buses left, gathered as web/apps/bus/app.js does. Remove when blood-web can keep things.
function scala() {
  try {
    if (saved.get('scala-done')) return ''
    if (saved.get('scala')) return saved.get('scala')
    const index = JSON.parse(localStorage.getItem('savedplans:index') ?? '[]')
    const plans = (Array.isArray(index) ? index : []).filter(id => typeof id === 'string').map(id => ({ id, raw: localStorage.getItem('savedplan:' + id) ?? '' }))
    const draft = localStorage.getItem('draft:v1') ?? '', current = localStorage.getItem('current:savedplanid') ?? ''
    if (!plans.length && !draft && !current) return ''
    return JSON.stringify({ plans, draft, current: current ? localStorage.getItem('savedplan:' + current) ?? '' : '' })
  } catch { return '' }
}
const now = new Date().toISOString()
island.dataset.bwProps = props(1, JSON.stringify({ now, scala: scala(), ...Object.fromEntries(['trip', 'saved', 'starred', 'recent'].map(k => [k, saved.get(k) ?? ''])) }))
new MutationObserver(() => {
  for (const { name, value } of document.getElementById('kept')?.attributes ?? []) {
    if (name.startsWith('data-') && saved.get(name.slice(5)) !== value) saved.set(name.slice(5), value)
  }
  wheel()
}).observe(island, { subtree: true, childList: true, attributes: true })

// 2. What the island hears through its one hidden field (bus.client.State.heard): the time, as the minute turns and just before
//    each press (blood-web leaves Env.now_ms unfilled); where the device is; and what sharing did.
const tell = text => reply(island, '#kept input', text)
let minute = now.slice(0, 16)
const tick = () => {
  const at = new Date().toISOString()
  if (at.slice(0, 16) !== minute) { minute = at.slice(0, 16); tell(`now ${at}`) }
}
setInterval(tick, 5000)
for (const e of ['pointerdown', 'keydown', 'visibilitychange']) document.addEventListener(e, tick, true)
document.addEventListener('visibilitychange', () => { if (!document.hidden) tell('back') })

// A press belongs to the ride's destination. Measure there before paint, leaving the springs running.
// Send the down there for a swipe, and remember the control for a tap (the cards may move again by then). The swipe shown
// (`peek`) goes nowhere, so a press then stays where it is.
let landing
document.addEventListener('pointerdown', e => {
  if (!e.isTrusted || !e.isPrimary || e.button !== 0) return
  landing = null
  const rides = e.target.closest('.trip')?.querySelector('.rides')
  if (!rides || ![...rides.children].some(row => row.style.height || Number(row.querySelector('article').style.getPropertyValue('--shift')))) return
  rides.classList.add('landed')
  const to = document.elementFromPoint(e.clientX, e.clientY)
  rides.classList.remove('landed')
  if (!to || to === e.target || !(rides.contains(to) || rides.contains(e.target))) return
  landing = { button: to.closest('button, [role=option]'), x: e.clientX, y: e.clientY }
  e.stopImmediatePropagation()
  e.preventDefault()
  to.dispatchEvent(new PointerEvent('pointerdown', e))
}, true)
document.addEventListener('pointercancel', () => { landing = null }, true)
document.addEventListener('click', e => {
  if (!landing || !e.detail) return
  const { button, x, y } = landing
  landing = null
  e.stopImmediatePropagation()
  e.preventDefault()
  if (button?.isConnected && Math.hypot(e.clientX - x, e.clientY - y) < 10) button.click()
}, true)

// 4. The time wheel (bus.client's wheel), as blood-web can't scroll an element or say where it stopped: the time taken goes to the
//    middle as the wheel opens (which takes the focus) and when it changes; when scrolling stops, the time in the middle is told
//    as "wheel <minute>". Closed, the focus goes back to the time pair. A finger still down isn't stopped yet.
let list, chosen, ride, settle, held = false
const ROW = 44, place = smooth => {
  const at = [...list.children].indexOf(chosen)
  if (at >= 0) list.scrollTo({ top: at * ROW, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' })
}
// The wheel clips its contents. Carry the two labels over its edge in a temporary, non-interactive layer.
let before
for (const event of ['pointerdown', 'keydown', 'click']) document.addEventListener(event, e => {
  const from = list?.querySelector('[aria-selected=true]') ?? e.target.closest?.('.times')
  before = from && !matchMedia('(prefers-reduced-motion: reduce)').matches
    ? { article: from.closest('article'), boxes: [...from.querySelectorAll('span')].map(s => s.getBoundingClientRect()) }
    : null
}, true)
function travel(to) {
  const was = before
  before = null
  if (!to || was?.article !== to.closest('article')) return
  to.querySelectorAll('span').forEach((span, i) => {
    const a = was.boxes[i], b = span.getBoundingClientRect()
    if (!a || !b.width || !a.width) return
    const label = span.cloneNode(true), style = getComputedStyle(span)
    label.className = 'travelling-time'
    label.setAttribute('aria-hidden', 'true')
    Object.assign(label.style, { font: style.font, color: style.color, top: `${b.top}px`, left: `${b.left}px`, width: `${b.width}px` })
    document.body.append(label)
    const dx = a.left - b.left + (a.width - b.width) / 2, dy = a.top - b.top + (a.height - b.height) / 2
    const options = { duration: 300, easing: 'ease-out' }
    span.animate([{ opacity: 0 }, { opacity: 0 }], options)
    label.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], options).finished.finally(() => label.remove())
  })
}
function wheel() {
  const now = island.querySelector('.wheel [role=listbox]'), pick = now?.querySelector('[aria-selected=true]')
  if (now !== list) {
    const pair = ride?.querySelector('.times')
    if (!now && ride?.isConnected && (!document.activeElement || document.activeElement === document.body)) ride.querySelector('.times')?.focus({ preventScroll: true })
    ;[list, chosen, ride] = [now, pick, now?.closest('article')]
    if (now) { place(false); now.focus({ preventScroll: true }) }
    travel(now ? pick : pair)
  } else if (now && pick !== chosen) { chosen = pick; place(true) }
}
const stopped = () => {
  clearTimeout(settle)
  settle = setTimeout(() => {
    const middle = list?.children[Math.round(list.scrollTop / ROW)]
    if (!held && middle && middle !== chosen) tell(`wheel ${middle.dataset.leaves}`)
  }, 130)
}
document.addEventListener('scroll', e => { if (e.target === list) stopped() }, true)
document.addEventListener('touchstart', e => { held = !!list?.contains(e.target) }, { capture: true, passive: true })
for (const e of ['touchend', 'touchcancel']) document.addEventListener(e, () => { if (held) { held = false; stopped() } }, true)

// 3. Nearest to me (data-locate), and sharing a trip (data-share, data-share-text) as web/page.js does: the share sheet, or else copied.
document.addEventListener('click', async e => {
  if (e.target.closest?.('[data-locate]')) {
    if (!navigator.geolocation) return tell('here 0')
    navigator.geolocation.getCurrentPosition(({ coords: { latitude, longitude, accuracy } }) => tell(`here ${JSON.stringify({ latitude, longitude, accuracy })}`),
      err => tell(`here ${err.code === err.PERMISSION_DENIED ? 403 : 0}`), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 })
  }
  const button = e.target.closest?.('[data-share], [data-share-text]')
  if (!button) return
  const url = button.dataset.share && new URL(button.dataset.share, location.href).href, text = button.dataset.shareText
  try {
    if (navigator.share) return await navigator.share(url ? { title: document.title, text, url } : { text })
  } catch (err) {
    if (err.name === 'AbortError') return
  }
  try {
    await navigator.clipboard.writeText(url || text)
    tell(url ? 'said Link copied' : 'said Copied')
  } catch {
    prompt(url ? 'Copy this link' : 'Copy this', url || text)
  }
})

start({ app: 'bus', name: 'CB Buses', worker: '/next/sw.js', cache: 'bus-next' })
