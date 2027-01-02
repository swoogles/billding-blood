import { clock } from './film.js'

// A cut refers to this player's original, including when it's a local file. Selecting one never changes the source.
export function sections(path, { video, signal, button, make, play, jump, set, selection }, denied,
  { share, preferred = '', readOnly = false } = {}) {
  let cuts = [], cut, ranges = [], editing = -1, current = -1, busy = false, attempts = 0, reload = false
  const active = () => current >= 0
  const own = () => !readOnly && (!cut || cut.mine)
  const by = c => c.mine ? 'You' : c.author || 'Shared'
  const title = c => `${c.name} · ${by(c)}`
  const duration = c => clock(c.ranges.reduce((s, r) => s + r.to - r.from, 0))
  const named = (label, initial) => {
    const name = prompt(`${label} · Everyone who can watch this video can see your cut.`, initial)?.trim()
    if (name && [...name].length > 80) { message.textContent = 'Use up to 80 characters.'; return }
    return name
  }
  const action = button('Add section', () => {
    const range = selection()
    if (!range || readOnly) return
    if (!own()) {
      const name = named('New cut', 'My Cut')
      if (name) save([{ from: range[0], to: range[1] }], range, { name, create: true })
      return
    }
    const next = ranges.slice()
    next[editing < 0 ? next.length : editing] = { from: range[0], to: range[1] }
    save(next, range)
  }, { className: 'act' })
  const list = make('div', { className: 'section-list', hidden: true })
  const toggle = button('', () => { list.hidden = !list.hidden; draw() }, { className: 'cut-toggle' })
  const all = button('▶ Play all', () => {
    if (active()) { video.pause(); stop(); return }
    set(null)
    list.hidden = true
    start(0)
  }, { className: 'cut-play' })
  const message = make('span', { role: 'status' })
  const retry = button('Reload', () => load())
  const drawer = make('div', { className: 'sections' }, make('div', {}, toggle, all, retry), message, list)
  function choose(c) {
    cut = c
    ranges = c?.ranges ?? []
    editing = -1
  }
  function tools() {
    const select = make('select', { label: 'Choose a cut', disabled: busy })
    select.setAttribute('aria-label', 'Choose a cut')
    for (const c of cuts) select.add(new Option(`${title(c)} · ${duration(c)}`, c.id, false, c.id === cut.id))
    select.onchange = () => {
      video.pause()
      set(null)
      choose(cuts.find(c => c.id === select.value))
      draw()
    }
    const menu = make('div', { className: 'cut-tools' }, select)
    const tool = (label, fn) => menu.append(button(label, fn, { disabled: busy }))
    tool('Original', () => { set(null); list.hidden = true; jump(0); play(); draw() })
    if (!readOnly) {
      tool('New cut', () => {
        const name = named('New cut', 'My Cut')
        if (name) save([], null, { name, create: true })
      })
      tool('Make a copy', () => {
        const name = named('Name your copy', `Copy of ${cut.name}`)
        if (name) save(ranges, null, { name, create: true })
      })
      if (own()) {
        tool('Rename', () => {
          const name = named('Rename cut', cut.name)
          if (name) save(ranges, null, { name })
        })
        tool('Delete cut', () => {
          if (confirm(`Delete “${cut.name}” for all viewers? The video and other cuts stay.`)) save([], null, { remove: true })
        })
      }
      if (share && ranges.length) tool('Share this cut', () => { video.pause(); share(cut) })
    }
    tool('Refresh', load)
    list.append(menu)
    if (!readOnly) list.append(make('small', { textContent: own()
      ? 'Everyone with video access can see this cut. Only you can edit it.'
      : 'Read-only. Make a copy to edit your own version.' }))
  }
  function draw() {
    const n = ranges.length
    if (cut) toggle.replaceChildren(make('strong', { textContent: `${list.hidden ? '▸' : '▾'} ${title(cut)}` }),
      make('small', { textContent: `${active() ? `${current + 1} / ${n}` : `${n} section${n === 1 ? '' : 's'}`} · ${duration(cut)}` }))
    toggle.setAttribute('aria-expanded', String(!list.hidden))
    all.textContent = active() ? '■ Stop' : '▶ Play all'
    all.disabled = busy || !video.readyState
    action.disabled = busy || reload
    action.textContent = !own() ? 'Add to new cut' : editing < 0 ? 'Add section' : 'Update section'
    retry.hidden = busy || !reload
    toggle.hidden = !cut || reload
    all.hidden = toggle.hidden || !n
    drawer.hidden = toggle.hidden && !message.textContent
    list.replaceChildren()
    if (list.hidden || toggle.hidden) return
    tools()
    ranges.forEach(({ from, to }, i) => {
      const label = `${i + 1}. ${clock(from)} – ${clock(to)}`
      if (!own()) {
        list.append(button(`▶ ${label}`, () => { set(null); start(i) }, { disabled: busy || !video.readyState }))
        return
      }
      const edit = button(`${label} · Edit`, () => {
        editing = i
        list.hidden = true
        set([from, to], from)
        draw()
      }, { disabled: busy || !video.readyState })
      const remove = button('Remove', () => {
        if (confirm(`Remove section ${i + 1} (${clock(from)} – ${clock(to)})?`)) {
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
    if (active()) { video.pause(); stop() }
    busy = true
    message.textContent = next ? 'Saving…' : ''
    draw()
    try {
      const res = await fetch(path, next ? {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next)
      } : { cache: 'no-store', signal })
      if (signal.aborted) return false
      if ([401, 403, 404, 423].includes(res.status)) { denied(res.status); return false }
      if (res.status === 409) {
        reload = true
        message.textContent = 'This cut changed. Reload to see the latest version.'
        return false
      }
      if (res.status === 400) { message.textContent = await res.text(); return false }
      if (!res.ok) throw Error()
      const data = await res.json()
      cuts = data.cuts
      const id = data.selected || cut?.id || preferred
      choose(cuts.find(c => c.id === id) ?? cuts[0])
      reload = false
      message.textContent = ''
      return true
    } catch {
      reload = true
      message.textContent = next ? 'Couldn’t confirm the save. Reload to check.' : 'Couldn’t load cuts.'
      return false
    } finally {
      busy = false
      draw()
    }
  }
  async function save(next, range, { name = cut?.name ?? 'My Cut', create = !cut, remove = false } = {}) {
    if (readOnly || busy || (!create && !own())) return
    if (next.length > 500) { message.textContent = 'Keep up to 500 sections.'; draw(); return }
    if (!await request({ id: create ? '' : cut.id, revision: create ? 0 : cut.revision, name, ranges: next, remove }) || signal.aborted) return
    if (!range && selection()) { video.pause(); set(null) }
    if (range && range === selection()) { video.pause(); set(null); jump(range[1]) }
  }
  function load() { if (editing >= 0) set(null); return request() }
  video.addEventListener('loadedmetadata', draw, { signal })
  const loaded = load()
  function onOpen() {
    if (!preferred) return false
    loaded.then(ok => {
      if (!ok || signal.aborted) return
      if (cut?.id === preferred && ranges.length) start(0)
      else { message.textContent = 'This cut is unavailable. Press Play for the original.'; draw() }
    })
    return true
  }
  return { drawer, action: readOnly ? null : action, stop, clearEdit, active, advance, onOpen }
}
