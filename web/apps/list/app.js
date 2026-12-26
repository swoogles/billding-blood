import { begin, tell } from '/page.js'

// The shopping heads-up: this browser's push subscription, told to the server (which keeps one address for each person). It's signed
// by a key the Lists server makes once, so a subscription made here also works for the Scala app, and the other way round.
async function headsUp(r) {
  const { on } = JSON.parse(r.body)
  let status = 0, body = ''
  try {
    const registration = window.PushManager && await navigator.serviceWorker?.getRegistration()
    if (!registration) throw Error("This browser can't be told. On an iPhone, add Lists to the Home Screen and open it from there.")
    const push = registration.pushManager
    if (on) {
      const key = await fetch('/api/push/key')
      if (!key.ok) throw Error(await key.text())
      // Before anything else that waits: a browser only asks right after a tap.
      const sub = await push.subscribe({ userVisibleOnly: true, applicationServerKey: await key.json() })
      const answer = await fetch('/api/push', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })
      status = answer.status
      body = await answer.text()
    } else {
      const sub = await push.getSubscription()
      await sub?.unsubscribe()
      const answer = await fetch('/api/push', { method: 'DELETE' })
      status = answer.status
      body = await answer.text()
    }
  } catch (err) {
    status = 400
    body = err.name === 'NotAllowedError' ? 'Notifications are turned off for Lists in this browser.' : String(err.message || err)
  }
  tell(3, JSON.stringify({ key: on ? 'siri on' : 'siri off-push', status, body }))
}

begin({ app: 'list', accent: 'clover', keys: { list: 'list' }, theme: 'pop', layouts: ['Scan', 'Aisle'], ops: { 'heads-up': headsUp } })
