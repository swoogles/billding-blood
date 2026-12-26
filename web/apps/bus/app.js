// The timetable is in the app itself, so it needs nothing from the server.
import { begin, tell } from '/page.js'

// Keep the wheels mounted while the clock, trip or outer scroll position
// changes. A single settled selection is one undoable trip edit.
const layer = document.getElementById('native')
const step = 44
function wheel(i, {route, name, times}) {
  const frame = document.createElement('div')
  frame.className = 'ride-wheel'
  const list = document.createElement('div')
  frame.append(list)
  list.setAttribute('role', 'spinbutton')
  list.setAttribute('aria-label', name)
  list.setAttribute('aria-valuemin', '1')
  list.setAttribute('aria-valuemax', times.length)
  list.tabIndex = 0
  let current = -1, pending, touching = false
  function pick(index) {
    clearTimeout(pending)
    if (!frame.isConnected || !times[index] || index === current) return
    tell(4, `Wheel:${i}:${route}:${times[index].leaves}`)
  }
  function settle() {
    clearTimeout(pending)
    if (!touching) pending = setTimeout(() => pick(Math.round(list.scrollTop / step)), 130)
  }
  list.onpointerdown = e => { touching = e.pointerType !== 'mouse'; clearTimeout(pending) }
  list.onpointerup = list.onpointercancel = () => { touching = false; settle() }
  list.onscroll = settle
  list.onkeydown = e => {
    const index = {ArrowUp:current-1, ArrowDown:current+1, Home:0, End:times.length-1, PageUp:current-5, PageDown:current+5}[e.key]
    if (index == null) return
    e.preventDefault()
    pick(Math.max(0, Math.min(times.length-1, index)))
  }
  times.forEach(({label}, n) => {
    const item = document.createElement('div')
    item.textContent = label
    item.setAttribute('aria-hidden', 'true')
    item.onclick = () => pick(n)
    list.append(item)
  })
  frame.route = route
  frame.sync = ({top, selected}) => {
    frame.style.top = `${top + 6}px`
    const index = times.findIndex(t => t.leaves === selected)
    if (index === current || index < 0) return
    current = index
    clearTimeout(pending)
    list.scrollTop = current * step
    list.setAttribute('aria-valuenow', current + 1)
    list.setAttribute('aria-valuetext', times[current].label)
  }
  return frame
}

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

begin({ app: 'bus', accent: 'slate', keys: { trip: 'trip', plan: 'plan', add: 'add' }, ops: {
  wheels(r) {
    const rides = JSON.parse(r.body)
    while (layer.children.length > rides.length) layer.lastChild.remove()
    rides.forEach((ride, i) => {
      let frame = layer.children[i]
      if (frame?.route !== ride.route) {
        const fresh = wheel(i, ride)
        if (frame) frame.replaceWith(fresh)
        else layer.append(fresh)
        frame = fresh
      }
      frame.sync(ride)
    })
  },
} })
