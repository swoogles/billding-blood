// Every plan, one after another, moved by scrolling: each holds the screen while its animation (scenes.js, played by
// Lottie) moves frame by frame with the scroll and its words come in, then gives way to the next. Scrolling back plays it
// backwards. How one gives way to the next, and where the words sit, is its arrangement, which Shuffle changes. Plans
// that come or change while it's open take their places without moving the one being looked at. With motion turned
// down, each shows finished and they only fade from one to the next.
import { sceneFor, FRAMES } from './scenes.js'

// How much scrolling each plan has, in screens, and how far through it the next one begins coming in.
const LENGTH = 2.2, HANDOVER = .78
const PLAIN = { emoji: '✨', line: '', look: 'Classic', colors: ['#2b1a4a', '#ffb3c7', '#fff7fb'] }

// How the one showing (`out`) gives way to the next (`in`) as `t` goes from 0 to 1.
const ARRANGEMENTS = {
  Drift: { about: 'Each fades up into the next', words: 'low',
    out: t => ({ opacity: 1 - t, transform: `translateY(${-6 * t}%) scale(${1 - .05 * t})` }),
    in: t => ({ opacity: t, transform: `translateY(${6 * (1 - t)}%)` }) },
  Stack: { about: 'Each slides up over the last, like a deck', words: 'panel',
    out: t => ({ opacity: 1, transform: `scale(${1 - .08 * t})`, filter: `brightness(${1 - .5 * t})` }),
    in: t => ({ opacity: 1, transform: `translateY(${100 * (1 - t)}%)`, boxShadow: '0 -20px 60px rgb(0 0 0 / .5)' }) },
  Dive: { about: 'Fly through each into the next', words: 'high',
    out: t => ({ opacity: 1 - t * t, transform: `scale(${1 + .9 * t})` }),
    in: t => ({ opacity: t, transform: `scale(${.6 + .4 * t})` }) },
  Pages: { about: 'Each turns away like a page', words: 'low',
    out: t => ({ opacity: 1, transform: `rotateY(${-100 * t}deg)`, transformOrigin: '0 50%', filter: `brightness(${1 - .3 * t})` }),
    in: t => ({ opacity: 1, transform: `scale(${.94 + .06 * t})`, filter: `brightness(${.6 + .4 * t})`, behind: true }) },
  Swipe: { about: 'Each slides along to the next', words: 'high',
    out: t => ({ opacity: 1, transform: `translateX(${-100 * t}%)` }),
    in: t => ({ opacity: 1, transform: `translateX(${100 * (1 - t)}%)` }) },
}
const NAMES = Object.keys(ARRANGEMENTS)
const STILL = { out: t => ({ opacity: 1 - t }), in: t => ({ opacity: t }) }

let loading
function lottie() {
  if (!loading) loading = import('./lottie_light.min.js').then(() => globalThis.lottie)
  return loading
}

const clamp = x => Math.max(0, Math.min(1, x))
const between = (f, a, b) => clamp((f - a) / (b - a))
const chosen = () => { try { const n = localStorage.getItem('hali.arrangement'); return NAMES.includes(n) ? n : NAMES[0] } catch { return NAMES[0] } }

// The one open, so new plans can find it.
let open = null

