// Timers, in a strip above the bottom bar: each counts down, then rings until it's stopped. kit/timers.blood is the other half.
// They're kept on the device by when they end, so a reload or a trip to another page loses nothing. They can only ring while
// the page is open, so the screen is kept on until they're done.
import { awake } from './awake.js'

const KEPT = 'timers', RING_FOR = 5 * 60_000, SURE = 3_000

const clock = ms => {
  const s = Math.ceil(ms / 1000), two = n => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

// A bell, over and over. Browsers allow sound only once someone has touched the page.
function bell() {
  let ctx = null, ringing = 0
  function strike() {
    navigator.vibrate?.([200, 100, 200])
    if (ctx?.state !== 'running') return
    for (const [at, pitch] of [[0, 880], [0.18, 1175], [0.36, 880], [0.54, 1175]]) {
      const tone = ctx.createOscillator(), loud = ctx.createGain(), t = ctx.currentTime + at
      tone.frequency.value = pitch
      loud.gain.setValueAtTime(0.0001, t)
      loud.gain.exponentialRampToValueAtTime(0.6, t + 0.01)
      loud.gain.exponentialRampToValueAtTime(0.0001, t + 0.17)
      tone.connect(loud).connect(ctx.destination)
      tone.start(t)
      tone.stop(t + 0.18)
    }
  }
  // An iPhone set to silent still rings, as its own timers do.
  const category = type => { if (navigator.audioSession) navigator.audioSession.type = type }
  return {
    allow() {
      if (!window.AudioContext) return
      ctx ??= new AudioContext()
      if (ctx.state !== 'running') ctx.resume().catch(err => console.warn(JSON.stringify({ stage: 'timer-sound', detail: String(err) })))
    },
    canRing: () => ctx?.state === 'running',
    ring(on) {
      if (on === !!ringing) return
      clearInterval(ringing)
      ringing = 0
      navigator.vibrate?.(0)
      category(on ? 'playback' : 'auto')
      if (on) { strike(); ringing = setInterval(strike, 1500) }
    },
    rest() { if (ctx?.state === 'running') ctx.suspend() },
  }
}

export function timers(strip, { saved, changed }) {
  const [list, hint, said] = strip.children, sound = bell(), rows = new Map()
  let all = [], ticking = 0
  try { all = JSON.parse(saved.get(KEPT) ?? '[]') } catch (err) { console.error(JSON.stringify({ stage: 'timers-kept', detail: String(err) })) }

  function row(timer) {
    const li = document.createElement('li')
    li.innerHTML = '<span></span><time role="timer"></time><button type="button">+1 min</button><button type="button" class="stop">Stop</button>'
    const [label, , more, stop] = li.children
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
    hint.hidden = !all.length || sound.canRing()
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
    if (!all.length) { said.textContent = ''; sound.rest() }
    draw()
  }
  for (const e of ['pointerup', 'touchend', 'keydown']) addEventListener(e, () => { if (all.length) sound.allow() }, true)
  document.addEventListener('visibilitychange', () => { if (all.length) draw() })

  return {
    // Tells the app what's running from before.
    begin() { start(); if (all.length) changed(all.map(({ key, label }) => ({ key, label }))) },
    // Starting one that's running starts it over.
    add(key, label, seconds) {
      all = all.filter(t => t.key !== key)
      all.push({ key, label, end: Date.now() + seconds * 1000 })
      sound.allow()
      keep()
    },
    clear() { all = []; keep() },
    busy: () => all.length > 0,
  }
}
