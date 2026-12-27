// Isolated design study: fixed morning departures, no saved trip or clock.
const routes = [
  ['Riverbend', 'Mountaineer Square', 13, 499],
  ['Mountaineer Square', 'Riverbend', 10, 510],
  ['Mountaineer Square', 'Four-way Stop', 9, 520],
  ['Four-way Stop', 'Riverbend', 7, 543],
]
const time = minutes => `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2,'0')} ${minutes < 720 ? 'AM' : 'PM'}`
const duration = n => n < 60 ? `${n} min` : `${Math.floor(n/60)} hr ${n%60} min`
const departure = ride => routes[ride.route][3] + 15 * ride.slot
const arrival = ride => departure(ride) + routes[ride.route][2]
const sample = [{route:0, slot:4}, {route:1, slot:6}]
let trip = structuredClone(sample)
const historyStack = []
const main = document.querySelector('main')
const undo = document.querySelector('#undo')
const dialog = document.querySelector('dialog')
const layouts = [...document.querySelectorAll('nav button')]
const collapsible = () => ['fold','slide','line','ticket','quick'].includes(main.className)
let opened = null

function remember(swap) {
  historyStack.push({rides:structuredClone(trip), swap})
}
function edit(change) {
  remember()
  change()
  render()
}
undo.onclick = () => {
  const {rides,swap} = historyStack.pop()
  trip = rides
  if (swap) animateSwap(swap.to,swap.from)
  else render()
}
document.querySelector('#reset').onclick = () => {
  edit(() => { trip = structuredClone(sample) })
  wake()
}
document.querySelector('#add').onclick = () => dialog.showModal()
dialog.querySelector('form').innerHTML = routes.map(([from,to],i) =>
  `<button value="${i}">${from} → ${to}</button>`).join('') + '<button value="">Cancel</button>'
dialog.onclose = () => {
  const value = dialog.returnValue
  dialog.returnValue = ''
  if (!value) return
  const route = Number(value)
  const earliest = trip.length ? arrival(trip.at(-1)) + 5 : 550
  edit(() => trip.push({route, slot:Math.min(19, Math.max(0, Math.ceil((earliest-routes[route][3])/15)))}))
  main.lastElementChild.scrollIntoView({block:'nearest'})
  hint(main.lastElementChild)
}

function update() {
  undo.disabled = !historyStack.length
  let issue = false
  trip.forEach((ride,i) => {
    const card = main.querySelectorAll('article')[i]
    const [from] = routes[ride.route]
    card.querySelectorAll('.rail time, .pick span').forEach((node,index) => {
      node.textContent = time(index ? arrival(ride) : departure(ride))
    })
    card.querySelector('.pick')?.setAttribute('aria-label',
      `Change ride, ${time(departure(ride))} to ${time(arrival(ride))}`)
    if (!i) return
    const previous = trip[i-1]
    const wait = departure(ride) - arrival(previous)
    const stop = routes[previous.route][1]
    const gap = card.parentElement.previousElementSibling
    const warning = wait < 0 || stop !== from
    issue ||= warning
    gap.classList.toggle('warning', warning)
    gap.innerHTML = `<b>${duration(Math.abs(wait))} ${wait < 0 ? 'too early' : stop !== from ? 'gap' : 'wait'}</b>`
    if (main.dataset.variant === 'swap') {
      const swap = document.createElement('button')
      swap.className = 'swap'
      swap.setAttribute('aria-label',`Swap rides ${i} and ${i+1}`)
      swap.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l5-5 5 5M8 3v16M11 16l5 5 5-5M16 21V5"/></svg>'
      swap.onclick = () => moveRide(i,-1)
      gap.prepend(swap)
    }
    if (stop !== from || !main.hasAttribute('data-stacked')) {
      const place = document.createElement('span')
      place.textContent = stop === from ? `at ${stop}` : `${stop} → ${from}`
      gap.append(place)
    }
    // Keep at least five minutes to change buses in this sample timetable.
    if (main.dataset.variant === 'sooner' && !warning) {
      const earlier = Math.min(ride.slot,Math.floor((wait-5)/15))
      if (earlier > 0) {
        const button = document.createElement('button')
        button.textContent = `Take ${time(departure(ride)-15*earlier)} bus`
        button.onclick = () => edit(() => { ride.slot -= earlier })
        gap.querySelector('span').replaceWith(button)
      }
    }
  })
  document.querySelector('h1').textContent = !trip.length ? 'Add your first ride' : issue ? 'Check your connections' :
    `${time(departure(trip[0]))} – ${time(arrival(trip.at(-1)))} · ${duration(arrival(trip.at(-1))-departure(trip[0]))}`
}

