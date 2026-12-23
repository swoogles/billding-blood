// Opening with no signal (sw.js), and new releases, by the Scala apps' rule. A release is fetched
// behind the one in use, and taken when the app has just been opened or come back to, before it's
// touched. One that arrives while someone is using the app waits as "Update" in the bar.
const AWAY = 30_000 // out of sight this long, coming back is like opening it
const JUST = 15_000 // how long after opening it still counts as just opened
const BETWEEN = 30_000 // at most this often, a request that fails has us look for a release
const ONCE = 5 * 60_000 // and at most this often, the page updates itself because of one
const CAUGHT_UP = 'caught up at'

const log = (stage, err) => console.error(JSON.stringify({ stage, detail: String(err) }))
const button = document.getElementById('update')
let reg = null, busy = () => false, applying = false, wanted = false
// Another tab took the release: this one is still the old code, with nothing left waiting.
let behind = false
let openedAt = Date.now(), hiddenAt = 0, touchedAt = 0, lookedAt = 0, retry = 0

const typing = () => !!document.activeElement?.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=button], [type=submit])')
const justOpened = () => touchedAt < openedAt && Date.now() - openedAt < JUST

// Usually, a busy page is only loading something.
async function settled() { for (let i = 0; i < 10 && busy(); i++) await new Promise(go => setTimeout(go, 150)) }

function take() {
  if (applying) return
  applying = true
  if (behind || !reg?.waiting) { location.reload(); return }
  reg.waiting.postMessage('ACTIVATE_UPDATE')
  // The new release taking over reloads the page sooner, except when Chrome now and then leaves it waiting. A reload
  // lets it in.
  setTimeout(() => location.reload(), 3_000)
}

// A release is ready: now, if nobody would notice, or when they say so.
function ready() {
  clearTimeout(retry)
  // The first visit's own release isn't an update.
  if (applying || !(behind || reg?.waiting && navigator.serviceWorker.controller)) return
  button.hidden = false
  if (wanted && !busy()) take()
  else if (justOpened()) {
    if (!busy() && !typing()) take()
    else retry = setTimeout(ready, 300) // still loading, most likely
  }
}

// Something here didn't work. If there's a newer release than this page, that's probably why.
export async function look() {
  if (!reg || Date.now() - lookedAt < BETWEEN) return
  lookedAt = Date.now()
  try { await reg.update() } catch { return } // no signal: nothing to learn
  if (!behind && !(reg.active && (reg.waiting || reg.installing))) return
  await settled()
  if (busy() || Date.now() - (sessionStorage.getItem(CAUGHT_UP) ?? 0) < ONCE) return
  sessionStorage.setItem(CAUGHT_UP, Date.now())
  wanted = true
  ready()
}

// Every answer from here, whatever asked for it.
const asked = window.fetch
window.fetch = async (...args) => {
  const r = await asked(...args)
  if (!r.ok && r.status !== 401 && new URL(r.url, location.href).origin === location.origin) look()
  return r
}

// `mayLose()` says when a reload would lose something.
export function installed(mayLose) {
  busy = mayLose
  // On the home screen, asks for what's kept here to be spared when the device clears up.
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) navigator.storage?.persist?.().catch(() => {})
  const workers = navigator.serviceWorker
  if (!workers) return
  button.onclick = async () => {
    await settled()
    if (!busy() || confirm("Update now? You'll lose your place, and anything you haven't saved.")) take()
  }
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { touchedAt = Date.now() }, true)

  let ours = workers.controller
  workers.addEventListener('controllerchange', () => {
    if (applying) { location.reload(); return }
    // The one that just let this page in can say so again.
    if (ours && workers.controller !== ours) { behind = true; ready() }
    ours = workers.controller
  })
  // The first one to be installed isn't an update, though Safari can say it's waiting after it has taken over.
  const watch = () => { if (reg.active) reg.installing?.addEventListener('statechange', ready) }
  workers.register('/sw.js', { updateViaCache: 'none' }).then(r => {
    reg = r
    reg.addEventListener('updatefound', watch)
    watch()
    ready()
  }).catch(err => log('service-worker', err))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
    if (!hiddenAt || Date.now() - hiddenAt < AWAY) return
    openedAt = Date.now()
    ready()
    reg?.update().catch(() => {}) // no signal: next time
  })
}
