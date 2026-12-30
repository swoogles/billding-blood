// Both workers receive empty pushes. Something has to be shown even if asking what happened fails.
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
