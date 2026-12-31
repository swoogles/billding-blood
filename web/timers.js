// Timers, in a strip above the bottom bar: each counts down, then rings until it's stopped. Feasts' cooking (apps/feasts) is the other half.
// They're kept on the device by when they end, so a reload or a trip to another page loses nothing. They can only ring while
// the page is open, so the screen is kept on until they're done.
import { awake } from './awake.js'
import { bell } from './bell.js'

const KEPT = 'timers', RING_FOR = 5 * 60_000, SURE = 3_000

const clock = ms => {
  const s = Math.ceil(ms / 1000), two = n => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

export function timers(strip, { saved, changed }) {
  const [list, hint, said] = strip.children, sound = bell(() => showHint()), rows = new Map()
  let all = [], ticking = 0
  try { all = JSON.parse(saved.get(KEPT) ?? '[]') } catch (err) { console.error(JSON.stringify({ stage: 'timers-kept', detail: String(err) })) }

  function row(timer) {
    const li = document.createElement('li')
    li.innerHTML = '<button type="button" class="stop">Stop</button><span></span><time role="timer"></time><button type="button">+1 min</button>'
    // At opposite ends, so that reaching for one never hits the other.
    const [stop, label, , more] = li.children
    label.textContent = timer.label
    more.setAttribute('aria-label', `One more minute: ${timer.label}`)
    more.onclick = () => { timer.end = Math.max(timer.end, Date.now()) + 60_000; timer.told = false; keep() }
    let sure = 0
    // Stopping one early takes two taps, as a stray one could lose it.
    stop.onclick = () => {
      if (timer.end > Date.now() && !sure) {
        stop.textContent = 'Sure?'
        sure = setTimeout(() => { sure = 0; stop.textContent = 'Stop' }, SURE)
        return
      }
      clearTimeout(sure)
      all = all.filter(t => t !== timer)
      keep()
    }
    return li
  }

  function showHint() { hint.hidden = !all.length || sound.canRing() }
  function draw() {
    const now = Date.now()
    for (const [timer, li] of rows) if (!all.includes(timer)) { li.remove(); rows.delete(timer) }
    for (const timer of all) {
      if (!rows.has(timer)) rows.set(timer, row(timer))
      const li = rows.get(timer), i = all.indexOf(timer), left = timer.end - now, time = li.querySelector('time')
      if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null)
      const text = left > 0 ? clock(left) : now - timer.end < 60_000 ? 'Done' : `Done ${Math.floor((now - timer.end) / 60_000)} min ago`
      if (time.textContent !== text) time.textContent = text
      li.classList.toggle('up', left <= 0)
      if (left <= 0 && !timer.told) { timer.told = true; said.textContent = `Time's up: ${timer.label}`; saved.set(KEPT, JSON.stringify(all)) }
    }
    sound.ring(all.some(t => t.end <= now && now - t.end < RING_FOR))
    showHint()
    strip.hidden = !all.length
  }

  function keep() {
    all.sort((a, b) => a.end - b.end)
    saved.set(KEPT, JSON.stringify(all))
    start()
    changed(all.map(({ key, label }) => ({ key, label })))
  }
  function start() {
    clearInterval(ticking)
    ticking = all.length ? setInterval(draw, 250) : 0
    awake(all.length > 0, 'timers')
    if (!all.length) { said.textContent = '' }
    draw()
  }
  for (const e of ['pointerup', 'touchend', 'keydown']) addEventListener(e, () => { if (all.length) sound.touched() }, true)
  document.addEventListener('visibilitychange', () => { if (all.length) draw() })

  return {
    // Tells the app what's running from before.
    begin() { start(); if (all.length) changed(all.map(({ key, label }) => ({ key, label }))) },
    // Starting one that's running starts it over.
    add(key, label, seconds) {
      all = all.filter(t => t.key !== key)
      all.push({ key, label, end: Date.now() + seconds * 1000 })
      sound.ding()
      keep()
    },
    clear() { all = []; keep() },
    busy: () => all.length > 0,
  }
}
