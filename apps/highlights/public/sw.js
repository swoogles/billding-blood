// Opens Highlights with no signal: every file of one release, kept together. build.mjs fills in the two values.
// A release is kept whole or not at all: if any file fails to come, this one is dropped and the last stays in charge,
// to be tried again on the next visit with a signal. The page open now keeps what it has; the next one opened is the new release.
const VERSION = 'BUILD', FILES = ['FILES']
const CACHE = `highlights-${VERSION}`

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting(), e => caches.delete(CACHE).then(() => { throw e }))))

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return
  // What the address says after the ? is for the page.
  e.respondWith(caches.open(CACHE).then(c => c.match(url.pathname)).then(r => r ?? fetch(e.request)))
})
