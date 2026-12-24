// Going to another of these apps loads another page, so nothing on this one can travel there. The way there is
// shown instead: a card with the other app's icon and name grows out of what was pressed as this page steps back,
// and the next page opens on the same card, which gives way to it as it steps in.
const GLIDE = 'cubic-bezier(.2,.72,.22,1)'
const moving = () => document.documentElement.dataset.motion !== 'Minimal' && !matchMedia('(prefers-reduced-motion: reduce)').matches
const parts = () => ['stage', 'dock'].map(id => document.getElementById(id)).filter(Boolean)

// Where the last press was: the button or link pressed, or the spot on the canvas.
let pressed = null
addEventListener('pointerdown', e => {
  const on = e.target.closest?.('button,a')
  pressed = on ? on.getBoundingClientRect() : new DOMRect(e.clientX - 24, e.clientY - 24, 48, 48)
}, true)

function card(title, icon, doing) {
  const c = document.createElement('div')
  c.id = 'crossing'
  c.setAttribute('aria-hidden', 'true')
  c.innerHTML = '<div><img alt=""><b></b><small></small></div>'
  c.querySelector('img').src = icon
  c.querySelector('b').textContent = title
  c.querySelector('small').textContent = doing
  document.body.append(c)
  return c
}

// Shows the way to `app` ({ long, title, url }). It resolves once there's been time to see it.
export function leave(app) {
  if (!moving()) return Promise.resolve()
  document.getElementById('crossing')?.remove()
  const c = card(app.long || app.title, new URL('icon.svg', app.url).href, 'Opening')
  const box = c.firstChild, to = box.getBoundingClientRect()
  const from = pressed ?? new DOMRect(innerWidth / 2 - 24, innerHeight - 80, 48, 48)
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2)
  box.animate([{ transform: `translate(${dx}px,${dy}px) scale(${Math.max(.15, from.width / to.width)})`, opacity: .4, borderRadius: '40px' }, { transform: 'none', opacity: 1 }], { duration: 340, easing: GLIDE })
  c.animate([{ backgroundColor: 'transparent' }, {}], { duration: 300, easing: 'ease-out' })
  for (const p of parts()) p.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(-6%) scale(.96)', opacity: .25 }], { duration: 320, easing: GLIDE, fill: 'forwards' })
  // Coming back to this page as it was left, from the browser's Back, finds it as it was. So does staying, if the other page never comes.
  const undo = () => {
    c.remove()
    for (const p of parts()) for (const a of p.getAnimations()) a.cancel()
  }
  addEventListener('pageshow', e => { if (e.persisted) undo() }, { once: true })
  setTimeout(undo, 8_000)
  return new Promise(go => setTimeout(go, 260))
}

// Opens on the card for this app when it was come to from another, until `ready` says it's drawn. Then the card gives way.
export function arrive(came, title) {
  const how = performance.getEntriesByType?.('navigation')[0]?.type
  if (!came || !moving() || (how && how !== 'navigate')) return () => {}
  const c = card(title, '/icon.svg', came.title ? `From ${came.title}` : '')
  for (const p of parts()) p.style.opacity = '0'
  let done = false
  const show = () => {
    if (done) return
    done = true
    for (const p of parts()) {
      p.style.opacity = ''
      p.animate([{ transform: 'translateX(6%) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: GLIDE })
    }
    c.firstChild.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.86)', opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' })
    c.animate([{}, { backgroundColor: 'transparent' }], { duration: 300, easing: 'ease-in', fill: 'forwards' }).finished.then(() => c.remove(), () => c.remove())
  }
  // A page that's slow to draw isn't kept from view.
  setTimeout(show, 3_000)
  return show
}
