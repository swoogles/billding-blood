// What every app's page does for the Blood module: draws it, carries out what it asks (kit/page.blood
// lists the requests), and tells it what happened. An app adds only what no other app needs.
import { start, fail } from './host.js'
import { EV } from './abi.js'
import { forms } from './form.js'
import { installed } from './install.js'
import { listen } from './live.js'
import { kept, outbox } from './outbox.js'
import { scrolling } from './touch.js'

// Numbered as in kit/page.blood.
const EVENT = { widths: 1, place: 2, answer: 3, key: 4, scroll: 7, app: 8, typed: 9, add: 10, filled: 11, look: 12, changed: 13, newsOver: 14, kept: 15 }

let app, send, own, saved, changes

export function tell(kind, text) {
  if (!app) return
  if (!app.event(kind, text)) console.error(JSON.stringify({ stage: 'app-event', kind, detail: text.slice(0, 200) }))
  send()
}
const tellJson = (kind, value) => tell(kind, JSON.stringify(value))

// Character widths at 16 px, in 1/64 px, in the order kit/text.blood reads them.
function widths() {
  const ink = document.createElement('canvas').getContext('2d')
  const codes = [...Array(0x250).keys(), ...Array.from({ length: 0x40 }, (_, i) => 0x2000 + i)]
  const measure = weight => {
    ink.font = `${weight} 16px system-ui,sans-serif`
    return codes.map(c => c < 32 ? 0 : Math.ceil(ink.measureText(String.fromCodePoint(c)).width * 64))
  }
  return JSON.stringify({ regular: measure(400), bold: measure(600) })
}

// The address holds where someone is.
function placeInAddress() {
  const query = new URLSearchParams(location.search)
  return JSON.stringify(Object.fromEntries(Object.entries(own.keys).map(([k, q]) => [k, query.get(q) ?? ''])))
}
function setAddress(method, body) {
  const place = JSON.parse(body), query = new URLSearchParams()
  for (const [k, q] of Object.entries(own.keys)) if (place[k]) query.set(q, place[k])
  const url = query.size ? `?${query}` : location.pathname
  if (method === 'push') history.pushState(null, '', url)
  else history.replaceState(null, '', url)
}
addEventListener('popstate', () => tell(EVENT.place, placeInAddress()))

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
// Changes go one at a time, in the order asked, so a later one never overtakes an earlier one.
let last = Promise.resolve(), fetching = 0
function fetchFor(r) {
  fetching++
  const go = async () => {
    const answer = await answerTo(r)
    fetching--
    tellJson(EVENT.answer, answer)
  }
  const done = r.method === 'GET' ? go() : last = last.then(go)
  done.catch(err => console.error(JSON.stringify({ stage: `answer-${r.key}`, detail: String(err) })))
}

// The box for adding things.
const bar = document.getElementById('add'), box = bar.querySelector('input')
box.addEventListener('input', () => tell(EVENT.typed, box.value))
// Pasted lines are separate things; a one-line box would run them together.
box.addEventListener('paste', e => {
  const text = e.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(text.trim())) return
  e.preventDefault()
  box.setRangeText(text.trim().replace(/\s*[\r\n]+\s*/g, ', '), box.selectionStart, box.selectionEnd, 'end')
  tell(EVENT.typed, box.value)
})
bar.addEventListener('submit', e => {
  e.preventDefault()
  const text = box.value
  if (!text.trim()) return
  box.value = ''
  tell(EVENT.add, text)
  box.focus()
})

const form = forms(answer => tellJson(EVENT.filled, answer))

// Other people's changes arrive as they happen.
let away = false
const live = listen({ changed: () => tell(EVENT.changed, ''), away: on => { away = on; showStatus() } })

const status = document.getElementById('away')
function showStatus() {
  const n = changes?.count() ?? 0
  const text = !navigator.onLine ? (n ? `Offline · ${n} waiting to save` : 'Offline')
    : n && changes.stuck() ? `${n} waiting to save`
    : away ? "Reconnecting · others' changes may be missing" : ''
  if (status.textContent !== text) status.textContent = text
  status.hidden = !text
}
addEventListener('offline', showStatus)
addEventListener('online', () => { showStatus(); tell(EVENT.look, 'back') })

// "Ana added eggs", with a pop, for a few seconds.
const news = document.getElementById('news')
let newsTimer = 0
function say(text) {
  news.textContent = text
  news.classList.remove('pop')
  void news.offsetWidth // so the animation runs again
  news.classList.add('pop', 'show')
  clearTimeout(newsTimer)
  newsTimer = setTimeout(() => { news.classList.remove('show'); tell(EVENT.newsOver, '') }, 8_000)
}

