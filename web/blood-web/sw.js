// The worker every blood-web app shares (tools/blood_web.mjs fills in the four values): it opens the app with no signal.
// A release is every file of one build, kept whole or not at all: if any fails to come, it's dropped and the last stays in charge.
// An app's KEPT reads are API paths whose last good answer is kept too, under NAME-data. "?kept" answers with that alone (or nothing,
// 204), at once, without asking; a 401 or 403 forgets it; with no connection it says so as a gateway would, 504, since a failed
// respondWith is a page error in Safari. Signing out deletes NAME-data (web/blood-web/start.js). web/sw.js, on the same site, keeps caches
// of its own and leaves these alone.
const VERSION = 'BUILD', FILES = ['FILES'], NAME = 'NAME', KEPT = ['KEPT']
const CACHE = `${NAME}-${VERSION}`, DATA = `${NAME}-data`

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting(), e => caches.delete(CACHE).then(() => { throw e }))))

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => k.startsWith(`${NAME}-`) && k !== CACHE && k !== DATA).map(k => caches.delete(k))))
    .then(() => self.clients.claim())))

const fresh = async (request, path) => {
  const r = await fetch(request).catch(() => new Response(null, { status: 504 }))
  if (r.ok) await (await caches.open(DATA)).put(path, r.clone())
  else if (r.status === 401 || r.status === 403) await caches.delete(DATA)
  return r
}
const kept = async path => (await caches.match(path, { cacheName: DATA })) ?? new Response(null, { status: 204 })

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (KEPT.includes(url.pathname)) return e.respondWith(url.search === '?kept' ? kept(url.pathname) : fresh(e.request, url.pathname))
  if (!FILES.includes(url.pathname)) return
  // What the address says after the ? is for the page.
  e.respondWith(caches.open(CACHE).then(c => c.match(url.pathname)).then(r => r ?? fetch(e.request)))
})
