// What every blood-web app's page starts with, beside its island: the menu every app shares (web/menu.js, from /api/apps), and the
// worker that keeps it on the device (web/blood-web/sw.js). Signing out forgets what that worker kept and the changes it held, and the
// canvas page's own too.
import { menu } from './menu.js'
import { kept } from './outbox.js'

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
export function start({ app, name, worker, cache, warnPending = false, forgetFiles, display }) {
  const beforeLogout = warnPending ? async () => {
    if (!navigator.onLine) { alert("You're offline. Connect to sign out."); return false }
    const n = await pending(`${cache}-outbox`)
    return !n || confirm(`${n} ${n === 1 ? "change hasn't" : "changes haven't"} been saved yet. Sign out and lose ${n === 1 ? 'it' : 'them'}?`)
  } : undefined
  const bar = menu(app, name, { saved: kept(app), beforeLogout, display, forget: () => Promise.all([
    forgetFiles?.(),
    caches.delete(`${cache}-data`),
    new Promise(done => { const r = indexedDB.deleteDatabase(`${cache}-outbox`); r.onsuccess = r.onerror = r.onblocked = done }),
  ]) })
  const sw = navigator.serviceWorker
  // Ignore first install, including a handoff from the canvas worker. An update is taken on reload.
  if (sw?.controller?.scriptURL === new URL(worker, location.href).href) {
    sw.addEventListener('controllerchange', () => {
      if (!sw.controller) return
      const update = document.createElement('button')
      update.type = 'button'
      update.textContent = 'Update'
      update.onclick = () => location.reload()
      document.getElementById('apps')?.prepend(update)
    }, { once: true })
  }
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
  const look = () => { if (document.visibilityState === 'visible') for (const b of document.querySelectorAll('[data-look] button')) b.click() }
  document.addEventListener('visibilitychange', look)
  addEventListener('online', look)
  navigator.serviceWorker?.register(worker).catch(err => console.error(JSON.stringify({ stage: 'worker', detail: String(err) })))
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