// Measure the visible pair before changing layout. Fly one label per time
// above both scroll containers, hiding the destination until it lands.
function labels(card) {
  return [...card.querySelectorAll(card === opened ? '.wheel [aria-pressed=true] span' : '.pick span')]
}
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const timing = {duration:280, easing:'cubic-bezier(.25,.8,.25,1)'}
const flights = new Set()
function toggleWheel(card, focus) {
  for (const animation of flights) animation.finish()
  const opening = card !== opened
  function center(node) {
    const rect = node.getBoundingClientRect()
    return {left:`${rect.left + rect.width/2}px`, top:`${scrollY + rect.top + rect.height/2}px`}
  }
  const start = labels(card).map(center)
  // A tap on the next ride can close the previous one in the same event.
  // Measure the landing point after that section has finished shrinking.
  for (const section of main.querySelectorAll('section')) {
    for (const animation of section.getAnimations()) animation.finish()
  }
  const height = card.offsetHeight
  opened = opening ? card : null
  card.classList.toggle('editing', opening)
  const wheel = card.querySelector('.wheel')
  wheel.hidden = !opening
  const folding = main.className === 'fold'
  if (folding) {
    card.querySelector('.rail').hidden = opening
    card.querySelector('.pair').hidden = !opening
  }
  const strip = card.querySelector('.strip')
  if (strip) strip.hidden = opening
  if (opening) wheel.scrollTop = wheel.querySelector('[aria-pressed=true]').offsetTop - 44
  if (focus) card.querySelector(opening ? '.wheel [aria-pressed=true]' : '.pick').focus({preventScroll:true})
  function reveal() {
    if (opening && opened === card) card.scrollIntoView({block:'nearest',behavior:motion.matches ? 'instant' : 'smooth'})
  }
  if (motion.matches) { reveal(); return }
  const end = labels(card)
  const bounds = end.map(center)
  const resize = card.parentElement.animate([{height:`${height}px`},{height:`${card.offsetHeight}px`}],timing)
  resize.onfinish = reveal
  end.forEach((node,i) => {
    const label = node.cloneNode(true)
    label.className = 'flying'
    label.setAttribute('aria-hidden','true')
    document.body.append(label)
    node.style.visibility = 'hidden'
    const animation = label.animate([start[i], bounds[i]],timing)
    flights.add(animation)
    animation.onfinish = () => {
      node.style.visibility = ''
      label.remove()
      flights.delete(animation)
    }
  })
}
// Mobile Safari can omit click on plain text. Leave buttons to click so
// collapsing a segment cannot shift a button before it receives the tap.
function outside(e) {
  if (!opened || e.target.closest('.wheel') || (e.type === 'pointerup' && e.target.closest('button'))) return
  toggleWheel(opened,false)
}
document.addEventListener('pointerup',outside,true)
document.addEventListener('click',outside,true)
document.addEventListener('keydown', e => {
  if (opened && e.key === 'Escape') toggleWheel(opened,true)
})

function mountWheel(wheel,ride) {
  const step = 44
  const rows = Array.from({length:20}, (_,slot) => {
    const option = {route:ride.route, slot}
    const row = document.createElement('button')
    row.innerHTML = `<span>${time(departure(option))}</span> → <span>${time(arrival(option))}</span>`
    row.onclick = () => {
      if (!collapsible()) { wheel.scrollTop = slot * step; return }
      // Start the return journey at the row that was actually tapped.
      select(slot)
      toggleWheel(wheel.closest('article'),true)
    }
    wheel.append(row)
    return row
  })
  function highlight(slot) {
    rows.forEach((row,i) => {
      row.setAttribute('aria-pressed', i === slot)
      row.tabIndex = i === slot ? 0 : -1
    })
  }
  highlight(ride.slot)
  const shortcuts = wheel.parentElement.querySelectorAll('[data-skip]')
  for (const button of shortcuts) {
    button.onclick = () => {
      changing = false
      select(ride.slot + Number(button.dataset.skip))
    }
  }
  function enableShortcuts() {
    for (const button of shortcuts) button.disabled = !rows[ride.slot + Number(button.dataset.skip)]
  }
  enableShortcuts()
  wheel.scrollTop = ride.slot * step
  wheel.onkeydown = e => {
    if (!['ArrowUp','ArrowDown'].includes(e.key)) return
    e.preventDefault()
    wheel.scrollTop += e.key === 'ArrowDown' ? step : -step
  }
  let timer, changing = false
  wheel.onscroll = () => {
    if (wheel.hidden || !wheel.isConnected) return
    select(Math.max(0,Math.min(rows.length-1,Math.round(wheel.scrollTop / step))))
  }
  function select(slot) {
    highlight(slot)
    if (slot !== ride.slot) {
      if (!changing) remember()
      changing = true
      ride.slot = slot
      enableShortcuts()
      if (wheel.contains(document.activeElement)) rows[slot].focus({preventScroll:true})
      update()
    }
    clearTimeout(timer)
    timer = setTimeout(() => { changing = false },120)
  }
}

