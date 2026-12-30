// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Bus). Remove each part when it does.
import { start, props } from './start.js'
import { kept } from './outbox.js'

const island = document.getElementById('bus'), saved = kept('bus')

// 1. Trips stay on this device, under the canvas page's own keys (bus.kept.*), so a person's trips are the same on both pages.
//    What's kept opens the island (bus.client.Kept); then the island puts what to keep on #kept as data-<key>, and it's written
//    back. With it, what the Scala CB Buses left, gathered as web/apps/bus/app.js does. Remove when blood-web can keep things.
function scala() {
  try {
    if (saved.get('scala-done')) return ''
    if (saved.get('scala')) return saved.get('scala')
    const index = JSON.parse(localStorage.getItem('savedplans:index') ?? '[]')
    const plans = (Array.isArray(index) ? index : []).filter(id => typeof id === 'string').map(id => ({ id, raw: localStorage.getItem('savedplan:' + id) ?? '' }))
    const draft = localStorage.getItem('draft:v1') ?? '', current = localStorage.getItem('current:savedplanid') ?? ''
    if (!plans.length && !draft && !current) return ''
    return JSON.stringify({ plans, draft, current: current ? localStorage.getItem('savedplan:' + current) ?? '' : '' })
  } catch { return '' }
}
const now = new Date().toISOString()
island.dataset.bwProps = props(1, JSON.stringify({ now, scala: scala(), ...Object.fromEntries(['trip', 'saved', 'starred', 'recent'].map(k => [k, saved.get(k) ?? ''])) }))
new MutationObserver(() => {
  for (const { name, value } of document.getElementById('kept')?.attributes ?? []) {
    if (name.startsWith('data-') && saved.get(name.slice(5)) !== value) saved.set(name.slice(5), value)
  }
}).observe(island, { subtree: true, childList: true, attributes: true })

// 2. What the island hears through its one hidden field (bus.client.State.heard): the time, as the minute turns and just before
//    each press (blood-web leaves Env.now_ms unfilled); where the device is; and what sharing did.
const tell = text => {
  const port = document.querySelector('#kept input')
  if (!port) return
  port.value = text
  port.dispatchEvent(new Event('input', { bubbles: true }))
}
let minute = now.slice(0, 16)
const tick = () => {
  const at = new Date().toISOString()
  if (at.slice(0, 16) !== minute) { minute = at.slice(0, 16); tell(`now ${at}`) }
}
setInterval(tick, 5000)
for (const e of ['pointerdown', 'keydown', 'visibilitychange']) document.addEventListener(e, tick, true)

// 3. Nearest to me (data-locate), and sharing a trip (data-share, data-share-text) as web/page.js does: the share sheet, or else copied.
document.addEventListener('click', async e => {
  if (e.target.closest?.('[data-locate]')) {
    if (!navigator.geolocation) return tell('here 0')
    navigator.geolocation.getCurrentPosition(({ coords: { latitude, longitude, accuracy } }) => tell(`here ${JSON.stringify({ latitude, longitude, accuracy })}`),
      err => tell(`here ${err.code === err.PERMISSION_DENIED ? 403 : 0}`), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 })
  }
  const button = e.target.closest?.('[data-share], [data-share-text]')
  if (!button) return
  const url = button.dataset.share && new URL(button.dataset.share, location.href).href, text = button.dataset.shareText
  try {
    if (navigator.share) return await navigator.share(url ? { title: document.title, text, url } : { text })
  } catch (err) {
    if (err.name === 'AbortError') return
  }
  try {
    await navigator.clipboard.writeText(url || text)
    tell(url ? 'said Link copied' : 'said Copied')
  } catch {
    prompt(url ? 'Copy this link' : 'Copy this', url || text)
  }
})

start({ app: 'bus', name: 'CB Buses', worker: '/next/sw.js', cache: 'bus-next' })
