// Both planners rebuild their rows when the trip changes. Match by the edit,
// not the departure (a swap can retime the whole trip) or the route (it can repeat).
export const minimal = () => document.documentElement.dataset.motion === 'Minimal' ||
  matchMedia('(prefers-reduced-motion: reduce)').matches

const easing = 'cubic-bezier(.22,.75,.25,1)'
let leaving, lastDirection = 1

export function snapBack(card, dx) {
  if (dx && !minimal()) card.animate([
    {transform:`translateX(${dx}px)`}, {transform:'translateX(0)'}
  ], {duration:200,easing})
}

// Keep just the outgoing ride visible above the newly laid-out list. This
// copy has no controls in the tab order and never handles input.
function exit(card, dx) {
  const frame = card.parentElement
  const live = frame.classList.contains('ride')
  const container = live ? frame : frame.parentElement
  const ghost = document.createElement('div')
  ghost.className = container.className
  Object.assign(ghost.dataset,container.dataset)
  ghost.classList.remove('swiping')
  ghost.inert = true
  ghost.setAttribute('aria-hidden','true')
  const box = card.getBoundingClientRect()
  Object.assign(ghost.style,{
    position:'fixed', top:`${box.top}px`, left:`${box.left}px`, width:`${box.width}px`,
    transform:'none', pointerEvents:'none', zIndex:12, border:0, borderRadius:'12px',
  })
  const copy = card.cloneNode(true)
  ghost.append(copy)
  document.body.append(ghost)
  const wheel = '.ride-wheel > div, .wheel'
  copy.querySelector(wheel).scrollTop = card.querySelector(wheel).scrollTop
  const edge = dx < 0 ? -box.right : innerWidth-box.left
  const animation = ghost.animate([
    {transform:`translateX(${dx}px)`}, {transform:`translateX(${edge}px)`}
  ],{duration:260,easing:'cubic-bezier(.28,.04,.65,1)'})
  leaving = ghost
  animation.onfinish = () => {
    ghost.remove()
    if (leaving === ghost) leaving = null
  }
}

function cross(card,dy,front) {
  const duration = 520
  const x = front ? -8 : 14
  const scale = front ? .94 : .90
  const z = front ? 4 : 3
  card.parentElement.animate({zIndex:[z,z],overflow:['visible','visible']},duration)
  card.animate([
    {transform:`translateY(${dy}px)`},
    {transform:`translate(${x}px,${dy/2}px) scale(${scale})`,
      boxShadow:front ? '0 6px 20px color-mix(in srgb, var(--ink) 24%, transparent)' : 'none',
      borderRadius:'14px', opacity:front ? 1 : .72},
    {transform:'translateY(0)'},
  ],{duration,easing:'cubic-bezier(.42,0,.2,1)'})
  for (const arrow of card.querySelectorAll('[data-step],[data-action=up],[data-action=down]')) {
    arrow.animate({opacity:[0,0,1]},duration)
  }
}

// Call before the edit is drawn, then run the result after the new scroll
// offset has been applied. Read all the landing positions before moving any.
export function rideMotion(root, kind, from, to, dx = 0) {
  const old = [...root.querySelectorAll('article')]
  const before = old.map(card => card.getBoundingClientRect())
  const interrupted = kind === 'restore' && leaving?.getBoundingClientRect()
  if (leaving) {
    leaving.remove()
    leaving = null
  }
  if (kind === 'remove') lastDirection = Math.sign(dx) || 1
  if (minimal()) return
  if (kind === 'remove' && old[from]) exit(old[from],dx)
  for (const animation of root.getAnimations({subtree:true})) {
    if (animation instanceof Animation && !animation.animationName) animation.cancel()
  }
  return () => {
    const cards = [...root.querySelectorAll('article')]
    const after = cards.map(card => card.getBoundingClientRect())
    cards.forEach((card,i) => {
      let prior = i
      if (kind === 'remove' && i >= from) prior++
      if (kind === 'restore' && i >= from) prior--
      if (kind === 'swap') prior = i === to ? from : i === from ? to : i
      if (kind === 'restore' && i === from) {
        const edge = (dx || lastDirection) < 0 ? -after[i].right : innerWidth-after[i].left
        const x = interrupted ? interrupted.left-after[i].left : edge
        card.animate([{transform:`translateX(${x}px)`},{transform:'translateX(0)'}],
          {duration:320,delay:interrupted ? 0 : 70,fill:'backwards',easing})
        return
      }
      if (!before[prior]) return
      const dy = before[prior].top-after[i].top
      if (kind === 'swap' && prior !== i) cross(card,dy,i === to)
      else if (Math.abs(dy) >= 1) {
        card.parentElement.animate([{translate:`0 ${dy}px`},{translate:'0 0'}],
          {duration:360,delay:kind === 'remove' ? 80 : 0,fill:'backwards',easing})
      }
    })
    const first = kind === 'swap' ? Math.min(from,to) : from
    const gaps = root.querySelectorAll('aside:not([hidden])')
    gaps.forEach((gap,i) => {
      if (i >= first-1 && i <= first+(kind === 'swap' ? 1 : 0)) {
        gap.animate({opacity:[0,0,0,1]},kind === 'swap' ? 520 : 420)
      }
    })
  }
}
