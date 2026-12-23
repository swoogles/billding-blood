// Browser pointer capture and timing only. The receiving Blood component
// decides how far things move and when a motion is effective.
export function trackpad(el, { begin, change, finish, cancel }) {
  const events = new AbortController(), options = { signal: events.signal }
  let finger = null
  function stop() {
    if (!finger) return
    finger = null
    cancel()
  }
  function delta(e) {
    const step = { x: e.clientX - finger.x, y: e.clientY - finger.y, ms: e.timeStamp - finger.time, width: el.clientWidth }
    finger.x = e.clientX
    finger.y = e.clientY
    finger.time = e.timeStamp
    return step
  }
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    if (finger) { stop(); return }
    if (!e.isPrimary || !begin()) return
    finger = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, time: e.timeStamp }
    try { el.setPointerCapture(e.pointerId) } catch { stop() }
  }, options)
  el.addEventListener('pointermove', e => {
    if (e.pointerId === finger?.id) change('slide', delta(e))
  }, options)
  el.addEventListener('pointerup', e => {
    if (e.pointerId !== finger?.id) return
    const tap = Math.hypot(e.clientX-finger.startX, e.clientY-finger.startY) < 10
    const step = delta(e)
    finger = null
    const r = el.getBoundingClientRect()
    if (tap) finish('edge', { x: (e.clientX-r.left)/r.width, y: (e.clientY-r.top)/r.height })
    else finish('lift', step)
  }, options)
  for (const kind of ['pointercancel', 'lostpointercapture'])
    el.addEventListener(kind, e => { if (e.pointerId === finger?.id) stop() }, options)
  window.addEventListener('blur', stop, options)
  document.addEventListener('visibilitychange', stop, options)
  return () => { stop(); events.abort() }
}