// Time to look at the server again: 'back' when the page is shown again, and 'again' every 15 seconds
// while it's being used and isn't told of changes.
let used = Date.now()
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { used = Date.now() }, true)
const look = why => { if (document.visibilityState === 'visible' && !fetching && !form.isOpen()) tell(EVENT.look, why) }
document.addEventListener('visibilitychange', () => { used = Date.now(); look('back') })
setInterval(() => { if (!live.connected() && Date.now() - used < 5 * 60_000) look('again') }, 15_000)

// Signing out leaves nothing on the device.
function leave(path) {
  if (path === '/auth/logout') {
    if (!navigator.onLine) { alert("You're offline. Connect to sign out."); return }
    const n = changes.count()
    if (n && !confirm(`${n} ${n === 1 ? "change hasn't" : "changes haven't"} been saved yet. Sign out and lose ${n === 1 ? 'it' : 'them'}?`)) return
    changes.clear()
    saved.clear()
  }
  // Signing in comes back to where they are now.
  location.assign(path === '/auth/signin' ? `${path}?return=${encodeURIComponent(location.pathname + location.search)}` : path)
}

const ops = {
  fetch: fetchFor,
  url: r => setAddress(r.method, r.body),
  leave: r => leave(r.path),
  bar(r) {
    bar.hidden = r.method === 'hide'
    if (bar.hidden) box.value = ''
    box.placeholder = r.body
    box.setAttribute('aria-label', r.key)
  },
  typed(r) { box.value = r.body; tell(EVENT.typed, box.value) },
  form: r => form.ask(JSON.parse(r.body)),
  listen: r => live.to(r.path),
  news: r => say(r.body),
  // With no signal, `online` does it.
  soon: () => setTimeout(() => { if (navigator.onLine) tell(EVENT.look, 'back') }, 5_000),
  write: r => changes.add(r),
  keep: r => saved.set(r.key, r.body),
  recall(r) {
    const body = saved.get(r.key)
    tellJson(EVENT.kept, { key: r.key, status: body === null ? 404 : 200, body: body ?? '' })
  },
}
function carry(r) {
  const op = ops[r.op] ?? own.ops?.[r.op]
  if (op) op(r)
  else console.error(JSON.stringify({ stage: 'request', detail: `unknown op ${r.op}` }))
}

addEventListener('keydown', e => {
  if (form.isOpen() || e.target === box || e.metaKey || e.ctrlKey || e.altKey) return
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Escape'].includes(e.key)) {
    if (e.key !== 'Escape') { e.preventDefault(); e.stopPropagation() }
    tell(EVENT.key, e.key)
  }
}, true)

scrolling(document.getElementById('surface'), { scrolled: down => tell(EVENT.scroll, String(down)), cancel: () => send(EV.blur) })

// Keeps the box above a phone's keyboard.
visualViewport?.addEventListener('resize', () => { document.body.style.height = `${visualViewport.height}px`; scrollTo(0, 0) })

const id = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`

// Starts an app. `keys` are what its address holds, `ops` does what only this app asks for, and
// `busy` says when a reload would lose something.
export function begin(settings) {
  own = settings
  saved = kept(own.app)
  // Changes wait on the device until the server has them.
  changes = outbox(own.app, {
    settled(write, answer) {
      // What couldn't be added goes back in the box to try again.
      if (write.again && answer.status >= 300) box.value = [write.again, box.value.trim()].filter(Boolean).join(', ')
      tellJson(EVENT.answer, { key: write.key, ...answer })
    },
    signedOut: () => tellJson(EVENT.answer, { key: 'signed out', status: 401, body: '' }),
    changed: showStatus,
  })
  installed(() => form.isOpen() || !!box.value || changes.count() > 0 || !!own.busy?.())
  start({
    captureScroll: true,
    onOpen(surface) {
      ({ app, send } = surface)
      // A start for ids made on this page, that no other page has.
      app.event(EVENT.app, JSON.stringify({ app: own.app, seed: id(), waiting: changes.count() }))
      app.event(EVENT.widths, widths())
      app.event(EVENT.place, placeInAddress())
      showStatus()
      changes.start()
    },
    onFrame() { app?.requests().forEach(r => queueMicrotask(() => carry(r))) },
  }).catch(fail)
}
