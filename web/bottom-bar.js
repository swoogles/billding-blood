// Screens own labels and commands. This is the shared policy for placement,
// horizontal browsing, and scroll direction. Keep actions pinned by default.
const icons = {
  add: 'M12 4v16M4 12h16',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  groceries: 'M2 4h3l3 12h11l3-9H6M9 20h1m8 0h1',
  lists: 'M4 6l2 2 3-4m3 2h8M4 13l2 2 3-4m3 2h8M4 20h16',
  cook: 'M6 14a5 5 0 0 1 1-10 6 6 0 0 1 10 0 5 5 0 0 1 1 10v7H6zM6 17h12',
  change: 'M3 6h18M3 12h18M3 18h18M7 4v4m9 2v4m-7 2v4',
  home: 'M3 11l9-8 9 8v10h-6v-7H9v7H3z',
  schedule: 'M3 5h18v16H3zM3 10h18M7 3v4m10-4v4',
  pieces: 'M9 17V5l11-2v12M9 17a3 3 0 1 1-3-3h3m11 1a3 3 0 1 1-3-3h3',
  now: 'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
  here: 'M12 3a7 7 0 0 0-7 7q0 5 7 12 7-7 7-12a7 7 0 0 0-7-7M12 8a2 2 0 1 0 .01 0',
  save: 'M6 3h12v18l-6-4-6 4z',
  share: 'M12 15V3m-5 5 5-5 5 5M5 12H3v9h18v-9h-2',
  clear: 'M5 5l14 14M5 19 19 5',
  done: 'M4 13l5 5L20 6',
  tags: 'M3 3h9l10 10-9 9L3 12zM8 8h.1',
  sun: 'M12 8a4 4 0 1 0 .01 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
  cards: 'M12 20S3 14.5 3 8.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 9 1.5C21 14.5 12 20 12 20z',
  settings: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 5a2 2 0 1 0 .01 0M8.5 15a2 2 0 1 0 .01 0',
  record: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8',
  stop: 'M6 6h12v12H6z',
  send: 'M21 3 3 10l7 4 4 7zM21 3 10 14',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l12 8-12 8z',
  reset: 'M4 4v5h5M4.6 9a8 8 0 1 1-.6 5',
  brake: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM8 12h8',
  swerve: 'M7 21v-6c0-4 10-3 10-8V3m-4 4 4-4 4 4',
  timer: 'M12 6a7.5 7.5 0 1 0 .01 0M12 9.5V14M9.5 2.5h5M18.5 6.5l1.5-1.5',
  source: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  menu: 'M4 6h16M4 12h16M4 18h16',
}
const alias = { new:'add', write:'edit', start:'groceries', cancel:'clear', focus:'lists', uncheck:'lists', part:'pieces', view:'change', from:'here', to:'here', 'start-stop':'here', past:'schedule', 'menu-page':'schedule', 'check-in':'sun', history:'now', scenes:'lists', all:'lists', 'timer-0':'timer', 'timer-1':'timer', topics:'lists', propose:'add', in:'done', out:'clear', 'blood-source':'source', 'rattle-source':'source' }

// How the buttons move when the screen changes: as kit's own glide on the canvas.
const GLIDE = 'cubic-bezier(.2,.72,.22,1)'
const moving = () => document.documentElement.dataset.motion !== 'Minimal' && !matchMedia('(prefers-reduced-motion: reduce)').matches

export function bottomBar(run) {
  const dock = document.getElementById('dock')
  const row = document.getElementById('actions')
  // A button on both screens is the same one, so it slides to its new place; a new one rises in, and one
  // that's gone fades where it was.
  function show(actions) {
    const focused = document.activeElement?.dataset.action
    const was = new Map([...row.children].map(b => [b.dataset.action, b]))
    const alone = was.size === 1
    const glide = moving() && was.size > 0
    const from = new Map(glide ? [...was].map(([key, b]) => [key, b.getBoundingClientRect()]) : [])
    const buttons = actions.map(({key, label, primary, chosen, danger}) => {
      const b = was.get(key) ?? document.createElement('button')
      was.delete(key)
      b.type = 'button'
      b.dataset.action = key
      b.className = primary ? 'primary' : chosen ? 'chosen' : danger ? 'danger' : ''
      const icon = icons[alias[key] ?? key] ?? icons.menu
      if (b.icon !== icon) {
        b.icon = icon
        b.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg><span></span>`
      }
      b.lastChild.textContent = label
      b.title = label
      b.onclick = () => run(key)
      return b
    })
    row.replaceChildren(...buttons)
    row.scrollLeft = 0
    if (focused) buttons.find(b => b.dataset.action === focused)?.focus({preventScroll:true})
    if (!glide) return
    buttons.forEach((b, i) => {
      const before = from.get(b.dataset.action), now = b.getBoundingClientRect()
      if (!before) b.animate([{ opacity: 0, transform: 'translateY(12px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 30 * i, easing: GLIDE, fill: 'backwards' })
      else if (before.left !== now.left || before.width !== now.width) {
        b.animate([{ transform: `translateX(${before.left - now.left}px) scaleX(${before.width / Math.max(1, now.width)})` }, { transform: 'none' }], { duration: 280, easing: GLIDE })
      }
    })
    for (const [key, b] of was) leaving(b, from.get(key), alone)
  }
  // What's gone fades out where it stood, looking as it did, out of the way of presses and screen readers.
  function leaving(b, at, alone) {
    if (!at?.width) return
    const gone = document.createElement('div')
    gone.className = alone ? 'gone alone' : 'gone'
    gone.inert = true
    Object.assign(gone.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` })
    b.onclick = null
    gone.append(b)
    dock.append(gone)
    gone.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(.92)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished.then(() => gone.remove(), () => gone.remove())
  }
  function scroll(delta) {
    const direction = delta > 0 ? 'down' : 'up'
    if (dock.dataset.direction !== direction) dock.dataset.direction = direction
  }
  return {show, scroll}
}
