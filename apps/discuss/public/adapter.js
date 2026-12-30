// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Discuss). Remove each part when it does.
// The island orders (data-orders, each numbered and done once) and hears back through its hidden field (discuss.client Msg.Heard).
import { start, props } from './start.js'
import { kept } from './outbox.js'
import { tapes } from './tape.js'
import { listen } from './live.js'
import { sendStraight } from './files.js'

const island = document.getElementById('discuss'), saved = kept('distributeddiscussion')

// 1. When this device's clock changes, for when each turn was sent (discuss.client.Clock), as web/page.js tells canvas apps.
const offset = ms => -60 * new Date(ms).getTimezoneOffset(), month = 30 * 86_400_000, turns = [{ from: 0, offset: offset(0) }]
for (let at = 0, end = Date.now() + 24 * month; at < end; at += month) {
  if (offset(at) === offset(at + month)) continue
  let before = at, after = at + month
  while (after - before > 1000) { const mid = (before + after) / 2; if (offset(mid) === offset(at)) before = mid; else after = mid }
  turns.push({ from: Math.round(after / 1000), offset: offset(at + month) })
}
island.dataset.bwProps = props(1, JSON.stringify({ turns }))

const tell = text => {
  const field = island.querySelector('input[name=heard]')
  if (!field) return
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

// 2. The microphone (web/tape.js), hearing of changes (web/live.js), and sending a recording straight to the bucket (web/files.js),
//    as the canvas page does them. What was seen is kept under the canvas page's own keys, so both pages share it.
let recorded = ''
const tape = tapes({ said: now => { recorded = now.file; tell(`tape ${JSON.stringify(now)}`) } })
const live = listen({ changed: () => tell('changed'), away: () => {} })
const orders = {
  recall: o => { const body = saved.get(o.path); tell(`kept ${JSON.stringify({ key: o.path, status: body === null ? 404 : 200, body: body ?? '' })}`) },
  keep: o => saved.set(o.path, o.body),
  listen: o => live.to(o.path),
  tape: o => o.path === 'start' ? tape.start(Number(o.body)) : tape[o.path](),
  send: async o => {
    const file = tape.file(recorded)
    tell(`sent ${JSON.stringify(file ? await sendStraight(o.path, file, JSON.parse(o.body)) : { status: 400, body: 'There is nothing recorded to send.' })}`)
  },
}

// 3. The player: its source is data-src ("tape <name>" for the recording on this page), played at once when it was pressed for.
let done = 0, own = ''
new MutationObserver(() => {
  for (const o of JSON.parse(island.querySelector('[data-orders]')?.dataset.orders ?? '[]')) if (o.n > done) { done = o.n; orders[o.what]?.(o) }
  const audio = island.querySelector('audio'), src = audio?.dataset.src ?? ''
  if (!audio || audio.given === src) return
  audio.given = src
  audio.onerror = null
  if (own) URL.revokeObjectURL(own)
  own = ''
  if (!src) { audio.pause(); audio.removeAttribute('src'); return }
  const file = src.startsWith('tape ') && tape.file(src.slice(5))
  audio.src = file ? own = URL.createObjectURL(file) : src
  audio.onerror = () => tell(`sound ${navigator.onLine ? 'failed' : 'away'}`)
  if ('autoplay' in audio.dataset) audio.play().catch(() => {})
}).observe(island, { subtree: true, childList: true, attributes: true })

// 4. Sharing the invite (data-share, data-share-text) as web/page.js does: the share sheet, or else copied.
document.addEventListener('click', async e => {
  const button = e.target.closest?.('[data-share]')
  if (!button) return
  const url = button.dataset.share, text = button.dataset.shareText
  try {
    if (navigator.share) return await navigator.share({ title: document.title, text, url })
  } catch (err) {
    if (err.name === 'AbortError') return
  }
  try {
    await navigator.clipboard.writeText(url)
    tell('said Link copied')
  } catch {
    tell('said Copy the invite link above.')
  }
})

start({ app: 'distributeddiscussion', name: 'DistributedDiscussion', worker: '/next/sw.js', cache: 'discuss-next' })
