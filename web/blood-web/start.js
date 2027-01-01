// What every blood-web app's page starts with, beside its island: the menu every app shares (web/menu.js, from /api/apps), and the
// worker that keeps it on the device (web/blood-web/sw.js). Signing out forgets what that worker kept and the changes it held.
import { menu } from './menu.js'
import { kept } from './outbox.js'

const EVERY = 60_000 // how often an open page asks for a new release
const STUCK = 3 * 60_000 // behind the server this long, the worker is dropped and the page comes from the server
const AGAIN = 10 * 60_000 // and at most this often, so a release that can't run doesn't reload it over and over

// Where this is the app's main page (tools/main_page.mjs), it's at / while its files stay in /next/: what it was built to call
// /next/index.html is / now, and its worker is the one at /. Addresses the island goes to are taken there too.
const moved = new URL(import.meta.url).pathname.startsWith('/next/') && !location.pathname.startsWith('/next/')
const MOVED = { '/next/': '/', '/next/index.html': '/', '/next/sw.js': '/sw.js' }
/** `address` as this page is reached now: itself unless the page has moved to /. */
export function here(address) {
  const url = new URL(address, location.href), to = moved && url.origin === location.origin && MOVED[url.pathname]
  return to ? to + url.search + url.hash : address
}
if (moved) {
  const [push, replace] = [history.pushState.bind(history), history.replaceState.bind(history)]
  const now = () => location.pathname + location.search + location.hash
  history.replaceState = (state, title, url) => replace(state, title, url == null ? url : here(String(url)))
  // A link to where it is already, by its old address, adds nothing to go back through.
  history.pushState = (state, title, url) => url != null && here(String(url)) === now() ? replace(state, title, now()) : push(state, title, url == null ? url : here(String(url)))
}

// Another app is a tap away, so coming back from one finds this one as it was left, in this tab. It's kept as it changes: Safari
// loses what's written while a page is closing.
const LEFT = 'left at', keepPlace = () => sessionStorage.setItem(LEFT, location.search)
for (const way of ['pushState', 'replaceState']) {
  const was = history[way].bind(history)
  history[way] = (...args) => { was(...args); keepPlace() }
}
addEventListener('popstate', keepPlace)

/** How a page's JS tells its island something: the island draws a hidden field named `name` (`v.field` in a hidden part) and hears
 *  each value filled in, text as it is and anything else as JSON. The field is found each time: the island can replace it or close
 *  its form while a device request is in flight. */
