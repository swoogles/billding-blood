// Every plan, one after another, moved by scrolling. Each plan's film was composed for it (hali/stage.blood) and Blood
// plays it: for each scroll, reel.wasm (hali/frame.blood) says where every thing is, how the words come in, and how one
// plan gives way to the next in the arrangement chosen. This only paints what it says, and moves the words. Plans that
// come or change while it's open take their places without moving the one being looked at.
const LENGTH = 2.2, HANDOVER = .78
// Where along its stretch of scrolling a plan is when its dot is tapped: far enough that its words are in.
const JUMP_TO = 0.5
const SIDE = 12, HEAD = 24, MARK = 11 // as in hali/frame.blood
const ARRANGEMENTS = [
  ['Drift', 'Each rises away as the next drifts up'],
  ['Burst', 'Each bursts apart as the next gathers in'],
  ['Tide', 'Each slides along, what is near moving most'],
  ['Bloom', 'Each shrinks away as the next blooms out'],
  ['Rise', 'Each rises over the last'],
]
const ROOM = HEAD + 2 * 400 * MARK

let module
function blood() {
  module ??= WebAssembly.instantiateStreaming(fetch(new URL('./reel.wasm', import.meta.url))).then(r => r.instance.exports)
  return module
}

const clamp = x => Math.max(0, Math.min(1, x))
const between = (f, a, b) => clamp((f - a) / (b - a))
const chosen = () => { try { const n = +localStorage.getItem('hali.arrangement'); return n >= 0 && n < ARRANGEMENTS.length ? n : 0 } catch { return 0 } }
const still = () => document.documentElement.dataset.motion === 'Minimal' || matchMedia('(prefers-reduced-motion: reduce)').matches

let open = null
let pending = null

