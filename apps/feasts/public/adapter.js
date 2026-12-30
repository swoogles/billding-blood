// Browser services shared with the canvas page. Blood chooses what to send and what to show.
import { start, props } from './start.js'
import { kept } from './outbox.js'
import { listen } from './live.js'
import { timers } from './timers.js'
import { awake } from './awake.js'
import { hold, sendToRead } from './photos.js'

const island = document.getElementById('feasts'), saved = kept('feasts')
let cooking = []
try { cooking = JSON.parse(saved.get('cooking') || '[]') } catch {}
const lists = new URL('/?list=groceries', location.origin)
lists.hostname = lists.hostname.replace(/^feasts\./, 'list.')
island.dataset.bwProps = props(1, JSON.stringify({ seed: crypto.randomUUID(), cooking, lists: lists.href }))
start({ app: 'feasts', name: 'Family Feasts', worker: '/next/sw.js', cache: 'feasts-next', warnPending: true })

const bridge = () => island.querySelector('input[name=bridge]')
function tell(key, { status = 0, body = '' } = {}) {
  const field = bridge()
  if (!field) return
  field.value = JSON.stringify({ key, status, body })
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
const live = listen({ changed: () => tell('changed'), away: on => { if (on) tell('away') } })
const clocks = timers(document.getElementById('timers'), {
  saved, changed: all => tell('timers', { body: JSON.stringify(all.map(t => t.key)) }),
})
let started = false, last, timer, sent, dialog
new MutationObserver(() => {
  const data = bridge()?.dataset
  live.to(data?.live || '')
  if (!data) return
  if (!started) { started = true; clocks.begin() }
  if (last !== data.cooking) saved.set('cooking', last = data.cooking)
  awake(data.awake === 'true')
  if (data.timer && timer !== data.timer) {
    const { key, label, seconds } = JSON.parse(data.timer)
    clocks.add(key, label, seconds)
  }
  timer = data.timer
  if (data.photos && sent !== data.photos) {
    sent = data.photos
    sendToRead(sent, '/api/recipe-photos', Number(data.max), () => {})
      .then(answer => tell('read', answer), () => tell('read'))
  }
  const opened = island.querySelector('dialog')
  if (opened && opened !== dialog) opened.querySelector('input:not([type=hidden]), textarea, button')?.focus()
  dialog = opened
}).observe(island, { subtree: true, attributes: true, childList: true })

document.addEventListener('submit', e => {
  const files = e.target.querySelector('[type=file]')?.files
  if (files) e.target.elements.held.value = hold(files)
}, true)
island.addEventListener('click', async e => {
  const path = e.target.closest('[data-share]')?.dataset.share
  if (!path) return
  const url = new URL(path, location.origin).href
  try { await (navigator.share ? navigator.share({ url }) : navigator.clipboard.writeText(url)) }
  catch (err) { if (err.name !== 'AbortError') window.prompt('Copy this link', url) }
})
document.addEventListener('keydown', e => {
  if (dialog) {
    if (e.key === 'Escape') island.querySelector('.scrim')?.click()
    return
  }
  if (bridge()?.dataset.awake !== 'true' || e.metaKey || e.altKey || e.ctrlKey) return
  const name = { ArrowRight: 'Next', ArrowLeft: 'Back' }[e.key]
  if (name) [...island.querySelectorAll('.actions button')].find(b => b.textContent === name)?.click()
})
