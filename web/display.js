// Account-wide motion and an optional, app-defined set of layouts. Store a copy with
// the rest of that person's offline data; signing out clears it.
export function display(saved, layouts, changed, motionChanged) {
  const panel = document.createElement('div')
  panel.className = 'display'
  const note = document.createElement('p')
  note.role = 'status'
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let who = '', revision = 0, saving = false, lastLayout = ''
  function select(setting, label, options) {
    const row = document.createElement('label'), input = document.createElement('select')
    row.append(label, input)
    for (const option of options) input.add(new Option(option, option))
    input.onchange = () => update({ setting, choice: input.value })
    panel.append(row)
    return input
  }
  const motion = select('motion', 'Motion · everywhere', ['Minimal', 'Gentle', 'Playful'])
  const layout = layouts?.length ? select('layout', 'Layout · this app', layouts) : null
  panel.append(note)
  function apply(value) {
    document.documentElement.dataset.suggestions = value.suggestions ? 'on' : 'off'
    motion.value = ['Minimal', 'Playful'].includes(value.motion) ? value.motion : 'Gentle'
    applyMotion()
    if (layout) {
      layout.value = layouts.includes(value.layout) ? value.layout : layouts[0]
      if (lastLayout !== layout.value) changed(lastLayout = layout.value)
    }
  }
  function status(message = '') {
    motion.disabled = saving || !navigator.onLine
    if (layout) layout.disabled = motion.disabled
    note.textContent = message || (!navigator.onLine ? 'Reconnect to change settings.' :
      reduced.matches ? 'This device reduces motion.' : '')
    note.hidden = !note.textContent
  }
  const cached = () => {
    try { return JSON.parse(saved.get(`display ${who}`)) || {} } catch { return {} }
  }
  async function update(change) {
    if (!who || saving || !navigator.onLine) return
    const turn = ++revision
    saving = !!change
    status(saving ? 'Saving…' : '')
    try {
      const r = await fetch('/api/display', {
        cache: 'no-store', signal: AbortSignal.timeout(8000),
        ...(change && { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) }),
      })
      if (!r.ok) throw Error()
      const value = await r.json()
      if (turn !== revision) return
      saved.set(`display ${who}`, JSON.stringify(value))
      apply(value)
      saving = false
      status()
    } catch {
      if (turn !== revision) return
      saving = false
      apply(cached())
      status(change ? 'Could not save. Try again.' : 'Using saved settings.')
    }
  }
  addEventListener('offline', () => status())
  function applyMotion() {
    const mode = reduced.matches ? 'Minimal' : motion.value || 'Gentle'
    if (document.documentElement.dataset.motion === mode) return
    document.documentElement.dataset.motion = mode
    motionChanged(mode)
  }
  reduced.addEventListener('change', () => { applyMotion(); status() })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update() })
  return {
    panel,
    read(person, online) {
      if (who !== person) {
        revision++
        saving = false
        who = person
        apply(who ? cached() : {})
      }
      status()
      if (online) update()
    },
  }
}
