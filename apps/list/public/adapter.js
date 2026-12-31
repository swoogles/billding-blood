// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Lists). Remove each part when it does.
import { start, props, teller, carry, here } from './start.js'
import { display } from './display.js'
import { kept } from './outbox.js'

// A seed for the ids this visit makes (list.client.Opened, whose schema is 1), new each time, as web/outbox.js makes one.
const island = document.getElementById('list')
island.dataset.bwProps = props(1, crypto.randomUUID())

// The menu may read a saved preference before the island mounts.
const tell = teller(island), moves = teller(island, 'motion')
const motion = () => moves(document.documentElement.dataset.motion || 'Gentle')
const mounted = new MutationObserver(() => {
  if (!island.querySelector('input[name=motion]')) return
  mounted.disconnect()
  motion()
})
mounted.observe(island, { childList: true, subtree: true })
start({ app: 'list', name: 'Lists', worker: '/next/sw.js', cache: 'list-next', warnPending: true,
  display: display(kept('list'), null, null, motion) })
// What the canvas page last drew of all the lists and of each one, its own changes in it (`list.kept.lists`, `list.kept.view <id>`),
// is the answer kept here for /api/lists and /api/lists/<id>. Its waiting changes come into the worker's queue under their own ids:
// it queues only under paths QUEUED here, with the same bodies, and the server does each op once however often it's sent
// (BLOOD_WEB_PLAN.md, L1). Its suggestions (`known <id>`) stay: this page asks the server for those. Then the island opens.
const views = Object.keys(localStorage).filter(k => k.startsWith('list.kept.view ')).map(k => k.slice('list.kept.'.length))
carry({ app: 'list', cache: 'list-next', queued: true,
  kept: Object.fromEntries([['lists', '/api/lists'], ...views.map(key => [key, `/api/lists/${key.slice('view '.length)}`])]) })
  .then(() => import('./blood-boot.js'))

// The shopping heads-up: this browser's push subscription, told to the server, as web/apps/list/app.js does it. Subscribing has to
// come straight from the tap, so it's done here and the island hears how it went through its hidden field "heard". It's made through
// this page's own worker (web/blood-web/sw.js, which starts with web/parts/push.js), which shows the heads-up.
document.addEventListener('click', async e => {
  const on = e.target.closest?.('[data-heads-up]')?.dataset.headsUp
  if (!on) return
  let status = 400, body = ''
  try {
    const registration = window.PushManager && await navigator.serviceWorker?.getRegistration(here('/next/'))
    if (!registration) throw Error("This browser can't be told. On an iPhone, add Lists to the Home Screen and open it from there.")
    const answer = on === 'on' ? await subscribe(registration.pushManager) : await unsubscribe(registration.pushManager)
    status = answer.status
    body = await answer.text()
  } catch (err) {
    body = err.name === 'NotAllowedError' ? 'Notifications are turned off for Lists in this browser.' : String(err.message || err)
  }
  tell({ status, body })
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
