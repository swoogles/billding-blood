// The timetable is in the app itself, so it needs nothing from the server.
import { begin, tell, scrollPage } from '/page.js'
import { scrolling } from '/touch.js'
import { minimal, rideMotion, snapBack } from './ride-motion.js'

// Keep the wheels mounted while the clock, trip or outer scroll position
// changes. A single settled selection is one undoable trip edit.
const layer = document.getElementById('native')
const step = 44
function slide(start, end) {
  if (minimal()) return
  end.forEach((node,i) => {
    const rect = node.getBoundingClientRect()
    const label = document.createElement('span')
    label.className = 'ride-moving'
    label.textContent = node.textContent
    label.setAttribute('aria-hidden','true')
    document.body.append(label)
    const timing = {duration:260, easing:'cubic-bezier(.25,.8,.25,1)'}
    node.animate([{opacity:0},{opacity:0}],timing)
    label.animate([start[i],rect].map(r => ({
      left:`${r.left+r.width/2}px`, top:`${r.top+r.height/2}px`
    })),timing).onfinish = () => label.remove()
  })
}

function wheel(i, {route, name, times, from, to}) {
  const frame = document.createElement('section')
  frame.className = 'ride'
  frame.setAttribute('aria-label',name)
  frame.innerHTML = `
    <aside>
      <button class="ride-swap" data-action="up" aria-label="Swap with the ride before">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l5-5 5 5M8 3v16M11 16l5 5 5-5M16 21V5"/></svg>
      </button>
      <b></b>
    </aside>
    <article>
      <div class="ride-head">
        <div class="ride-stops">
          <button class="ride-pair" data-action="open"><span></span><small>Change ride</small><span></span></button>
          <div><small>Depart</small><b></b></div>
          <div><small>Arrive</small><b></b></div>
        </div>
      </div>
      <div class="ride-wheel" hidden><div></div></div>
    </article>`
  const get = selector => frame.querySelector(selector)
  const head = get('.ride-head'), pair = get('.ride-pair'), picker = get('.ride-wheel')
  const list = picker.firstElementChild
  const stamps = pair.querySelectorAll('span')
  const stops = head.querySelectorAll('b')
  stops[0].textContent = from
  stops[1].textContent = to
  const action = key => tell(4, `Wheel:${i}:${route}:${key}`)
  for (const button of frame.querySelectorAll('button[data-action]')) button.onclick = () => action(button.dataset.action)
  // A tap on the open wheel's Depart and Arrive closes it as the finger lifts, and the pair comes back under the
  // finger in time for the tap's click: that click has confirmed the choice, so it mustn't open the wheel again.
  let pressedOpen = false
  frame.addEventListener('pointerdown', () => { pressedOpen = !picker.hidden }, true)
  pair.onclick = e => {
    if (!(e.detail && pressedOpen)) action('open')
    pressedOpen = false
  }
  // Outside the wheel, vertical drags scroll the canvas list. A horizontal
  // gesture belongs to the ride, including when it starts inside the wheel.
  const article = get('article')
  let start, sideways, dragged = false
  frame.onpointerdown = e => {
    if (e.isPrimary && e.button === 0) {
      // Mid-animation the card may have moved off the point the finger lands on.
      start = get('aside').contains(e.target) ? null : e
      sideways = false
      dragged = false
    }
  }
  frame.addEventListener('pointermove', e => {
    if (start?.pointerId !== e.pointerId) return
    const dx = e.clientX-start.clientX, dy = e.clientY-start.clientY
    if (Math.max(Math.abs(dx),Math.abs(dy)) < 10) return
    if (!dragged) sideways = Math.abs(dx) > 1.5*Math.abs(dy)
    dragged = true
    if (sideways) {
      frame.setPointerCapture(e.pointerId)
      article.style.transform = `translateX(${dx}px)`
      frame.classList.add('swiping')
    }
  },true)
  frame.onpointercancel = frame.onpointerup = e => {
    if (start?.pointerId !== e.pointerId) return
    const dx = e.clientX-start.clientX
    article.style.transform = ''
    frame.classList.remove('swiping')
    if (sideways && e.type === 'pointerup' && Math.abs(dx) > Math.min(110,frame.offsetWidth*.27)) {
      frame.releaseDx = dx
      action('remove')
    } else if (sideways) snapBack(article,dx)
    touching = false
    start = null
  }
  frame.addEventListener('click', e => { if (dragged && e.detail) e.stopPropagation() },true)
  scrolling(head, {scrolled:scrollPage, cancel:() => {}, swiped:() => {}})
  scrolling(get('aside'), {scrolled:scrollPage, cancel:() => {}, swiped:() => {}})
  list.setAttribute('role', 'spinbutton')
  list.setAttribute('aria-label', name)
  list.setAttribute('aria-valuemin', '1')
  list.setAttribute('aria-valuemax', times.length)
  list.tabIndex = 0
  let current = -1, pending, touching = false, tapped
  function pick(index) {
    clearTimeout(pending)
    if (!frame.isConnected || picker.hidden || !times[index] || index === current) return
    action(times[index].leaves)
  }
  function settle() {
    clearTimeout(pending)
    if (!touching) pending = setTimeout(() => pick(Math.round(list.scrollTop / step)), 130)
  }
  list.onpointerdown = e => { touching = e.pointerType !== 'mouse'; clearTimeout(pending) }
  list.onpointerup = list.onpointercancel = () => { touching = false; settle() }
  list.onscroll = settle
  list.onkeydown = e => {
    if (['Enter','Escape',' '].includes(e.key)) {
      e.preventDefault()
      frame.close()
      pair.focus({preventScroll:true})
      return
    }
    const index = {ArrowUp:current-1, ArrowDown:current+1, Home:0, End:times.length-1, PageUp:current-5, PageDown:current+5}[e.key]
    if (index == null) return
    e.preventDefault()
    pick(Math.max(0, Math.min(times.length-1, index)))
  }
  times.forEach(({label}, n) => {
    const item = document.createElement('div')
    const [leave,arrive] = label.split(' → ')
    item.innerHTML = `<span>${leave}</span> → <span>${arrive}</span>`
    item.setAttribute('aria-hidden', 'true')
    item.onclick = () => { tapped = item; pick(n); action('close') }
    list.append(item)
  })
  frame.route = route
  frame.close = () => {
    pick(Math.round(list.scrollTop / step))
    action('close')
  }
  frame.sync = ({top, selected, editing, wait, missed}, moving) => {
    frame.releaseDx = 0
    const toggle = editing === picker.hidden
    const source = editing ? stamps : (tapped || list.children[current])?.querySelectorAll('span')
    const start = toggle && source && Array.from(source, node => node.getBoundingClientRect())
    frame.style.top = `${top}px`
    get('aside').hidden = !i
    get('aside').classList.toggle('missed', missed)
    get('aside b').textContent = missed ? 'Leaves before you arrive' : `${wait} wait`
    picker.hidden = !editing
    pair.hidden = editing
    head.classList.toggle('editing',editing)
    const index = times.findIndex(t => t.leaves === selected)
    if ((!toggle && index === current) || index < 0) return
    current = index
    clearTimeout(pending)
    const label = times[current].label
    const [leave,arrive] = label.split(' → ')
    stamps[0].textContent = leave
    stamps[1].textContent = arrive
    pair.setAttribute('aria-label',`Change ride: ${label}`)
    if (editing) list.scrollTop = current * step
    list.setAttribute('aria-valuenow', current + 1)
    list.setAttribute('aria-valuetext', label)
    if (toggle) {
      if (editing) list.focus({preventScroll:true})
      else if (tapped) pair.focus({preventScroll:true})
      // The native layer's scroll offset is applied after this layout.
      const end = editing ? list.children[current].querySelectorAll('span') : stamps
      if (start && !moving) queueMicrotask(() => {
        if (frame.isConnected && editing !== picker.hidden) slide(start,end)
      })
      tapped = null
    }
  }
  return frame
}

