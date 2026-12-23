// Someone is asking to be let in. The message is empty, so the words are here (server/alerts.blood).
self.addEventListener('push', e => e.waitUntil(
  self.registration.showNotification('Someone is asking to get in', { body: 'See who, and how they know you.', tag: 'asking', icon: '/icon-192.png' })))
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(self.clients.openWindow('/auth/admin'))
})

// Opens an app with no signal: keeps the page and its files on the device, all from one build.
// build.sh fills in the two values. Everything else (the API, signing in) goes to the network.
const VERSION = 'BUILD', FILES = ['FILES']
const CACHE = `billding-${VERSION}`

// Any file missing leaves the last version in place.
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting())))

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('billding-') && k !== CACHE).map(k => caches.delete(k))))))

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return
  // What the address says after the ? is for the page.
  e.respondWith(caches.open(CACHE).then(c => c.match(url.pathname)).then(r => r ?? fetch(e.request)))
})
