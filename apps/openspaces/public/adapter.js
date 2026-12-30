// Browser capabilities outside blood-web: a page id and clock, live notices, scroll to the current sitting,
// and a single location fix only on request. No coordinates go into props, storage or the event cache.
import { start, props } from './start.js'
import { listen } from './live.js'

const island = document.getElementById('openspaces')
const controlled = () => navigator.serviceWorker?.controller?.scriptURL === new URL('/next/sw.js', location.href).href
island.dataset.bwProps = props(1, `${crypto.randomUUID()} ${new Date().toISOString()} ${controlled()}`)
function tell(value) {
  const input = island.querySelector('[name=heard]')
  if (!input) return
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.value = ''
}

const live = listen({ changed: () => tell('changed'), away: on => { if (on) tell('away') } })
let pending = false, schedule
new MutationObserver(() => {
  const field = island.querySelector('[name=heard]')
  live.to(field?.dataset.live || '')
  const current = island.querySelector('.schedule')
  if (!current) schedule = null
  else if (current !== schedule) {
    schedule = current
    current.querySelector('[data-now]')?.scrollIntoView()
  }
  if (!field?.hasAttribute('data-fix')) { pending = false; return }
  if (pending) return
  pending = true
  const failed = e => tell(e?.code === 1 ? 'Location permission denied. Allow it in browser settings to share.' : 'Could not find your location.')
  if (!navigator.geolocation) return failed()
  navigator.geolocation.getCurrentPosition(({ coords: { latitude, longitude, accuracy } }) => {
    if (document.visibilityState === 'hidden') return failed()
    tell(JSON.stringify({ latitude, longitude, accuracy }))
  }, failed, { maximumAge: 0, timeout: 15000, enableHighAccuracy: true })
}).observe(island, { subtree: true, childList: true, attributes: true })

addEventListener('pagehide', () => {
  if (island.querySelector('[data-sharing]')) fetch('/api/event/where', { method: 'DELETE', keepalive: true }).catch(() => {})
})
function refresh() {
  tell(`now ${new Date().toISOString()}`)
  tell('changed')
}
addEventListener('online', refresh)
navigator.serviceWorker?.addEventListener('controllerchange', () => { if (controlled()) tell('controlled') })
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
start({ app: 'openspaces', name: 'OpenSpaces', worker: '/next/sw.js', cache: 'openspaces-next', warnPending: true })