// No button removes a ride, so show the swipe once: when a trip first
// appears and whenever the page comes back. Never during another gesture.
let hinted = false
function hint() {
  if (minimal() || document.hidden || layer.querySelector('.ride-wheel:not([hidden]), .swiping, .peek')) return
  const ride = [...layer.children].find(r => {
    const box = r.querySelector('article').getBoundingClientRect()
    return box.top >= 0 && box.bottom <= innerHeight
  })
  if (!ride) return
  ride.classList.add('peek')
  ride.querySelector('article').addEventListener('animationend', () => ride.classList.remove('peek'), {once:true})
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) hint() })
document.addEventListener('pointerdown', () => layer.querySelector('.peek')?.classList.remove('peek'), true)

let press
document.addEventListener('pointerdown', e => { press = e },true)
function outside(e) {
  if (e.target.closest('.ride-wheel') || (e.detail && press && Math.hypot(press.clientX-e.clientX,press.clientY-e.clientY)>9)) return
  layer.querySelector('.ride-wheel:not([hidden])')?.closest('.ride').close()
}
document.addEventListener('click',outside,true)
document.addEventListener('pointerup', e => {
  if (!e.target.closest('button') && e.pointerType === 'touch' && press && Math.hypot(press.clientX-e.clientX,press.clientY-e.clientY)<9) outside(e)
})

// The Scala CB Buses kept its trips in this origin's storage under its own names. Once it's served from here they're
// still there: they're gathered once into one piece for the page to read, and it says when it has.
function scalaTrips() {
  try {
    if (localStorage.getItem('bus.kept.scala-done')) return
    const index = JSON.parse(localStorage.getItem('savedplans:index') ?? '[]')
    const plans = (Array.isArray(index) ? index : []).filter(id => typeof id === 'string').map(id => ({ id, raw: localStorage.getItem('savedplan:' + id) ?? '' }))
    const draft = localStorage.getItem('draft:v1') ?? '', current = localStorage.getItem('current:savedplanid') ?? ''
    if (!plans.length && !draft && !current) return
    localStorage.setItem('bus.kept.scala', JSON.stringify({ plans, draft, current: current ? localStorage.getItem('savedplan:' + current) ?? '' : '' }))
  } catch {}
}
scalaTrips()

begin({ accent: 'slate', keys: { trip: 'trip', plan: 'plan', add: 'add' }, ops: {
  wheels(r) {
    const rides = JSON.parse(r.body)
    const [kind,from,to] = r.key.split(':')
    const play = kind && rideMotion(layer,kind,Number(from),Number(to),layer.children[from]?.releaseDx)
    while (layer.children.length > rides.length) layer.lastChild.remove()
    rides.forEach((ride, i) => {
      let frame = layer.children[i]
      if (frame?.route !== ride.route) {
        const fresh = wheel(i, ride)
        if (frame) frame.replaceWith(fresh)
        else layer.append(fresh)
        frame = fresh
      }
      frame.sync(ride,kind)
    })
    if (play) queueMicrotask(play)
    if (!hinted && rides.length) { hinted = true; requestAnimationFrame(() => requestAnimationFrame(hint)) }
  },
} })
