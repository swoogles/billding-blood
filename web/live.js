// Hears about changes to one list as they happen. The rules are the Scala apps': a phone that was
// locked or lost its signal can go on calling a dead connection open, so the server sends a beat
// every 10 seconds, and a connection that goes quiet is replaced without waiting for it to say so.
const SILENCE = 25_000 // two beats missed
const STALE = 12_000 // one beat missed: not worth waiting to find out when the page is shown again
const AWAY = 3_000 // not connected this long is worth saying
const HIDDEN = 60_000 // out of sight this long, stop listening
const UNUSED = 30 * 60_000 // on screen but untouched this long, stop too, so the database can sleep

// `changed` runs when the list may be different; `away(on)` when changes may be missing, or no longer.
export function listen({ changed, away }) {
  let path = '', source = null, heard = 0, wait = 1000, retry = 0, awayTimer = 0, hiddenAt = 0, used = Date.now()

  const letGo = () => { source?.close(); source = null; clearTimeout(retry) }
  const wanted = () => path && !(hiddenAt && Date.now() - hiddenAt > HIDDEN) && Date.now() - used < UNUSED
  const lost = () => { if (!awayTimer) awayTimer = setTimeout(() => away(true), AWAY) }
  const back = () => { clearTimeout(awayTimer); awayTimer = 0; away(false) }

  function open() {
    letGo()
    if (!wanted()) return
    heard = Date.now()
    const mine = source = new EventSource(path)
    const on = (name, f) => mine.addEventListener(name, () => { if (source === mine) { heard = Date.now(); f?.() } })
    on('open', () => { wait = 1000; back() })
    on('beat')
    on('changed', changed)
    mine.onerror = () => {
      if (source !== mine) return
      letGo()
      lost()
      retry = setTimeout(open, wait)
      wait = Math.min(wait * 2, 30_000)
    }
  }
  const replace = () => { lost(); open() }
  const check = limit => { if (source && document.visibilityState === 'visible' && Date.now() - heard > limit) replace() }

  setInterval(() => {
    if (source && !wanted()) { letGo(); back() }
    check(SILENCE)
  }, 5_000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { hiddenAt = Date.now(); return }
    hiddenAt = 0
    used = Date.now()
    if (!path) return
    if (source) check(STALE)
    else { wait = 1000; open() }
  })
  addEventListener('online', () => { if (path) { wait = 1000; replace() } })
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => {
    const rested = Date.now() - used >= UNUSED
    used = Date.now()
    if (rested && !source) open()
  }, true)

  return {
    // Listens to another path, or to nothing when it's ''.
    to(next) {
      if (next === path) return
      path = next
      back()
      wait = 1000
      open()
    },
    connected: () => source?.readyState === EventSource.OPEN,
  }
}
