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

function edit(change) {
  historyStack.push(structuredClone(trip))
  change()
  render()
}
undo.onclick = () => { trip = historyStack.pop(); render() }
document.querySelector('#reset').onclick = () => edit(() => { trip = structuredClone(sample) })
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
}

function update() {
  undo.disabled = !historyStack.length
  let issue = false
  trip.forEach((ride,i) => {
    const card = main.querySelectorAll('article')[i]
    const [from,to] = routes[ride.route]
    card.querySelector('.stops').innerHTML = main.className === 'timeline'
      ? `<div class="rail"><div><time>${time(departure(ride))}</time>${from}</div>
          <div><time>${time(arrival(ride))}</time>${to}</div></div>`
      : `<div class="pair"><div><small>From</small>${from}</div> → <div><small>To</small>${to}</div></div>`
    if (!i) return
    const previous = trip[i-1]
    const wait = departure(ride) - arrival(previous)
    const stop = routes[previous.route][1]
    const gap = card.parentElement.previousElementSibling
    const warning = wait < 0 || stop !== from
    issue ||= warning
    gap.classList.toggle('warning', warning)
    gap.innerHTML = `<b>${duration(Math.abs(wait))} ${wait < 0 ? 'too early' : stop !== from ? 'gap' : 'wait'}</b>
      <span>${stop === from ? `at ${stop}` : `${stop} → ${from}`}</span>`
  })
  document.querySelector('h1').textContent = !trip.length ? 'Add your first ride' : issue ? 'Check your connections' :
    `${time(departure(trip[0]))} – ${time(arrival(trip.at(-1)))} · ${duration(arrival(trip.at(-1))-departure(trip[0]))}`
}

function mountWheel(wheel,ride) {
  const step = 44
  const rows = Array.from({length:20}, (_,slot) => {
    const option = {route:ride.route, slot}
    const row = document.createElement('button')
    row.innerHTML = `<span>${time(departure(option))}</span> → <span>${time(arrival(option))}</span>`
    row.onclick = () => { wheel.scrollTop = slot * step }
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
  wheel.scrollTop = ride.slot * step
  wheel.onkeydown = e => {
    if (!['ArrowUp','ArrowDown'].includes(e.key)) return
    e.preventDefault()
    wheel.scrollTop += e.key === 'ArrowDown' ? step : -step
  }
  let timer, changing = false
  wheel.onscroll = () => {
    const slot = Math.max(0,Math.min(rows.length-1,Math.round(wheel.scrollTop / step)))
    highlight(slot)
    if (slot !== ride.slot) {
      if (!changing) historyStack.push(structuredClone(trip))
      changing = true
      ride.slot = slot
      if (wheel.contains(document.activeElement)) rows[slot].focus({preventScroll:true})
      update()
    }
    clearTimeout(timer)
    timer = setTimeout(() => { changing = false },120)
  }
}

function swipe(card,remove) {
  let start, dx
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
  main.replaceChildren()
  trip.forEach((ride,i) => {
    const [from,to,minutes] = routes[ride.route]
    if (i) main.append(document.createElement('aside'))
    const section = document.createElement('section')
    main.append(section)
    section.innerHTML = `<article aria-label="${from} to ${to}">
      <div class="tools"><strong>${minutes} min ride</strong>
        ${i ? '<button aria-label="Move ride up" data-step="-1">↑</button>' : ''}
        ${i+1<trip.length ? '<button aria-label="Move ride down" data-step="1">↓</button>' : ''}
        <button class="remove" aria-label="Remove ride">×</button></div>
      <div class="stops"></div><div class="wheel"></div></article>`
    for (const button of section.querySelectorAll('[data-step]')) {
      button.onclick = () => edit(() => trip.splice(i + Number(button.dataset.step),0,...trip.splice(i,1)))
    }
    const remove = () => edit(() => trip.splice(i,1))
    section.querySelector('.remove').onclick = remove
    swipe(section.firstElementChild,remove)
    mountWheel(section.querySelector('.wheel'),ride)
  })
  update()
}

function layout() {
  main.className = layouts.find(b => `#${b.id}` === location.hash)?.id || 'columns'
  for (const button of layouts) button.setAttribute('aria-pressed', button.id === main.className)
  render()
}
for (const button of layouts) button.onclick = () => { location.hash = button.id }
window.onhashchange = layout
layout()
