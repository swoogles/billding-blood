// Opens an app with no signal: keeps the page and its files on the device, all from one build.
// build.sh fills in the two values. Everything else (the API, signing in) goes to the network.
const VERSION = 'BUILD', FILES = ['FILES']
const CACHE = `release-${VERSION}`

const ours = k => k.startsWith('release-') || k.startsWith('billding-')
// Back after a rollback (tools/switched.mjs), the new page's worker is the one here, and it deleted every release: this takes over at
// once, and the pages open go again, as this page.
let back = false

// Any file missing leaves the last version in place. The page says when to take over (install.js),
// unless it's from before pages could: those kept theirs as billding-.
const keepAll = () => caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
self.addEventListener('install', e => e.waitUntil(
  caches.keys().then(all => { back = !!self.registration.active && !all.some(k => k.startsWith('release-')) && all.some(k => !ours(k)) })
    .then(keepAll)
    .then(() => caches.keys())
    .then(all => (back || all.some(k => k.startsWith('billding-'))) && self.skipWaiting())))
self.addEventListener('message', e => { if (e.data === 'ACTIVATE_UPDATE') self.skipWaiting() })

// Not waited for: the page's request waits for this to be active.
const reopen = () => self.clients.matchAll({ type: 'window' }).then(open => open.forEach(c => c.navigate(c.url).catch(() => {})))
// Only its own: a blood-web app beside this one on the same site keeps caches of its own (web/blood-web/sw.js).
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => ours(k) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
    .then(() => { if (back) reopen() })))

// Files from the share sheet, for an app with `"share": "files"` (tools/site.mjs): kept on the device as they came, until
// the page has sent them (web/shared.js), and the page opened to say so.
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
  return Response.redirect('/?shared=1', 303)
}

// Safari can throw the files away and leave this running, so a missing one means keeping them all again.
let again = null
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname === '/share-in') {
    e.respondWith(keepShared(e.request).catch(() => Response.redirect('/?shared=0', 303)))
    return
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return
  // What the address says after the ? is for the page.
  e.respondWith(caches.open(CACHE).then(c => c.match(url.pathname)).then(r => {
    if (r) return r
    again ??= keepAll().catch(() => {}).finally(() => { again = null }) // no signal: the next time
    e.waitUntil(again)
    return fetch(e.request)
  }))
})
