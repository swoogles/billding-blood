// The label and units belong to the app. Only the fill changes width; the track
// stays still horizontally, including when a second update retargets a transition.
export function progress(bar, label, done, total) {
  const track = bar.querySelector('[role=progressbar]')
  const fill = track.firstElementChild
  const fraction = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0
  const percent = fraction * 100
  const previous = Number(track.getAttribute('aria-valuenow'))
  const advanced = !bar.hidden && label && percent > previous
  bar.hidden = !label
  if (bar.firstElementChild.textContent !== label) bar.firstElementChild.textContent = label
  track.setAttribute('aria-valuenow', percent)
  track.setAttribute('aria-valuetext', label)
  fill.style.transform = `scaleX(${fraction})`
  bar.classList.toggle('almost', fraction >= .75)
  bar.classList.toggle('complete', fraction === 1)
  if (previous !== percent) track.getAnimations().forEach(a => a.cancel())
  const mode = document.documentElement.dataset.motion
  if (!advanced || mode === 'Minimal' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const lift = (mode === 'Playful' ? .32 : .16) * (.45 + fraction)
  track.animate([{ transform: 'scaleY(1)' }, { transform: `scaleY(${1 + lift})` }, { transform: 'scaleY(1)' }],
    { duration: fraction === 1 ? 540 : 340, easing: 'ease-out', delay: fraction === 1 ? 150 : 0 })
}
