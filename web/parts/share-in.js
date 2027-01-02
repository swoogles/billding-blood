// Files from the share sheet, for an app with `"share": "files"` (its manifest's share_target posts them to share-in, beside its page):
// kept on the device as they came, until the page has sent them (web/photos.js, sharedIn and sharedDone), and the page opened at
// `?shared=1` to offer them. Both workers have it: the canvas page's (web/sw.js) and a blood-web page's (web/blood-web/sw.js), so it
// works at whichever is the app's main page, and at a blood-web page's own /next/ too. It answers before either looks at anything else.
// Refused, not kept, when one is over the app's cap or the device has too little room to keep them: the page is opened at
// `?shared=0&why=big` or `why=room`. A file that came through empty (Chromium's form data does that past about 2.1 GB) is refused as
// `carry`: the share sheet can't carry it, but the app's own Add can. `failed` is when nothing could be kept at all. The page says why
// (apps/vault/client). Nothing is left kept by a refusal. The cap is the app's `shareMost` in its app.json, put in for SHARE_MOST by
// tools/site.mjs and tools/blood_web.mjs.
// While the share is read, `reading` in the same store holds { at, bytes }, bytes null when the size isn't known (Chromium gives the
// worker no Content-Length); the outcome is posted to /api/share-in for the server's log.
var SHARE_MOST = 'SHARE_MOST'
const ROOM = 512 * 2 ** 20 // what's kept back for everything else, once they're kept
const shareIn = () => new URL('share-in', self.registration.scope).pathname
const openShared = () => new Promise((done, failed) => {
  const open = indexedDB.open('shared-in', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('files')
  open.onsuccess = () => done(open.result)
  open.onerror = () => failed(open.error)
})
// Whether `bytes` more would leave ROOM free. Where the device doesn't say how much it has, they're kept as before.
const roomFor = async bytes => {
  try {
    const { quota, usage = 0 } = await navigator.storage.estimate()
    return !quota || quota - usage - bytes >= ROOM
  } catch { return true }
}
// Sets `value` under `key` in the shared store, or forgets `key` (no value).
const writeShared = async (key, value) => {
  const db = await openShared()
  await new Promise((done, failed) => {
    const t = db.transaction('files', 'readwrite')
    if (value) t.objectStore('files').put(value, key)
    else t.objectStore('files').delete(key)
    t.oncomplete = done
    t.onerror = () => failed(t.error)
  })
  db.close()
}
// Keeps `files` for the page to offer, or forgets what was kept (no files).
const putShared = files => writeShared('in', files)
// Holds `reading` ({ at, bytes }) while the share is read, until its outcome is known. The page finds one left behind (web/photos.js, lostShare).
const READING = 'reading'
// Reads the share and keeps it, or refuses it: gives what became of it, `kept`, `big`, `room`, `carry` or `failed`.
const keepFiles = async request => {
  const media = (await request.formData()).getAll('media'), files = media.filter(f => f instanceof File && f.size > 0)
  const bytes = files.reduce((n, f) => n + f.size, 0)
  let why = ''
  // Chromium's form data has come through empty for a file past about 2.1 GB (and the worker died at 19 GB): such a share is refused as `carry`, not kept without it.
  if (media.some(f => f instanceof File && f.name && f.size === 0)) why = 'carry'
  else if (files.some(f => f.size > SHARE_MOST)) why = 'big'
  else if (!await roomFor(bytes)) why = 'room'
  if (why) {
    await putShared(null) // what was offered before goes too, so nothing is left kept
    return why
  }
  await putShared(files)
  return 'kept'
}
// What became of a share, for the server's log (/api/share-in): the outcome, how big it was and how long it took. Nothing in it names a file.
const tellOutcome = (outcome, bytes, started) => fetch('/api/share-in', {
  method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ outcome, bytes, ms: Date.now() - started }),
}).catch(() => {})
const keepShared = async request => {
  // No Content-Length is no size (null), not an empty share: Chromium doesn't give the worker one.
  const started = Date.now(), length = request.headers.get('content-length'), bytes = length === null ? null : Number(length) || 0
  const outcome = await writeShared(READING, { at: started, bytes }).then(() => keepFiles(request)).catch(() => 'failed')
  await writeShared(READING, null).catch(() => {})
  tellOutcome(outcome, bytes ?? 0, started)
  return Response.redirect(new URL(outcome === 'kept' ? '?shared=1' : `?shared=0&why=${outcome}`, self.registration.scope).href, 303)
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'POST' || url.origin !== location.origin || url.pathname !== shareIn()) return
  e.respondWith(keepShared(e.request).catch(() => Response.redirect(new URL('?shared=0&why=failed', self.registration.scope).href, 303)))
})