export const teller = (island, name = 'heard') => value => {
  const field = island.querySelector(`input[name=${name}]`)
  if (!field) return
  field.value = typeof value === 'string' ? value : JSON.stringify(value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

/** `app` is its id, `name` what it's called, `worker` where its sw.js is and `cache` the NAME the build gave that worker. */
export function start({ app, name, worker: built, cache, warnPending = false, forgetFiles, display }) {
  const worker = here(built)
  const beforeLogout = warnPending ? async () => {
    if (!navigator.onLine) { alert("You're offline. Connect to sign out."); return false }
    const n = await pending(`${cache}-outbox`)
    return !n || confirm(`${n} ${n === 1 ? "change hasn't" : "changes haven't"} been saved yet. Sign out and lose ${n === 1 ? 'it' : 'them'}?`)
  } : undefined
  // When this device got the release it's on, and last looked for a newer one. Each release's files are in a cache named by
  // its version (sw.js), and it's in the menu so anyone can see they're getting updates.
  const GOT = `${cache}-release`, LOOKED = `${cache}-looked`
  const seen = () => { try { return { got: JSON.parse(localStorage.getItem(GOT))?.at ?? 0, looked: Number(localStorage.getItem(LOOKED)) || 0 } } catch { return { got: 0, looked: 0 } } }
  async function noteRelease() {
    const version = (await caches.keys()).find(k => k.startsWith(`${cache}-`) && k !== `${cache}-data`)
    if (!version) return
    let had = null
    try { had = JSON.parse(localStorage.getItem(GOT)) } catch {}
    if (had?.version !== version) localStorage.setItem(GOT, JSON.stringify({ version, at: Date.now() }))
  }
  const release = {
    seen,
    // Whether a newer release is on its way: the page reopens onto it once it has all come.
    async look() {
      if (!reg) return false
      try { await reg.update() } catch { return false }
      localStorage.setItem(LOOKED, String(Date.now()))
      return !!(reg.installing || reg.waiting)
    },
  }
  const bar = menu(app, name, { saved: kept(app), beforeLogout, display, release, forget: () => Promise.all([
    forgetFiles?.(),
    caches.delete(`${cache}-data`),
    new Promise(done => { const r = indexedDB.deleteDatabase(`${cache}-outbox`); r.onsuccess = r.onerror = r.onblocked = done }),
  ]) })
  const left = sessionStorage.getItem(LEFT)
  // An island already open hears of it as of Back (blood-web's routes); one not open yet reads it from the address.
  if (left && !location.search && bar.fromAnotherApp()) { history.replaceState(null, '', left); dispatchEvent(new PopStateEvent('popstate')) }
  keepPlace()
  const sw = navigator.serviceWorker
  // A new release takes over as soon as all of it has come (sw.js), and an open page reloads onto it at once, whatever is going on:
  // everyone is on the newest code as soon as it can run, and writes wait in the worker's queue. A first install, including a
  // handoff from an earlier worker, isn't a new release. The worker sends on any page that doesn't reload, and `sure()` below
  // catches a release the worker never brings.
  const ours = new URL(worker, location.href).href
  let was = sw?.controller?.scriptURL
  sw?.addEventListener('controllerchange', () => {
    const now = sw.controller?.scriptURL
    if (was !== ours || now !== ours) { was = now; return }
    location.reload()
  })
  // A link with data-app goes to that path in another of these apps, at the address the bar has for it, through its sign-in.
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[data-app]')
    if (!a) return
    e.preventDefault()
    e.stopPropagation()
    const there = bar.address(a.dataset.app, a.getAttribute('href'))
    if (there) location.assign(there)
    else alert("You haven't been let into that app.")
  }, true)
  // Looking again when the page is shown again, or the connection is back: blood-web has no event for either, so an island that wants
  // to puts a hidden button in a [data-look] part, and it's pressed.
  // Those are also when to ask for a new release, and every minute while the page is in sight.
  let reg = null, looking = null
  const lookForRelease = () => looking ??= (async () => {
    // A worker the server has that won't even start is still behind: sure() finds out either way. With no signal, it learns nothing.
    if (await reg?.update().then(() => true, () => false)) localStorage.setItem(LOOKED, String(Date.now()))
    await sure()
  })().catch(err => console.error(JSON.stringify({ stage: 'release', detail: String(err) }))).finally(() => { looking = null })
  // Whatever the worker does, the page ends up on the server's release. Its worker says which it is; with no worker in charge (none
  // allowed, or not yet) the page came from the server, as the release the server had then. One that stays behind STUCK, though its
  // worker has been asked for the new one, never got all of it (a file that won't come, no room): the page starts afresh from the
  // server, without the worker, and registers the new one. The worker's queue and kept answers stay.
  const BEHIND = `${cache}-behind`, AFRESH = `${cache}-afresh`
  let loaded = null
  async function sure() {
    const said = await fetch(worker, { cache: 'no-store', signal: AbortSignal.timeout(15_000) }).then(r => r.ok ? r.text() : '', () => '') // no signal: next time
    const theirs = /const VERSION = '([^']*)'/.exec(said)?.[1]
    if (!theirs) return
    const running = sw?.controller && await new Promise(told => {
      const line = new MessageChannel()
      line.port1.onmessage = e => told(e.data)
      sw.controller.postMessage('version', [line.port2])
      setTimeout(() => told(null), 2_000) // a worker from before it could say
    })
    if (!sw?.controller) loaded ??= theirs
    const mine = running ?? loaded
    let behind = null
    try { behind = JSON.parse(localStorage.getItem(BEHIND)) } catch {}
    if (!mine || mine === theirs) { localStorage.removeItem(BEHIND); return }
    if (behind?.theirs !== theirs) localStorage.setItem(BEHIND, JSON.stringify(behind = { theirs, since: Date.now() }))
    if (!sw?.controller) { location.reload(); return }
    if (Date.now() - behind.since < STUCK || Date.now() - (Number(localStorage.getItem(AFRESH)) || 0) < AGAIN) return
    localStorage.setItem(AFRESH, String(Date.now()))
    await (reg ?? await sw.getRegistration())?.unregister()
    await Promise.all((await caches.keys()).filter(k => k.startsWith(`${cache}-`) && k !== `${cache}-data`).map(k => caches.delete(k)))
    location.reload()
  }
  const look = () => {
    if (document.visibilityState !== 'visible') return
    for (const b of document.querySelectorAll('[data-look] button')) b.click()
    lookForRelease()
  }
  document.addEventListener('visibilitychange', look)
  addEventListener('online', look)
  // Back from the browser's back-forward cache, which may not say it's visible again.
  addEventListener('pageshow', e => { if (e.persisted) look() })
  setInterval(() => { if (document.visibilityState === 'visible') lookForRelease() }, EVERY)
  ;(sw ? sw.register(worker, { updateViaCache: 'none' }) : Promise.resolve(null))
    .then(r => { reg = r }, err => console.error(JSON.stringify({ stage: 'worker', detail: String(err) }))).finally(lookForRelease)
  // Once the worker has the release's files.
  sw?.ready.then(noteRelease).catch(() => {})
}

