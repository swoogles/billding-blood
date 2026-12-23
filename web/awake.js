// Keeps the screen on, as while cooking. The browser lets go whenever the page is hidden, so it's asked
// again each time the page is back.
let wanted = false, lock = null

async function hold() {
  if (!wanted || lock || !navigator.wakeLock || document.visibilityState !== 'visible') return
  try {
    const got = await navigator.wakeLock.request('screen')
    if (!wanted) { got.release(); return }
    lock = got
    lock.addEventListener('release', () => { if (lock === got) lock = null })
  } catch (err) {
    // A phone saving its battery says no.
    console.warn(JSON.stringify({ stage: 'awake', detail: String(err) }))
  }
}
document.addEventListener('visibilitychange', hold)

export function awake(on) {
  wanted = on
  if (on) hold()
  else { lock?.release(); lock = null }
}
