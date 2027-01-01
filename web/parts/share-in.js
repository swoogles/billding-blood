// Files from the share sheet, for an app with `"share": "files"` (its manifest's share_target posts them to share-in, beside its page):
// kept on the device as they came, until the page has sent them (web/photos.js, sharedIn and sharedDone), and the page opened at
// `?shared=1` to offer them. Both workers have it: the canvas page's (web/sw.js) and a blood-web page's (web/blood-web/sw.js), so it
// works at whichever is the app's main page, and at a blood-web page's own /next/ too. It answers before either looks at anything else.
// Refused, not kept, when one is over the app's cap or the device has too little room to keep them: the page is opened at
// `?shared=0&why=big` or `why=room` (`failed` when it couldn't be kept at all), which says why (apps/vault/client). Nothing is left
// kept by a refusal. The cap is the app's `shareMost` in its app.json, put in for SHARE_MOST by tools/site.mjs and tools/blood_web.mjs.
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
// Keeps `files` for the page to offer, or forgets what was kept (no files).
const putShared = async files => {
  const db = await openShared()
  await new Promise((done, failed) => {
    const t = db.transaction('files', 'readwrite')
    if (files) t.objectStore('files').put(files, 'in')
    else t.objectStore('files').delete('in')
    t.oncomplete = done
    t.onerror = () => failed(t.error)
  })
  db.close()
}
const keepShared = async request => {
  const files = (await request.formData()).getAll('media').filter(f => f instanceof File && f.size > 0)
  const bytes = files.reduce((n, f) => n + f.size, 0)
  let why = ''
  if (files.some(f => f.size > SHARE_MOST)) why = 'big'
  else if (!await roomFor(bytes)) why = 'room'
  if (why) {
    await putShared(null) // what was offered before goes too, so nothing is left kept
    return Response.redirect(new URL(`?shared=0&why=${why}`, self.registration.scope).href, 303)
  }
  await putShared(files)
  return Response.redirect(new URL('?shared=1', self.registration.scope).href, 303)
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'POST' || url.origin !== location.origin || url.pathname !== shareIn()) return
  e.respondWith(keepShared(e.request).catch(() => Response.redirect(new URL('?shared=0&why=failed', self.registration.scope).href, 303)))
})
