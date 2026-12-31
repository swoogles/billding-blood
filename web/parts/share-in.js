// Files from the share sheet, for an app with `"share": "files"` (its manifest's share_target posts them to share-in, beside its page):
// kept on the device as they came, until the page has sent them (web/photos.js, sharedIn and sharedDone), and the page opened at
// `?shared=1` to offer them. Both workers have it: the canvas page's (web/sw.js) and a blood-web page's (web/blood-web/sw.js), so it
// works at whichever is the app's main page, and at a blood-web page's own /next/ too. It answers before either looks at anything else.
const shareIn = () => new URL('share-in', self.registration.scope).pathname
const keepShared = async request => {
  const files = (await request.formData()).getAll('media').filter(f => f instanceof File && f.size > 0)
  const db = await new Promise((done, failed) => {
    const open = indexedDB.open('shared-in', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onsuccess = () => done(open.result)
    open.onerror = () => failed(open.error)
  })
  await new Promise((done, failed) => {
    const t = db.transaction('files', 'readwrite')
    t.objectStore('files').put(files, 'in')
    t.oncomplete = done
    t.onerror = () => failed(t.error)
  })
  db.close()
  return Response.redirect(new URL('?shared=1', self.registration.scope).href, 303)
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'POST' || url.origin !== location.origin || url.pathname !== shareIn()) return
  e.respondWith(keepShared(e.request).catch(() => Response.redirect(new URL('?shared=0', self.registration.scope).href, 303)))
})