/**
 * Brings across what the canvas page (gone since 2026-12-31) left on a device that last opened it, so the app keeps its offline copy
 * and its waiting changes (BLOOD_WEB_TASKS.md, C3). Call it from the adapter before the island opens, and open the island when it's done:
 *   carry({ app: 'bloodwins', cache: 'bloodwins-next', kept: { race: '/api/stars' } }).then(() => import('./blood-boot.js'))
 * `kept` names each canvas copy (`<app>.kept.<key>`, web/outbox.js) and the KEPT path whose answer it is: it goes into the worker's
 * NAME-data as that answer, unless this page kept one of its own already. Only those keys go; the rest of `<app>.kept.*` (the menu's,
 * the display's) is this page's too. `queued` brings the canvas outbox (`<app>.outbox`) into the worker's queue, each change under its
 * canvas id as x-op, sent when the worker next sends. Give it only where every path the canvas page queues is QUEUED here and
 * the new page uses the same API. `mend(key, body, outbox)` may change a copy before it goes in, given the canvas outbox's changes, so
 * one that will be sent shows as made (TRMNL's settings); it gives back the body.
 * Each canvas key goes once its copy is safely in, so carrying again is harmless. A change is never in both queues for long: under the
 * canvas outbox's lock (which a canvas tab sends under), it's added unless the queue has its id, and the outbox key goes when that's
 * written. A change a canvas tab adds meanwhile waits for the next visit. Only a browser dying in that instant, with the worker sending the change meanwhile, would find it again. Anything that
 * fails leaves the canvas keys for the next visit, and still resolves.
 */
export async function carry({ app, cache, kept = {}, queued = false, mend = (_key, body) => body }) {
  try {
    const copies = Object.entries(kept).filter(([key]) => localStorage.getItem(`${app}.kept.${key}`) !== null)
    if (copies.length) {
      const data = await caches.open(`${cache}-data`), outbox = JSON.parse(localStorage.getItem(`${app}.outbox`) ?? '[]')
      for (const [key, path] of copies) {
        const body = localStorage.getItem(`${app}.kept.${key}`)
        if (body !== null && !await data.match(path)) await data.put(path, new Response(mend(key, body, outbox), { headers: { 'content-type': 'application/json' } }))
        localStorage.removeItem(`${app}.kept.${key}`)
      }
    }
    const place = `${app}.outbox`
    if (queued && localStorage.getItem(place) !== null) await (navigator.locks ? navigator.locks.request(place, () => enqueue(place, cache)) : enqueue(place, cache))
  } catch (err) { console.error(JSON.stringify({ stage: `${app}-carry`, detail: String(err) })) }
}

// The canvas outbox's changes, into the worker's queue (web/blood-web/sw.js, whose `open` makes the same stores) in one go.
async function enqueue(place, cache) {
  const all = JSON.parse(localStorage.getItem(place) ?? '[]')
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open(`${cache}-outbox`, 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true }); r.result.createObjectStore('refused', { autoIncrement: true }) }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
  await new Promise((ok, no) => {
    const t = db.transaction('queue', 'readwrite'), queue = t.objectStore('queue'), have = queue.getAll()
    have.onsuccess = () => {
      const ops = new Set(have.result.map(w => w.op))
      for (const w of all) {
        const op = /^[A-Za-z0-9_-]{1,64}$/.test(w.id ?? '') ? w.id : crypto.randomUUID()
        if (!ops.has(op)) queue.add({ op, method: w.method, path: w.path, body: w.body ?? '', at: w.at || new Date().toISOString() })
      }
    }
    // A canvas tab may have added one meanwhile: it stays for the next visit.
    t.oncomplete = () => {
      db.close()
      const carried = new Set(all.map(w => w.id)), left = JSON.parse(localStorage.getItem(place) ?? '[]').filter(w => !carried.has(w.id))
      if (left.length) localStorage.setItem(place, JSON.stringify(left))
      else localStorage.removeItem(place)
      ok()
    }
    t.onerror = () => { db.close(); no(t.error) }
  })
}

// Count without asking ?queued, which consumes refusals and tries to send the queue.
function pending(name) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(name)
    r.onupgradeneeded = () => { r.transaction.abort(); resolve(0) }
    r.onerror = () => reject(r.error)
    r.onsuccess = () => {
      const db = r.result
      try {
        const count = db.transaction('queue').objectStore('queue').count()
        count.onsuccess = () => resolve(count.result)
        count.onerror = () => reject(count.error)
      } catch (e) { reject(e) } finally { db.close() }
    }
  })
}

/** `text` as an island's props: the schema blood-web checks first (8 bytes), then it as a str goes on the wire (its length as 4 bytes, then its letters). */
export function props(schema, text) {
  const letters = new TextEncoder().encode(text)
  const bytes = [...new Uint8Array(new BigUint64Array([BigInt(schema)]).buffer), ...new Uint8Array(new Uint32Array([letters.length]).buffer), ...letters]
  return bytes.map(b => b.toString(16).padStart(2, '0')).join('')
}