// Show one real removal edge, then slide back. Never cover an active gesture.
function hint(section) {
  if (!section || motion.matches || opened || document.hidden) return
  section.classList.add('peek')
}
function wake() {
  hint([...main.querySelectorAll('section')].find(section => {
    const box = section.getBoundingClientRect()
    return box.top >= 0 && box.bottom <= innerHeight
  }))
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) main.querySelector('.peek')?.classList.remove('peek')
  else wake()
})
window.addEventListener('pageshow', e => { if (e.persisted) wake() })
document.addEventListener('pointerdown', () => main.querySelector('.peek')?.classList.remove('peek'),true)

function moveRide(i,step) {
  const to = i+step
  remember({from:i,to})
  trip.splice(to,0,...trip.splice(i,1))
  animateSwap(i,to)
}

// The two rides trade places, but waits belong to the gaps between them.
// Measure before rebuilding so even a mid-animation Undo starts where the
// rides are on screen. Indexes distinguish repeated copies of the same ride.
function animateSwap(from,to) {
  const before = Array.from(main.querySelectorAll('section'), s => s.getBoundingClientRect())
  render()
  if (motion.matches) return
  const duration = 520
  const sections = [...main.querySelectorAll('section')]
  const after = sections.map(s => s.getBoundingClientRect())
  sections.forEach((section,i) => {
    const prior = i === to ? from : i === from ? to : i
    const dy = before[prior].top - after[i].top
    if (prior === i && Math.abs(dy) < 1) return
    // Give the chosen ride a little lift and let the other pass behind it.
    const front = i === to
    const x = front ? -8 : 14
    const scale = front ? .94 : .90
    const travel = prior === i ? [] : [{
      transform:`translate(${x}px,${dy/2}px) scale(${scale})`,
      boxShadow:front ? '0 6px 20px color-mix(in srgb, var(--ink) 24%, transparent)' : 'none',
      borderRadius:'14px', opacity:front ? 1 : .72,
    }]
    section.animate([
      {transform:`translateY(${dy}px)`},
      ...travel,
      {transform:'translateY(0)'},
    ],{duration,easing:'cubic-bezier(.42,0,.2,1)'})
    if (prior === i) return
    section.animate({zIndex:front ? [4,4] : [3,3]},duration)
    for (const arrow of section.querySelectorAll('[data-step]')) {
      arrow.animate({opacity:[0,0,1]},duration)
    }
  })
  const first = Math.min(from,to)
  main.querySelectorAll('aside').forEach((gap,index) => {
    if (index >= first-1 && index <= first+1) {
      gap.animate({opacity:[0,0,0,1]},duration)
    }
  })
}

function swipe(card,remove) {
  let start, dx
  card.onanimationend = () => card.parentElement.classList.remove('peek')
  card.onkeydown = e => {
    if (e.key === 'Delete' && !e.repeat && !e.target.closest('.wheel')) remove()
  }
  card.setAttribute('aria-keyshortcuts','Delete')
  card.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return
    start = e
    dx = 0
  }
  card.onpointermove = e => {
    if (start?.pointerId !== e.pointerId) return
    const delta = e.clientX - start.clientX
    if (!dx && (Math.abs(delta) < 10 || Math.abs(delta) < Math.abs(e.clientY-start.clientY))) return
    card.setPointerCapture(e.pointerId)
    dx = delta
    card.parentElement.classList.toggle('left', dx < 0)
    card.style.transform = `translateX(${dx}px)`
  }
  card.onpointercancel = card.onpointerup = e => {
    if (start?.pointerId !== e.pointerId) return
    start = null
    card.style.transform = ''
    if (e.type === 'pointerup' && Math.abs(dx) > card.offsetWidth * .27) remove()
  }
}

