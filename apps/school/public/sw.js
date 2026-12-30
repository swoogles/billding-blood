// Opens School with no signal: every file of one release, kept together, and the last lunches the server sent. build.mjs fills in the two values.
// A release is kept whole or not at all: if any file fails to come, this one is dropped and the last stays in charge.
// web/sw.js, on the same site, keeps caches of its own and leaves these alone.
const VERSION = 'BUILD', FILES = ['FILES']
const CACHE = `school-next-${VERSION}`, DATA = 'school-next-data', LUNCH = '/api/lunch'

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting(), e => caches.delete(CACHE).then(() => { throw e }))))

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('school-next-') && k !== CACHE && k !== DATA).map(k => caches.delete(k))))
    .then(() => self.clients.claim())))

// The lunches: what the server says is kept, and "?kept" answers with that alone (or nothing, 204), at once, without asking.
// Once the server says nobody is signed in, or that whoever is may not see it, nothing is kept.
// With no connection it says so as a gateway would, 504, which the page takes as no connection: a failed respondWith is a page error in Safari.
const lunch = async request => {
  const r = await fetch(request).catch(() => new Response(null, { status: 504 }))
  if (r.ok) await (await caches.open(DATA)).put(LUNCH, r.clone())
  else if (r.status === 401 || r.status === 403) await caches.delete(DATA)
  return r
}
const keptLunch = async () => (await caches.match(LUNCH, { cacheName: DATA })) ?? new Response(null, { status: 204 })

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (url.pathname === LUNCH) return e.respondWith(url.search === '?kept' ? keptLunch() : lunch(e.request))
  if (!FILES.includes(url.pathname)) return
  // What the address says after the ? is for the page.
  e.respondWith(caches.open(CACHE).then(c => c.match(url.pathname)).then(r => r ?? fetch(e.request)))
})
