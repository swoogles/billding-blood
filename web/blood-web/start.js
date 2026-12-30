// What every blood-web app's page starts with, beside its island: the menu every app shares (web/menu.js, from /api/apps), and the
// worker that keeps it on the device (web/blood-web/sw.js). Signing out forgets what that worker kept and the changes it held, and the
// canvas page's own too.
import { menu } from './menu.js'
import { kept } from './outbox.js'

/** `app` is its id, `name` what it's called, `worker` where its sw.js is and `cache` the NAME the build gave that worker. */
export function start({ app, name, worker, cache }) {
  menu(app, name, { saved: kept(app), forget: () => Promise.all([caches.delete(`${cache}-data`), new Promise(done => { const r = indexedDB.deleteDatabase(`${cache}-outbox`); r.onsuccess = r.onerror = r.onblocked = done })]) })
  navigator.serviceWorker?.register(worker).catch(err => console.error(JSON.stringify({ stage: 'worker', detail: String(err) })))
}

/** `text` as an island's props: the schema blood-web checks first (8 bytes), then it as a str goes on the wire (its length as 4 bytes, then its letters). */
export function props(schema, text) {
  const letters = new TextEncoder().encode(text)
  const bytes = [...new Uint8Array(new BigUint64Array([BigInt(schema)]).buffer), ...new Uint8Array(new Uint32Array([letters.length]).buffer), ...letters]
  return bytes.map(b => b.toString(16).padStart(2, '0')).join('')
}
