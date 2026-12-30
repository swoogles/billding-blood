// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Lists). Remove each part when it does.
import { start, props } from './start.js'

// A seed for the ids this visit makes (list.client.Opened, whose schema is 1), new each time, as web/outbox.js makes one.
const island = document.getElementById('list')
island.dataset.bwProps = props(1, crypto.randomUUID())

start({ app: 'list', name: 'Lists', worker: '/next/sw.js', cache: 'list-next' })

// The shopping heads-up: this browser's push subscription, told to the server, as web/apps/list/app.js does it. Subscribing has to
// come straight from the tap, so it's done here and the island hears how it went through its hidden field "heard". It's made through
// the canvas page's worker (web/sw.js), which is the one that shows the heads-up.
document.addEventListener('click', async e => {
  const on = e.target.closest?.('[data-heads-up]')?.dataset.headsUp
  if (!on) return
  let status = 400, body = ''
  try {
    const registration = window.PushManager && await navigator.serviceWorker?.getRegistration('/')
    if (!registration) throw Error("This browser can't be told. Open Lists at its usual address once, or on an iPhone add it to the Home Screen and open it from there.")
    const answer = on === 'on' ? await subscribe(registration.pushManager) : await unsubscribe(registration.pushManager)
    status = answer.status
    body = await answer.text()
  } catch (err) {
    body = err.name === 'NotAllowedError' ? 'Notifications are turned off for Lists in this browser.' : String(err.message || err)
  }
  const field = island.querySelector('input[name=heard]')
  field.value = JSON.stringify({ status, body })
  field.dispatchEvent(new Event('input', { bubbles: true }))
})

async function subscribe(push) {
  const key = await fetch('/api/push/key')
  if (!key.ok) throw Error(await key.text())
  const sub = await push.subscribe({ userVisibleOnly: true, applicationServerKey: await key.json() })
  return fetch('/api/push', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })
}

async function unsubscribe(push) {
  await (await push.getSubscription())?.unsubscribe()
  return fetch('/api/push', { method: 'DELETE' })
}
