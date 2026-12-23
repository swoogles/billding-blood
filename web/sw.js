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
const CACHE = `release-${VERSION}`

// Any file missing leaves the last version in place. The page says when to take over (install.js),
// unless it's from before pages could: those kept theirs as billding-.
const keepAll = () => caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
self.addEventListener('install', e => e.waitUntil(
  keepAll()
    .then(() => caches.keys())
    .then(all => all.some(k => k.startsWith('billding-')) && self.skipWaiting())))
self.addEventListener('message', e => { if (e.data === 'ACTIVATE_UPDATE') self.skipWaiting() })

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())))

// Safari can throw the files away and leave this running, so a missing one means keeping them all again.
let again = null
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return
  // What the address says after the ? is for the page.
  e.respondWith(caches.open(CACHE).then(c => c.match(url.pathname)).then(r => {
    if (r) return r
    again ??= keepAll().catch(() => {}).finally(() => { again = null }) // no signal: the next time
    e.waitUntil(again)
    return fetch(e.request)
  }))
})
