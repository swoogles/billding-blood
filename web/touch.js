// Scrolling goes straight to the module's list, whole points at a time: `scrolled(points)`.
// Blood's page host has no touch scrolling. Once a finger moves, `cancel` the press it began and
// scroll instead, carrying on a little after it lifts.
export function scrolling(surface, { scrolled, cancel }) {
  let owed = 0
  function scroll(down) {
    owed += down
    const whole = Math.trunc(owed)
    if (whole) { owed -= whole; scrolled(whole) }
  }
  surface.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    e.stopPropagation()
    scroll(e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? innerHeight : 1))
  }, { capture: true, passive: false })

  let finger = null, glide = 0
  surface.addEventListener('pointerdown', e => {
    cancelAnimationFrame(glide)
    finger = e.pointerType === 'touch' && e.isPrimary ? { y: e.clientY, at: e.timeStamp, speed: 0, moving: false } : null
  }, true)
  surface.addEventListener('pointermove', e => {
    if (!finger || !e.isPrimary) return
    const dy = e.clientY - finger.y
    if (!finger.moving && Math.abs(dy) < 8) return
    e.stopPropagation()
    if (!finger.moving) { finger.moving = true; cancel() }
    finger.speed = dy / Math.max(1, e.timeStamp - finger.at)
    finger.y = e.clientY
    finger.at = e.timeStamp
    scroll(-dy)
  }, true)
  surface.addEventListener('pointerup', e => {
    if (!finger?.moving) { finger = null; return }
    let speed = e.timeStamp - finger.at < 60 ? finger.speed : 0, last = performance.now()
    finger = null
    const step = now => {
      const dt = Math.min(now - last, 40)
      last = now
      speed *= Math.exp(-dt / 325)
      if (Math.abs(speed) < 0.03) return
      scroll(-speed * dt)
      glide = requestAnimationFrame(step)
    }
    glide = requestAnimationFrame(step)
  }, true)
}