function render() {
  opened = null
  for (const animation of flights) animation.finish()
  main.replaceChildren()
  trip.forEach((ride,i) => {
    const [from,to,minutes] = routes[ride.route]
    if (i) main.append(document.createElement('aside'))
    const section = document.createElement('section')
    main.append(section)
    const embedded = main.hasAttribute('data-stacked')
    const arrows = main.dataset.variant === 'swap' ? '' : `
        ${i ? '<button aria-label="Move ride up" data-step="-1">↑</button>' : ''}
        ${i+1<trip.length ? '<button aria-label="Move ride down" data-step="1">↓</button>' : ''}`
    section.innerHTML = `<article aria-label="${from} to ${to}">
      ${embedded ? arrows : `<div class="tools"><strong>${minutes} min ride</strong>${arrows}</div>`}
      <div class="stops"></div><div class="wheel"></div></article>`
    for (const button of section.querySelectorAll('[data-step]')) {
      button.onclick = () => moveRide(i,Number(button.dataset.step))
    }
    const remove = () => edit(() => trip.splice(i,1))
    swipe(section.firstElementChild,remove)
    const card = section.firstElementChild
    const rail = collapsible()
      ? `<div class="rail"><button class="pick"><span></span><span></span></button>
          <div>${from}</div><div>${to}</div></div>`
      : `<div class="rail"><div><time></time>${from}</div><div><time></time>${to}</div></div>`
    const pair = `<div class="pair"><div><small>From</small>${from}</div> → <div><small>To</small>${to}</div></div>`
    const quick = main.className === 'quick'
    const strip = `<div class="strip">
      ${quick ? '<button data-skip="-1" aria-label="Previous bus">‹</button>' : ''}
      <button class="pick"><span></span> → <span></span></button>
      ${quick ? '<button data-skip="1" aria-label="Next bus">›</button>' : ''}
    </div>`
    const stops = card.querySelector('.stops')
    if (quick) stops.innerHTML = `<div class="route">${from} → ${to}</div>${strip}`
    else if (main.className === 'ticket') stops.innerHTML = pair + strip
    else if (main.className === 'fold') stops.innerHTML = rail + pair
    else stops.innerHTML = collapsible() || main.className === 'timeline' ? rail : pair
    const wheel = card.querySelector('.wheel')
    if (collapsible()) {
      wheel.hidden = true
      if (main.className === 'fold') card.querySelector('.pair').hidden = true
      card.querySelector('.pick').onclick = () => toggleWheel(card,true)
    }
    mountWheel(wheel,ride)
  })
  update()
}

function layout() {
  const selected = layouts.find(b => `#${b.id}` === location.hash) || layouts[0]
  const earlier = !!selected.closest('details')
  document.querySelector('details').open = earlier
  const stacked = !earlier || selected.id === 'ink'
  const rightWait = stacked || ['wait','quiet','sooner'].includes(selected.id)
  main.className = rightWait || ['line','bold','tight'].includes(selected.id) ? 'line' : selected.id
  main.toggleAttribute('data-right-wait', rightWait)
  main.toggleAttribute('data-stacked', stacked)
  main.dataset.variant = selected.id
  const hints = {
    quick:'Use ‹ › for adjacent buses or tap the times to scroll.',
    ticket:'Tap the blue time bar to open the timetable.',
    line:'Tap a time pair to edit. Swipe a ride to remove it.',
    bold:'A bigger time button for one-handed changes.',
    tight:'Shorter rows fit more of the trip on screen.',
    wait:'Read ride and wait times down the right edge.',
    rail:'Use the arrows on the line. Swipe a ride to remove.',
    inset:'Arrows move rides. Swipe a ride to remove it.',
    swap:'Swap neighboring rides. Swipe a ride to remove.',
    ink:'Tap Change ride to pick a different bus.',
    quiet:'A smaller wait marker leaves more room for stops.',
    sooner:'Try an earlier bus with at least 5 minutes to transfer.',
  }
  document.querySelector('p').textContent = hints[selected.id] ?? (collapsible()
    ? 'Choose both times together. Swipe to remove a ride.'
    : 'Scroll to pick a ride. Swipe either way to remove it.')
  for (const button of layouts) button.setAttribute('aria-pressed', button === selected)
  render()
}
for (const button of layouts) button.onclick = () => { location.hash = button.id }
window.onhashchange = layout
layout()
wake()
