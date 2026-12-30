// Someone is asking to be let in, a page broke, Hali found something fun, or it's time for Help's check-in. The message is empty, so this asks what it was (server/trouble.blood).
// Something has to be shown either way, or the browser stops letting messages in.
self.addEventListener('push', e => e.waitUntil(
  fetch('/api/alerts', { signal: AbortSignal.timeout(10_000) })
    .then(r => r.ok ? r.json() : Promise.reject(Error(`HTTP ${r.status}`)))
    .catch(err => {
      console.error(JSON.stringify({ stage: 'push-news', detail: String(err) }))
      // Help is only ever told of its daily check-in.
      return self.location.hostname.startsWith('help.') ? { title: 'Help', body: 'Have a moment?', tag: 'daily', url: '/' }
        : { title: 'Your apps need a look', body: 'Someone is asking to get in, or a page broke.', tag: 'news' }
    })
    .then(({ title, body, tag, url }) => self.registration.showNotification(title, { body, tag, icon: '/icon-192.png', data: { url } }))))
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(self.clients.openWindow(e.notification.data?.url || '/auth/admin'))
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

// Only its own: a blood-web app beside this one on the same site keeps caches of its own (apps/school/public/sw.js).
const ours = k => k.startsWith('release-') || k.startsWith('billding-')
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => ours(k) && k !== CACHE).map(k => caches.delete(k))))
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
