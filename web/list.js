// Lists: the box for adding things, forms, looking again for other people's changes, and working
// with no signal.
import { begin, isFetching, tell } from './page.js'
import { listen } from './live.js'
import { outbox, kept } from './outbox.js'

const SEED = 8, TYPED = 9, ADD = 10, FILLED = 11, LOOK = 12, CHANGED = 13, NEWS_OVER = 14, KEPT = 15, WAITING = 16, ANSWER = 3

const bar = document.getElementById('add'), box = bar.querySelector('input')
box.addEventListener('input', () => tell(TYPED, box.value))
// Pasted lines are separate things; a one-line box would run them together.
box.addEventListener('paste', e => {
  const text = e.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(text.trim())) return
  e.preventDefault()
  box.setRangeText(text.trim().replace(/\s*[\r\n]+\s*/g, ', '), box.selectionStart, box.selectionEnd, 'end')
  tell(TYPED, box.value)
})
bar.addEventListener('submit', e => {
  e.preventDefault()
  const text = box.value
  if (!text.trim()) return
  box.value = ''
  tell(ADD, text)
  box.focus()
})

const dialog = document.getElementById('form')
let asked = null
function ask(form) {
  asked = form
  const field = ({ label, value, kind, choices }, i) => {
    const row = document.createElement('label')
    row.append(label)
    const input = document.createElement(kind === 'choice' ? 'select' : kind === 'note' ? 'textarea' : 'input')
    if (kind === 'choice') for (const c of choices) input.append(new Option(c, c))
    if (kind === 'text') { input.maxLength = 200; input.autocomplete = 'off' }
    if (kind === 'number') { input.inputMode = 'numeric'; input.maxLength = 3 }
    if (kind === 'text' && choices.length) {
      const list = document.createElement('datalist')
      list.id = `offers-${i}`
      for (const c of choices) list.append(new Option(c, c))
      input.setAttribute('list', list.id)
      row.append(list)
    }
    input.value = value
    row.append(input)
    return row
  }
  dialog.querySelector('h2').textContent = form.title
  dialog.querySelector('.fields').replaceChildren(...form.fields.map(field))
  dialog.querySelector('[value=ok]').textContent = form.ok
  const extra = dialog.querySelector('[value=extra]')
  extra.hidden = !form.extra
  extra.textContent = form.extra
  dialog.returnValue = ''
  dialog.showModal()
}
dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'ok' && dialog.returnValue !== 'extra') return
  const values = [...dialog.querySelectorAll('.fields input, .fields select, .fields textarea')].map(e => e.value)
  tell(FILLED, JSON.stringify({ id: asked.id, extra: dialog.returnValue === 'extra', values }))
})

// Other people's changes to the open list arrive as they happen.
let away = false
const live = listen({ changed: () => tell(CHANGED, ''), away: on => { away = on; showStatus() } })

// Changes wait on the device until the server has them.
const saved = kept('list')
const changes = outbox('list', {
  settled(write, answer) {
    // What couldn't be added goes back in the box to try again.
    if (write.again && answer.status >= 300) box.value = [write.again, box.value.trim()].filter(Boolean).join(', ')
    tell(ANSWER, JSON.stringify({ key: write.key, ...answer }))
  },
  signedOut: () => tell(ANSWER, JSON.stringify({ key: 'signed out', status: 401, body: '' })),
  changed: () => showStatus(),
})

const status = document.getElementById('away')
function showStatus() {
  const n = changes.count()
  const text = !navigator.onLine ? (n ? `Offline · ${n} waiting to save` : 'Offline')
    : n && changes.stuck() ? `${n} waiting to save`
    : away ? "Reconnecting · others' changes may be missing" : ''
  if (status.textContent !== text) status.textContent = text
  status.hidden = !text
}
addEventListener('offline', showStatus)
addEventListener('online', () => { showStatus(); if (ready) tell(LOOK, '') })

// "Ana added eggs", with a pop, for a few seconds.
const news = document.getElementById('news')
let newsTimer = 0
function say(text) {
  news.textContent = text
  news.classList.remove('pop')
  void news.offsetWidth // so the animation runs again
  news.classList.add('pop', 'show')
  clearTimeout(newsTimer)
  newsTimer = setTimeout(() => { news.classList.remove('show'); tell(NEWS_OVER, '') }, 8_000)
}

// The page of all lists isn't told of changes, nor is a list whose connection is down: look when
// coming back, and every 15 seconds while the page is being used.
let used = Date.now()
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { used = Date.now() }, true)
const look = () => { if (document.visibilityState === 'visible' && !isFetching() && !dialog.open) tell(LOOK, '') }
document.addEventListener('visibilitychange', () => { used = Date.now(); if (ready) look() })
setInterval(() => { if (ready && !live.connected() && Date.now() - used < 5 * 60_000) look() }, 15_000)

// Keeps the box above a phone's keyboard.
const fit = () => { document.body.style.height = `${visualViewport.height}px`; scrollTo(0, 0) }
visualViewport?.addEventListener('resize', fit)

let ready = false
begin({
  keys: { list: 'list' },
  first(app) {
    app.event(SEED, crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`)
    app.event(WAITING, String(changes.count()))
    ready = true
    showStatus()
    changes.start()
  },
  ops: {
    bar(r) { bar.hidden = r.method === 'hide'; if (bar.hidden) box.value = '' },
    typed(r) { box.value = r.body; tell(TYPED, box.value) },
    form: r => ask(JSON.parse(r.body)),
    listen: r => live.to(r.path),
    news: r => say(r.body),
    // A reload that got no answer is tried again soon, so the old list isn't left on screen.
    // With no signal, `online` does it.
    soon: () => setTimeout(() => { if (navigator.onLine) tell(LOOK, '') }, 5_000),
    write: r => changes.add(r),
    keep: r => saved.set(r.key, r.body),
    recall(r) {
      const body = saved.get(r.key)
      if (body !== null) tell(KEPT, JSON.stringify({ key: r.key, status: 200, body }))
    },
    // Signing out leaves nothing on the device.
    leaving(path) {
      if (path !== '/auth/logout') return true
      if (!navigator.onLine) { alert("You're offline. Connect to sign out."); return false }
      const n = changes.count()
      if (n && !confirm(`${n} ${n === 1 ? "change hasn't" : "changes haven't"} been saved yet. Sign out and lose ${n === 1 ? 'it' : 'them'}?`)) return false
      changes.clear()
      saved.clear()
      return true
    },
  },
})

// On the home screen, asks for what's kept here to be spared when the device clears up.
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) navigator.storage?.persist?.().catch(() => {})

// Opens the app with no signal (sw.js). A new version is ready the next time the page is opened, or
// comes in while it's out of sight with nothing half typed.
if ('serviceWorker' in navigator) {
  const had = navigator.serviceWorker.controller
  let newer = false
  navigator.serviceWorker.register('/sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {}) // no signal: next time
      else if (newer && !dialog.open && !box.value && !changes.count()) location.reload()
    })
  }).catch(err => console.error(JSON.stringify({ stage: 'service-worker', detail: String(err) })))
  navigator.serviceWorker.addEventListener('controllerchange', () => { newer = !!had })
}
