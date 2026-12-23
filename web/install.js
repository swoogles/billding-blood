// Installing, opening with no signal (sw.js), and new versions. A new version is ready the next time
// the page is opened, or comes in while it's out of sight, unless `busy()`.
export function installed(busy) {
  // On the home screen, asks for what's kept here to be spared when the device clears up.
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) navigator.storage?.persist?.().catch(() => {})
  if (!('serviceWorker' in navigator)) return
  const had = navigator.serviceWorker.controller
  let newer = false
  navigator.serviceWorker.register('/sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {}) // no signal: next time
      else if (newer && !busy()) location.reload()
    })
  }).catch(err => console.error(JSON.stringify({ stage: 'service-worker', detail: String(err) })))
  navigator.serviceWorker.addEventListener('controllerchange', () => { newer = !!had })
}
