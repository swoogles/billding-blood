// Keeps the screen on, as while cooking. The browser lets go whenever the page is hidden, so it's asked
// again each time the page is back.
const wanted = new Set()
let lock = null

async function hold() {
  if (!wanted.size || lock || !navigator.wakeLock || document.visibilityState !== 'visible') return
  try {
    const got = await navigator.wakeLock.request('screen')
    if (!wanted.size) { got.release(); return }
    lock = got
    lock.addEventListener('release', () => { if (lock === got) lock = null })
  } catch (err) {
    // A phone saving its battery says no.
    console.warn(JSON.stringify({ stage: 'awake', detail: String(err) }))
  }
}
document.addEventListener('visibilitychange', hold)

// For as long as any `why` wants it.
export function awake(on, why = 'app') {
  if (on) wanted.add(why); else wanted.delete(why)
  if (wanted.size) hold()
  else { lock?.release(); lock = null }
}