export async function showReel({ plans }) {
  if (!plans?.length) return
  open?.close()
  const still = document.documentElement.dataset.motion === 'Minimal' || matchMedia('(prefers-reduced-motion: reduce)').matches
  const box = document.createElement('div')
  box.className = 'hali-reel'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', 'Everything coming up')
  box.innerHTML = '<div class="stages"></div><div class="scroller" tabindex="-1"><div class="track"></div></div><ol class="dots" aria-hidden="true"></ol>'
    + '<div class="controls"><button class="shuffle" type="button">Shuffle</button><button class="away" type="button">Close</button></div>'
    + '<p class="named" aria-live="polite"></p><p class="hint" aria-hidden="true">Scroll</p>'
  const stages = box.querySelector('.stages'), scroller = box.querySelector('.scroller'), track = box.querySelector('.track'), dots = box.querySelector('.dots'), named = box.querySelector('.named')
  let arrangement = chosen(), shown = [], screen = innerHeight, player = null

  function arrange(name, say) {
    arrangement = name
    try { localStorage.setItem('hali.arrangement', name) } catch {}
    box.dataset.words = ARRANGEMENTS[name].words
    if (say) {
      named.innerHTML = '<b></b> <span></span>'
      named.querySelector('b').textContent = name; named.querySelector('span').textContent = ARRANGEMENTS[name].about
      named.classList.remove('on'); void named.offsetWidth; named.classList.add('on')
    }
    draw()
  }

  // A plan's stage, made again when its card comes or changes.
  function fill(s, p, fresh) {
    const card = { ...PLAIN, headline: p.title, ...(p.card ?? {}) }
    const [sky, glow, ink] = card.colors
    s.card = card
    s.look = JSON.stringify([card, p.title, p.until, p.when, p.place])
    s.stage.className = `stage look-${card.look}${fresh ? ' fresh' : ''}`
    s.stage.style.setProperty('--sky', sky); s.stage.style.setProperty('--glow', glow); s.stage.style.setProperty('--ink', ink)
    s.stage.innerHTML = '<div class="art" aria-hidden="true"></div><p class="soon"><span class="new">New</span><span class="date"></span></p><div class="words"><div class="emoji"></div><h2></h2><p class="line"></p><p class="what"></p></div>'
    s.stage.querySelector('.date').textContent = [p.until, p.when].filter(Boolean).join(' · ')
    s.stage.querySelector('.emoji').textContent = card.emoji
    s.stage.querySelector('h2').textContent = card.headline
    s.stage.querySelector('.line').textContent = card.line
    s.stage.querySelector('.what').textContent = [card.headline === p.title ? '' : p.title, p.place].filter(Boolean).join(' · ')
    s.words = [...s.stage.querySelectorAll('.emoji, h2, .line, .what')]
    s.anim?.destroy(); s.anim = null; s.frame = -1
    if (player) animate(s)
  }
  function animate(s) {
    s.anim = player.loadAnimation({ container: s.stage.querySelector('.art'), renderer: 'svg', loop: false, autoplay: false,
      animationData: sceneFor(s.card.look, s.card.colors), rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: false } })
  }

  // Takes `plans` as they are now. The one being looked at stays put, however many come or go around it.
  function take(plans, first) {
    const per = LENGTH * screen, g = scroller.scrollTop / per, at = Math.min(shown.length - 1, Math.floor(g))
    const looking = shown[at]?.key, through = g - Math.max(0, at)
    const old = new Map(shown.map(s => [s.key, s]))
    const arrived = []
    shown = plans.map(p => {
      let s = old.get(p.key)
      if (s) { old.delete(p.key); if (s.look !== JSON.stringify([{ ...PLAIN, headline: p.title, ...(p.card ?? {}) }, p.title, p.until, p.when, p.place])) fill(s, p, s.stage.classList.contains('fresh')) }
      else { s = { key: p.key, stage: document.createElement('section'), anim: null, frame: -1 }; fill(s, p, !first); if (!first) arrived.push(p.title) }
      return s
    })
    for (const s of old.values()) { s.anim?.destroy(); s.stage.remove() }
    shown.forEach(s => stages.append(s.stage))
    dots.replaceChildren(...shown.map(s => { const d = document.createElement('li'); if (s.stage.classList.contains('fresh')) d.className = 'fresh'; return d }))
    track.style.height = `${((shown.length - 1 + HANDOVER) * LENGTH + 1) * screen}px`
    const now = shown.findIndex(s => s.key === looking)
    if (!first && now >= 0) scroller.scrollTop = (now + through) * per
    if (arrived.length) {
      named.innerHTML = '<b>New</b> <span></span>'
      named.querySelector('span').textContent = arrived.join(', ')
      named.classList.remove('on'); void named.offsetWidth; named.classList.add('on')
    }
    draw()
  }

  // Where each stage is for this much scrolling: which plan, how far through it, and the one coming in.
  function draw() {
    if (!shown.length) return
    const g = scroller.scrollTop / (LENGTH * screen), at = Math.min(shown.length - 1, Math.floor(g)), f = g - at
    const coming = at + 1 < shown.length ? between(f, HANDOVER, 1) : 0
    const how = still ? STILL : ARRANGEMENTS[arrangement]
    shown.forEach((s, i) => {
      const role = i === at ? 'out' : i === at + 1 && coming > 0 ? 'in' : ''
      const st = s.stage.style
      if (!role) { st.visibility = 'hidden'; return }
      const look = how[role](role === 'out' ? coming : coming)
      st.visibility = 'visible'
      st.opacity = look.opacity ?? 1
      st.transform = look.transform ?? ''
      st.transformOrigin = look.transformOrigin ?? ''
      st.filter = look.filter ?? ''
      st.boxShadow = look.boxShadow ?? ''
      st.zIndex = role === 'in' ? (look.behind ? 1 : 3) : 2
      const k = role === 'out' ? f : 0
      const frame = still ? FRAMES - 1 : Math.round(between(k, 0, .7) * (FRAMES - 1))
      if (s.anim && frame !== s.frame) { s.anim.goToAndStop(frame, true); s.frame = frame }
      const reveal = [[.04, .16], [.12, .26], [.24, .38], [.34, .48]]
      s.words.forEach((w, j) => {
        const r = still ? 1 : between(k, ...reveal[j])
        w.style.opacity = r
        w.style.transform = still ? '' : `translateY(${(1 - r) * 24}px) scale(${.92 + .08 * r})`
      })
      if (role === 'out' && f > .3) s.stage.classList.remove('fresh')
    })
    ;[...dots.children].forEach((d, i) => d.classList.toggle('on', i === (coming > .5 ? at + 1 : at)))
    box.querySelector('.hint').style.opacity = g < .03 && !still ? 1 : 0
  }

  document.body.append(box)
  document.documentElement.classList.add('hali-reeling')
  scroller.focus({ preventScroll: true })
  box.dataset.words = ARRANGEMENTS[arrangement].words
  take(plans, true)

  let queued = false
  const scrolled = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw() }) } }
  const size = () => { const per = LENGTH * screen, g = scroller.scrollTop / per; screen = innerHeight; track.style.height = `${((shown.length - 1 + HANDOVER) * LENGTH + 1) * screen}px`; scroller.scrollTop = g * LENGTH * screen; draw() }
  scroller.addEventListener('scroll', scrolled, { passive: true })
  box.querySelector('.shuffle').addEventListener('click', () => {
    const others = NAMES.filter(n => n !== arrangement)
    arrange(others[Math.floor(Math.random() * others.length)], true)
  })

  const close = () => {
    box.remove(); document.documentElement.classList.remove('hali-reeling')
    shown.forEach(s => s.anim?.destroy())
    removeEventListener('keydown', key, true); removeEventListener('resize', size)
    if (open?.box === box) open = null
  }
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
  box.querySelector('.away').addEventListener('click', close)
  addEventListener('keydown', key, true)
  addEventListener('resize', size)
  open = { box, close, take: plans => take(plans, false), arrange: name => arrange(name, true) }

  player = await lottie()
  if (open?.box !== box) return
  shown.forEach(s => { if (!s.anim) animate(s) })
  draw()
}

// Plans as they are now, for the scroll through if it's open.
export function updateReel({ plans }) {
  if (!open) return
  if (!plans?.length) open.close()
  else open.take(plans)
}

// For trying each arrangement by name.
export const arrangements = NAMES
export function arrangeReel(name) { if (open && NAMES.includes(name)) open.arrange(name) }