export async function showReel({ plans, start = 0, opening }) {
  if (!plans?.length) return
  open?.close()
  // A card can finish loading while the player itself is still downloading.
  const request = pending = { plans }
  const e = await blood()
  if (pending !== request) return
  pending = null
  plans = request.plans
  if (!plans?.length) return
  const box = document.createElement('div')
  box.className = 'hali-reel'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', 'Everything coming up')
  box.innerHTML = '<canvas aria-hidden="true"></canvas><div class="stages"></div><div class="scroller" tabindex="-1"><div class="track"></div></div><ol class="dots"></ol>'
    + '<div class="controls"><button class="shuffle" type="button">Shuffle</button><button class="away" type="button">Close</button></div>'
    + '<p class="named" aria-live="polite"></p><p class="hint" aria-hidden="true">Scroll</p>'
  const canvas = box.querySelector('canvas'), g = canvas.getContext('2d'), stages = box.querySelector('.stages'), scroller = box.querySelector('.scroller'), track = box.querySelector('.track'), dots = box.querySelector('.dots'), named = box.querySelector('.named')
  const out = e.blood_alloc(ROOM * 4, 16)
  let how = chosen(), shown = [], screen = innerHeight, wide = innerWidth
  let intro, progress = 0, timer = 0

  const say = (bold, rest) => {
    named.innerHTML = '<b></b> <span></span>'
    named.querySelector('b').textContent = bold; named.querySelector('span').textContent = rest
    named.classList.remove('on'); void named.offsetWidth; named.classList.add('on')
  }

  // A plan's words, its scene's paths, and its numbers in Blood's memory.
  function fill(s, p, fresh) {
    const m = p.moving
    s.look = JSON.stringify([p.card, p.moving, p.title, p.until, p.when, p.place])
    s.palette = m.palette
    s.art = m.art.map((a, i) => m.track[4 + i * 51] === 2 ? a : new Path2D(a))
    s.lengths = m.art.map((a, i) => m.track[4 + i * 51] === 1 ? lengthOf(a) : 0)
    if (!s.at || s.room < m.track.length) { s.at = e.blood_alloc(Math.max(m.track.length, 64) * 4, 16); s.room = Math.max(m.track.length, 64) }
    s.length = m.track.length
    new Float32Array(e.memory.buffer, s.at, m.track.length).set(m.track)
    const card = p.card ?? { emoji: '✨', headline: p.title, line: '' }
    s.stage.className = `stage${fresh ? ' fresh' : ''}`
    s.stage.style.setProperty('--sky', m.palette[0]); s.stage.style.setProperty('--ink', (p.card?.colors ?? [])[2] ?? '#fff')
    s.stage.innerHTML = '<p class="soon"><span class="new">New</span><span class="date"></span></p><div class="words"><div class="emoji"></div><h2></h2><p class="line"></p><p class="what"></p></div>'
    s.stage.querySelector('.date').textContent = [p.until, p.when].filter(Boolean).join(' · ')
    s.stage.querySelector('.emoji').textContent = card.emoji
    s.stage.querySelector('h2').textContent = card.headline
    s.stage.querySelector('.line').textContent = card.line
    s.stage.querySelector('.what').textContent = [card.headline === p.title ? '' : p.title, p.place].filter(Boolean).join(' · ')
    s.words = [...s.stage.querySelectorAll('.emoji, h2, .line, .what')]
  }

  function take(plans, first) {
    const per = LENGTH * screen, g0 = scroller.scrollTop / per, at = Math.min(shown.length - 1, Math.floor(g0))
    const looking = shown[at]?.key, through = g0 - Math.max(0, at)
    const old = new Map(shown.map(s => [s.key, s])), arrived = []
    shown = plans.map(p => {
      let s = old.get(p.key)
      if (s) { old.delete(p.key); if (s.look !== JSON.stringify([p.card, p.moving, p.title, p.until, p.when, p.place])) fill(s, p, s.stage.classList.contains('fresh')) }
      else { s = { key: p.key, stage: document.createElement('section') }; fill(s, p, !first); if (!first) arrived.push(p.title) }
      return s
    })
    for (const s of old.values()) s.stage.remove()
    shown.forEach(s => stages.append(s.stage))
    dots.replaceChildren(...shown.map((s, j) => {
      const d = document.createElement('li'), b = document.createElement('button')
      if (s.stage.classList.contains('fresh')) d.className = 'fresh'
      b.type = 'button'
      b.setAttribute('aria-label', s.stage.querySelector('h2')?.textContent || plans[j].title)
      b.addEventListener('click', () => jump(j))
      d.append(b)
      return d
    }))
    track.style.height = `${((shown.length - 1 + HANDOVER) * LENGTH + 1) * screen}px`
    const now = shown.findIndex(s => s.key === looking)
    if (!first && now >= 0) scroller.scrollTop = (now + through) * per
    if (arrived.length) say('New', arrived.join(', '))
    draw()
  }

  // A dot goes to its plan, with its words in: gliding to one beside it, and straight to one further off, so the films
  // in between don't race past.
  function jump(j) {
    const per = LENGTH * screen, to = (j + JUMP_TO) * per, far = Math.abs(to - scroller.scrollTop) > 1.5 * per
    scroller.scrollTo({ top: to, behavior: far || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    scroller.focus({ preventScroll: true })
  }

  // Asks Blood what this moment looks like, and paints it.
  function draw() {
    if (!shown.length) return
    const calm = still()
    const g0 = intro ? progress - 1 : scroller.scrollTop / (LENGTH * screen), at = Math.min(shown.length - 1, Math.floor(g0)), f = g0 - at
    const hand = at + 1 < shown.length ? between(f, HANDOVER, 1) : 0
    const a = at < 0 ? intro : shown[at], b = hand > 0 ? shown[at + 1] : null
    const through = calm ? 1 : f
    const n = e.frame(a.at, a.length, through, b ? b.at : a.at, b ? b.length : 0, calm ? (hand > .5 ? 1 : 0) : hand, calm ? 0 : how, out, ROOM)
    const o = new Float32Array(e.memory.buffer, out, HEAD + n * MARK)
    const k = Math.min(wide / 100, screen / 200), ox = (wide - 100 * k) / 2, oy = (screen - 200 * k) / 2
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
    g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, wide, screen)
    let i = 0
    for (const [side, s] of [[0, a], [1, b]]) {
      if (!s) continue
      const h = side * SIDE
      if (side === 1 && o[h] === 0 && o[h + 3] === 0) continue
      sky(s, o[h], o[h + 1] * wide, o[h + 2] * screen)
      g.save(); g.translate(ox, oy); g.scale(k, k)
      for (; i < n && o[HEAD + i * MARK] === side; i++) paint(s, o, HEAD + i * MARK)
      g.restore()
      if (o[h + 11] > 0) { g.globalAlpha = o[h + 11]; g.fillStyle = '#000'; g.fillRect(0, 0, wide, screen); g.globalAlpha = 1 }
    }
    function words(s, j) {
      const h = j === at ? 0 : j === at + 1 && b ? SIDE : -1, st = s.stage.style
      if (h < 0) { st.visibility = 'hidden'; return }
      st.visibility = 'visible'
      st.opacity = o[h + 3]
      st.transform = `translate(${o[h + 4] * 100}%, ${o[h + 5] * 100}%) scale(${o[h + 6]})`
      st.zIndex = h ? 2 : 1
      s.words.forEach((w, l) => { const r = calm && h === 0 ? 1 : o[h + 7 + l]; w.style.opacity = r; w.style.transform = `translateY(${(1 - r) * 24}px) scale(${.92 + .08 * r})` })
      if (h === 0 && f > .3) s.stage.classList.remove('fresh')
    }
    if (intro) words(intro, -1)
    shown.forEach(words)
    ;[...dots.children].forEach((d, j) => d.classList.toggle('on', j === (hand > .5 ? at + 1 : at)))
    box.querySelector('.hint').style.opacity = g0 < .03 && !calm ? 1 : 0
  }

  function sky(s, alpha, dx, dy) {
    if (alpha <= 0) return
    const top = s.palette[Math.round(new Float32Array(e.memory.buffer, s.at, 4)[1])] ?? s.palette[0]
    const bottom = s.palette[Math.round(new Float32Array(e.memory.buffer, s.at, 4)[2])] ?? s.palette[0]
    const grad = g.createLinearGradient(0, dy, 0, dy + screen)
    grad.addColorStop(0, top); grad.addColorStop(1, bottom)
    g.globalAlpha = alpha; g.fillStyle = grad; g.fillRect(dx, dy, wide, screen); g.globalAlpha = 1
  }

  function paint(s, o, m) {
    const kind = o[m + 1], art = s.art[o[m + 2]], color = s.palette[o[m + 3]] ?? '#fff', size = o[m + 6], alpha = o[m + 8]
    if (alpha <= .003 || size <= 0 || art == null) return
    g.save()
    g.translate(o[m + 4], o[m + 5]); g.rotate(o[m + 7]); g.scale(size, size)
    g.globalAlpha = Math.min(1, alpha)
    if (kind === 2) { g.font = '80px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(art, 0, 0) }
    else if (kind === 1) {
      const drawn = o[m + 9], length = s.lengths[o[m + 2]]
      if (drawn > 0) {
        g.strokeStyle = color; g.lineWidth = o[m + 10] / size; g.lineCap = 'round'; g.lineJoin = 'round'
        if (drawn < 1 && length) g.setLineDash([length * drawn, length])
        g.stroke(art)
      }
    } else { g.fillStyle = color; g.fill(art) }
    g.restore()
  }

  if (opening && !still() && !start) {
    intro = { stage: document.createElement('section') }
    fill(intro, {moving: opening.moving, title: opening.headline, card: {emoji:'', headline:opening.headline, line:''}}, false)
    intro.stage.classList.add('opening')
    stages.append(intro.stage)
    box.classList.add('welcoming')
    const closeButton = box.querySelector('.away')
    closeButton.setAttribute('aria-label', 'Close')
    closeButton.textContent = '×'
    const skip = document.createElement('button')
    skip.className = 'skip'
    skip.textContent = '↓'
    skip.setAttribute('aria-label', 'Skip to upcoming events')
    box.append(skip)
    const began = performance.now()
    let skipped
    const play = now => {
      const elapsed = Math.max(0, now - began) + (skipped ? Math.max(0, now - skipped) * 5 : 0)
      // Blood has already played the first 6% of the incoming film during the blend.
      progress = elapsed < 6800 ? elapsed / 6800 : 1.06 + (elapsed - 6800) / 3400
      if (progress < 1.5) {
        draw()
        timer = requestAnimationFrame(play)
      } else {
        intro.stage.remove()
        intro = null
        skip.remove()
        box.classList.remove('welcoming')
        closeButton.textContent = 'Close'
        scroller.scrollTop = LENGTH * screen * 0.5
        scroller.focus({ preventScroll: true })
        draw()
      }
    }
    skip.onclick = () => { skipped = performance.now(); skip.hidden = true }
    timer = requestAnimationFrame(play)
  }
  document.body.append(box)
  document.documentElement.classList.add('hali-reeling')
  scroller.focus({ preventScroll: true })
  const size = () => {
    const per = LENGTH * screen, g0 = scroller.scrollTop / per
    screen = innerHeight; wide = innerWidth
    canvas.width = wide * devicePixelRatio; canvas.height = screen * devicePixelRatio
    track.style.height = `${((shown.length - 1 + HANDOVER) * LENGTH + 1) * screen}px`
    scroller.scrollTop = g0 * LENGTH * screen
    draw()
  }
  canvas.width = wide * devicePixelRatio; canvas.height = screen * devicePixelRatio
  take(plans, true)
  if (start > 0) scroller.scrollTop = Math.min(start, plans.length - 1) * LENGTH * screen
  draw()

  let queued = false
  scroller.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw() }) } }, { passive: true })
  box.querySelector('.shuffle').addEventListener('click', () => {
    let next = how
    while (next === how) next = Math.floor(Math.random() * ARRANGEMENTS.length)
    arrange(next)
  })
  const arrange = n => { how = n; try { localStorage.setItem('hali.arrangement', String(n)) } catch {}; say(...ARRANGEMENTS[n]); draw() }

  const close = () => {
    cancelAnimationFrame(timer)
    box.remove(); document.documentElement.classList.remove('hali-reeling')
    removeEventListener('keydown', key, true); removeEventListener('resize', size)
    if (open?.box === box) open = null
  }
  const key = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close() } }
  box.querySelector('.away').addEventListener('click', close)
  addEventListener('keydown', key, true)
  addEventListener('resize', size)
  open = { box, close, take: plans => take(plans, false), arrange: name => arrange(ARRANGEMENTS.findIndex(([n]) => n === name)) }
}

// How long a line's path is, for drawing it on bit by bit.
function lengthOf(d) {
  const svg = lengthOf.svg ??= document.createElementNS('http://www.w3.org/2000/svg', 'path')
  try { svg.setAttribute('d', d); return svg.getTotalLength() } catch { return 0 }
}

export function updateReel({ plans }) {
  if (pending) pending.plans = plans
  if (!open) return
  if (!plans?.length) open.close()
  else open.take(plans)
}

export const arrangements = ARRANGEMENTS.map(([n]) => n)
export function arrangeReel(name) { open?.arrange(name) }
