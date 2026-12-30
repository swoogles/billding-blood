// Opening with no signal (sw.js), and new releases, by the Scala apps' rule. A release is fetched
// behind the one in use, and taken when the app has just been opened or come back to, before it's
// touched. One that arrives while someone is using the app waits as "Update" in the bar, which is always there: a tap
// looks for a release and takes it, and when the server's release is somehow not the one kept here, starts afresh.
const AWAY = 30_000 // out of sight this long, coming back is like opening it
const JUST = 15_000 // how long after opening it still counts as just opened
const BETWEEN = 30_000 // at most this often, a request that fails has us look for a release
const ONCE = 5 * 60_000 // and at most this often, the page updates itself because of one
const CAUGHT_UP = 'caught up at'

const log = (stage, err) => console.error(JSON.stringify({ stage, detail: String(err) }))
const button = document.getElementById('update')
const words = button?.querySelector('span')
// What the button says for a moment, then back to Update.
let saying = 0
function say(text, state = '') {
  clearTimeout(saying)
  words.textContent = text
  button.classList.toggle('checking', state === 'checking')
  if (state !== 'checking') saying = setTimeout(() => { words.textContent = 'Update'; button.classList.remove('checking') }, 2_500)
}
function offered(on) {
  button.classList.toggle('ready', on)
  button.setAttribute('aria-label', on ? 'Update now, a new release is ready' : 'Check for updates')
}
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
  offered(true)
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

// Looks for a release now, and waits for it to arrive. 'same' when this is the newest, 'failed' when it couldn't tell,
// else there's one to take. If what the server has isn't what's kept here, and nothing new installs, what's kept is
// thrown away so the reload starts from the server.
async function newest() {
  const until = (p, ms) => Promise.race([p, new Promise(go => setTimeout(go, ms))])
  try {
    if (reg) {
      await until(reg.update(), 15_000)
      const coming = reg.installing
      if (coming) await until(new Promise(go => coming.addEventListener('statechange', () => coming.state !== 'installing' && go())), 20_000)
      if (reg.waiting && navigator.serviceWorker.controller) { offered(true); return 'take' }
    }
    const text = await (await fetch('/sw.js', { cache: 'no-store', signal: AbortSignal.timeout(10_000) })).text()
    const version = text.match(/const VERSION = '([^']*)'/)?.[1]
    if (!version) return 'failed'
    const kept = await caches.keys()
    if (kept.includes(`release-${version}`) || !reg) return 'same'
    await reg.unregister()
    // Only this page's own, as sw.js: a blood-web app beside it on the same site keeps caches of its own.
    await Promise.all(kept.filter(k => k.startsWith('release-') || k.startsWith('billding-')).map(k => caches.delete(k)))
    behind = true
    return 'take'
  } catch (err) { log('update-check', err); return 'failed' }
}

// `mayLose()` says when a reload would lose something.
export function installed(mayLose) {
  busy = mayLose
  // On the home screen, asks for what's kept here to be spared when the device clears up.
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) navigator.storage?.persist?.().catch(() => {})
  const workers = navigator.serviceWorker
  // With nothing kept on the device, the page itself is the newest there is.
  button.onclick = () => location.reload()
  if (!workers) return
  button.onclick = async () => {
    if (button.classList.contains('checking')) return
    if (!behind && !reg?.waiting) {
      if (!navigator.onLine) { say('No signal'); return }
      say('Checking', 'checking')
      const fresh = await newest()
      if (fresh === 'same') { say('Up to date'); return }
      if (fresh === 'failed') { say('Try again'); return }
    }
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
