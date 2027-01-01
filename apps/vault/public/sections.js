import { clock } from './film.js'

// One drawer for the lifetime of the member's player. The recipient player never requests a list.
export function sections(path, { video, signal, button, make, play, jump, set, selection }, denied) {
  let ranges = [], revision, editing = -1, current = -1, busy = false, attempts = 0
  const active = () => current >= 0
  const action = button('Add section', () => {
    const range = selection()
    if (!range) return
    const next = ranges.slice()
    next[editing < 0 ? next.length : editing] = { from: range[0], to: range[1] }
    save(next, range)
  }, { className: 'act' })
  const list = make('div', { className: 'section-list', hidden: true })
  const toggle = button('', () => { list.hidden = !list.hidden; draw() })
  const all = button('▶ Play all', () => {
    if (active()) { video.pause(); stop(); return }
    set(null)
    list.hidden = true
    start(0)
  })
  const message = make('span', { role: 'status' })
  const retry = button('Reload', () => load())
  const drawer = make('div', { className: 'sections' }, make('div', {}, toggle, all, message, retry), list)
  function draw() {
    const n = ranges.length
    const total = ranges.reduce((s, r) => s + r.to - r.from, 0)
    toggle.textContent = `${list.hidden ? '▸' : '▾'} ${active() ? `${current + 1} / ${n}` : `${n} section${n === 1 ? '' : 's'}`} · ${clock(total)}`
    toggle.setAttribute('aria-expanded', String(!list.hidden))
    all.textContent = active() ? '■ Stop' : '▶ Play all'
    all.disabled = busy || !video.readyState
    action.disabled = busy || revision == null
    action.textContent = editing < 0 ? 'Add section' : 'Update section'
    retry.hidden = busy || revision != null
    toggle.hidden = all.hidden = !n || revision == null
    drawer.hidden = toggle.hidden && !message.textContent
    list.replaceChildren()
    if (list.hidden || toggle.hidden) return
    ranges.forEach(({ from, to }, i) => {
      const edit = button(`${i + 1}. ${clock(from)} – ${clock(to)} · Edit`, () => {
        editing = i
        list.hidden = true
        set([from, to], from)
        draw()
      }, { disabled: busy || !video.readyState })
      const remove = button('Remove', () => {
        if (confirm(`Remove section ${i + 1} (${clock(from)} – ${clock(to)})?`)) {
          if (active()) { video.pause(); stop() }
          save(ranges.filter((_, j) => i !== j))
        }
      }, { disabled: busy })
      list.append(make('div', { className: i === current ? 'current' : '' }, edit, remove))
    })
  }
  function start(i) {
    current = i
    attempts = 1
    message.textContent = ''
    jump(ranges[i].from)
    play()
    draw()
  }
  function stop() {
    if (active()) { current = -1; draw() }
  }
  function advance(ended = false) {
    if (!active()) return
    const { from, to } = ranges[current]
    // WebKit can report a previous seek's completion even after a new jump.
    // Don't count that stale time as having played the new section.
    if (attempts) {
      if (video.currentTime < from - .05 || video.currentTime >= to) {
        if (video.seeking) return
        if (++attempts <= 3) { jump(from); play(); return }
        message.textContent = `Couldn’t reach section ${current + 1}.`
        video.pause()
        stop()
        return
      }
      attempts = 0
    }
    if (!ended && video.currentTime < to) return
    if (current + 1 < ranges.length) start(current + 1)
    else { video.pause(); stop() }
  }
  function clearEdit() {
    if (editing >= 0) { editing = -1; draw() }
  }
  async function request(next) {
    busy = true
    message.textContent = next ? 'Saving…' : ''
    draw()
    try {
      const res = await fetch(path, next ? {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, ranges: next })
      } : { cache: 'no-store', signal })
      if (signal.aborted) return false
      if ([401, 403, 404, 423].includes(res.status)) { denied(res.status); return false }
      if (res.status === 409) {
        revision = undefined
        message.textContent = 'Sections changed elsewhere.'
        return false
      }
      if (!res.ok) throw Error()
      const data = await res.json()
      ranges = data.ranges
      revision = data.revision
      message.textContent = ''
      return true
    } catch {
      message.textContent = next ? 'Couldn’t save sections. Try again.' : 'Couldn’t load sections.'
      return false
    } finally {
      busy = false
      draw()
    }
  }
  async function save(next, range) {
    if (next.length > 500) { message.textContent = 'Keep up to 500 sections.'; draw(); return }
    if (!await request(next) || signal.aborted) return
    clearEdit()
    if (range && range === selection()) { video.pause(); set(null); jump(range[1]) }
  }
  function load() { clearEdit(); request() }
  video.addEventListener('loadedmetadata', draw, { signal })
  load()
  return { drawer, action, stop, clearEdit, active, advance }
}
