// Lists: the box for adding things, forms, and looking again for other people's changes.
import { begin, isFetching, tell } from './page.js'
import { listen } from './live.js'

const SEED = 8, TYPED = 9, ADD = 10, FILLED = 11, LOOK = 12, CHANGED = 13, NEWS_OVER = 14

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
const reconnecting = document.getElementById('away')
const live = listen({ changed: () => tell(CHANGED, ''), away: on => { reconnecting.hidden = !on } })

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
  first(app) { app.event(SEED, crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`); ready = true },
  ops: {
    bar(r) { bar.hidden = r.method === 'hide'; if (bar.hidden) box.value = '' },
    typed(r) { box.value = r.body; tell(TYPED, box.value) },
    form: r => ask(JSON.parse(r.body)),
    listen: r => live.to(r.path),
    news: r => say(r.body),
    // A reload that got no answer is tried again soon, so the old list isn't left on screen.
    soon: () => setTimeout(() => tell(CHANGED, ''), 5_000),
    // What couldn't be added goes back in the box to try again.
    answered(r, answer) {
      if (r.key !== 'add' || (answer.status >= 200 && answer.status < 300)) return
      box.value = [r.again, box.value.trim()].filter(Boolean).join(', ')
    },
  },
})
