// Opening with no signal (sw.js), and new releases, for the pages that aren't blood-web ones (Home, Physics, Traffic's highway). A
// release is fetched behind the one in use, and the page reloads onto it as soon as all of it has come, waiting only while something
// would be lost (`busy`: a benchmark or a timed run). It looks for one when opened, shown again, back online, when a request fails, and
// every minute while in sight. If the server's release is somehow not the one kept here for STUCK, what's kept is thrown away and the
// page starts afresh from the server. The "Update" button in the bar looks now.
const EVERY = 60_000 // how often an open page asks for a new release
const STUCK = 3 * 60_000 // behind the server this long, the worker is dropped and the page comes from the server
const AGAIN = 10 * 60_000 // and at most this often, so a release that can't run doesn't reload it over and over
const BETWEEN = 30_000 // at most this often, a request that fails has us look for a release
const BEHIND = 'release behind since', AFRESH = 'release afresh at'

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
let reg = null, busy = () => false, applying = false
// Another tab took the release, or what's kept was thrown away: this one is still the old code, with nothing left waiting.
let behind = false
let lookedAt = 0, retry = 0

function take() {
  if (applying) return
  applying = true
  if (behind || !reg?.waiting) { location.reload(); return }
  reg.waiting.postMessage('ACTIVATE_UPDATE')
  // The new release taking over reloads the page sooner, except when Chrome now and then leaves it waiting. A reload
  // lets it in.
  setTimeout(() => location.reload(), 3_000)
}

// A release is ready: taken now, or as soon as nothing would be lost.
function ready() {
  clearTimeout(retry)
  // The first visit's own release isn't an update.
  if (applying || !(behind || reg?.waiting && navigator.serviceWorker.controller)) return
  offered(true)
  if (busy()) retry = setTimeout(ready, 1_000)
  else take()
}

// Looks for a release now, and waits for it to arrive. 'same' when this is the newest, 'failed' when it couldn't tell,
// else there's one to take. If what the server has isn't what's kept here, and nothing new installs, then with `now` (or once
// that has lasted STUCK) what's kept is thrown away so the reload starts from the server.
async function newest(now = false) {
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
    if (kept.includes(`release-${version}`) || !reg) { localStorage.removeItem(BEHIND); return 'same' }
    const since = JSON.parse(localStorage.getItem(BEHIND) ?? 'null')
    if (since?.version !== version) localStorage.setItem(BEHIND, JSON.stringify({ version, at: Date.now() }))
    const stuck = since?.version === version && Date.now() - since.at >= STUCK && Date.now() - (Number(localStorage.getItem(AFRESH)) || 0) >= AGAIN
    if (!now && !stuck) return 'same'
    localStorage.setItem(AFRESH, String(Date.now()))
    await reg.unregister()
    // Only this page's own, as sw.js: a blood-web app beside it on the same site keeps caches of its own.
    await Promise.all(kept.filter(k => k.startsWith('release-') || k.startsWith('billding-')).map(k => caches.delete(k)))
    behind = true
    return 'take'
  } catch (err) { log('update-check', err); return 'failed' }
}

// Looks for a release, and takes it.
let looking = null
const look = () => {
  if (!reg || applying || !navigator.onLine) return
  lookedAt = Date.now()
  looking ??= newest().then(found => { if (found === 'take') ready() }).finally(() => { looking = null })
}

// Every answer from here, whatever asked for it. Something here didn't work: if there's a newer release than this page, that's
// probably why.
const asked = window.fetch
window.fetch = async (...args) => {
  const r = await asked(...args)
  if (!r.ok && r.status !== 401 && new URL(r.url, location.href).origin === location.origin && Date.now() - lookedAt >= BETWEEN) look()
  return r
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
      const fresh = await newest(true)
      if (fresh === 'same') { say('Up to date'); return }
      if (fresh === 'failed') { say('Try again'); return }
    }
    if (!busy() || confirm("Update now? You'll lose your place, and anything you haven't saved.")) take()
  }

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
    look()
  }).catch(err => log('service-worker', err))
  const shown = () => { if (document.visibilityState === 'visible') look() }
  document.addEventListener('visibilitychange', shown)
  addEventListener('online', shown)
  addEventListener('pageshow', e => { if (e.persisted) shown() })
  setInterval(shown, EVERY)
}
