// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Sayings). Remove each part when it does.
import { start, props } from './start.js'
import { kept } from './outbox.js'
import { hold, sendPhotos, showPhotos } from './photos.js'

const island = document.getElementById('sayings'), saved = kept('sayings')

// 1. What the island opens with (sayings.client.Told): an id for this page's writes, now and when the clock changes (as web/page.js
//    tells canvas apps), and what this device remembers under the canvas page's keys: the name they sign with, whom they last quoted.
const offset = ms => -60 * new Date(ms).getTimezoneOffset(), month = 30 * 86_400_000, turns = [{ from: 0, offset: offset(0) }]
for (let at = 0, end = Date.now() + 24 * month; at < end; at += month) {
  if (offset(at) === offset(at + month)) continue
  let before = at, after = at + month
  while (after - before > 1000) { const mid = (before + after) / 2; if (offset(mid) === offset(at)) before = mid; else after = mid }
  turns.push({ from: Math.round(after / 1000), offset: offset(at + month) })
}
const kids = Object.keys(localStorage).filter(k => k.startsWith('sayings.kept.kid ')).map(k => ({ family: k.slice(17), kid: localStorage.getItem(k) }))
island.dataset.bwProps = props(1, JSON.stringify({ seed: crypto.randomUUID(), now: Date.now(), turns, name: saved.get('name') ?? '', kids }))

start({ app: 'sayings', name: 'Sayings', worker: '/next/sw.js', cache: 'sayings-next' })

// 2. The island puts what to keep on hidden [data-keep] parts, and asks for photos to go with a [data-send] part; how they went
//    comes back in its `sent` field. A form that opens takes the focus.
const tell = answer => {
  const field = island.querySelector('input[name=sent]')
  field.value = JSON.stringify(answer)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
// Only what the island changes is written, so signing out (which clears the keys) isn't undone by the page still showing them.
const sending = new Set(), seen = new WeakSet(), shown = new Map()
new MutationObserver(() => {
  for (const { dataset: { keep, value } } of island.querySelectorAll('[data-keep]')) {
    if (shown.get(keep) !== value && (shown.has(keep) || saved.get(keep) !== value)) saved.set(keep, value)
    shown.set(keep, value)
  }
  for (const e of island.querySelectorAll('[data-send]')) {
    const { send: key, held, path } = e.dataset
    if (sending.has(held)) continue
    sending.add(held)
    sendPhotos(held, path).then(({ status, body }) => tell({ key, status, body }))
  }
  const dialog = island.querySelector('dialog')
  if (dialog && !seen.has(dialog)) { seen.add(dialog); dialog.querySelector('textarea, input:not([type=hidden]), select')?.focus() }
}).observe(island, { childList: true, subtree: true, attributes: true })

// 3. Photos chosen are held here (web/photos.js) and named in the form's field; a form says when it was sent, since blood-web has no
//    clock; a photo button opens them over the page; Share passes a link on, or copies it.
island.addEventListener('change', e => { const to = e.target.dataset?.hold; if (to) e.target.form.elements[to].value = hold(e.target.files) })
document.addEventListener('submit', e => { const at = e.target.querySelector('[data-now]'); if (at) at.value = new Date().toISOString() }, true)
island.addEventListener('click', async e => {
  const b = e.target.closest('[data-photos], [data-share]')
  if (b?.dataset.photos) showPhotos(JSON.parse(b.dataset.photos))
  else if (b?.dataset.share) {
    try { await (navigator.share ? navigator.share({ text: b.dataset.shareText, url: b.dataset.share }) : navigator.clipboard.writeText(b.dataset.share)) }
    catch (err) { if (err.name !== 'AbortError') console.error(JSON.stringify({ stage: 'share', detail: String(err) })) }
  }
})
