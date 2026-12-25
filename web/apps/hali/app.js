// Hali: every plan's own film, played over the whole page as it's scrolled (reel.js, with Blood in reel.wasm);
// everything else is the page every app has.
import { begin, tell } from '/page.js'
import { showReel, updateReel } from './reel.js'

const style = document.createElement('link')
style.rel = 'stylesheet'
style.href = new URL('./card.css', import.meta.url).href
document.head.append(style)

// Being told when something new is added: this browser's push subscription, which the admins' alerts share, so turning
// this off only tells the server, and leaves the subscription be.
async function watch(r) {
  const { key, on } = JSON.parse(r.body)
  let status = 0, body = ''
  try {
    const registration = window.PushManager && await navigator.serviceWorker?.getRegistration()
    if (!registration) throw Error("This browser can't be told. On an iPhone, add Hali to the Home Screen and open it from there.")
    const push = registration.pushManager
    const sub = on ? await push.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : await push.getSubscription()
    if (!sub) throw Error("This browser wasn't being told.")
    const answer = await fetch('/api/hali/watch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint, on }) })
    status = answer.status
    body = await answer.text()
  } catch (err) {
    status = 400
    body = err.name === 'NotAllowedError' ? 'Notifications are turned off for Hali in this browser.' : String(err.message || err)
  }
  tell(3, JSON.stringify({ key: 'watch', status, body }))
}

// A notification of something new links to it, by `?plan=`.
begin({ app: 'hali', theme: 'pop', accent: 'fuchsia', keys: { plan: 'plan' }, ops: { reel: r => showReel(JSON.parse(r.body)), 'reel-update': r => updateReel(JSON.parse(r.body)), watch } })
