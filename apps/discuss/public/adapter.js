// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Discuss). Remove each part when it does.
// The island orders (data-orders, each numbered and done once) and hears back through its hidden field (discuss.client Msg.Heard).
import { start, props, teller } from './start.js'
import { kept } from './outbox.js'
import { tapes } from './tape.js'
import { listen } from './live.js'
import { sendStraight, keptFile, fetchWhole, forgetFiles } from './files.js'

const island = document.getElementById('discuss'), saved = kept('distributeddiscussion')

// 1. When this device's clock changes, for when each turn was sent (discuss.client.Clock).
const offset = ms => -60 * new Date(ms).getTimezoneOffset(), month = 30 * 86_400_000, turns = [{ from: 0, offset: offset(0) }]
for (let at = 0, end = Date.now() + 24 * month; at < end; at += month) {
  if (offset(at) === offset(at + month)) continue
  let before = at, after = at + month
  while (after - before > 1000) { const mid = (before + after) / 2; if (offset(mid) === offset(at)) before = mid; else after = mid }
  turns.push({ from: Math.round(after / 1000), offset: offset(at + month) })
}
island.dataset.bwProps = props(1, JSON.stringify({ turns }))

const tell = teller(island)

// 2. The microphone (web/tape.js), hearing of changes (web/live.js), and sending a recording straight to the bucket (web/files.js),
//    as the canvas page does them. What was seen is kept under the canvas page's own keys, so both pages share it.
let recorded = ''
const tape = tapes({ said: now => { recorded = now.file; tell(`tape ${JSON.stringify(now)}`) } })
const live = listen({ changed: () => tell('changed'), away: on => tell(on ? 'away' : 'back') })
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
// Use the canvas player's keys and versions. Only a complete recording is playable offline.
async function recording(src, signal) {
  if (src.startsWith('tape ')) return tape.file(src.slice(5))
  const url = new URL(src, location.href)
  const parts = url.pathname.split('/')
  const key = `discuss-${parts.at(-1) === 'episode' ? parts.at(-2) : parts.at(-1)}`
  const version = url.searchParams.get('v')
  const kept = await keptFile(key)
  if (signal.aborted || leaving) return
  if (kept?.version === version) return kept.blob
  // How much has come, beside what was pressed, as the canvas page says it (discuss.client Fetched).
  const fetching = (got, done = false) => { if (!signal.aborted) tell(`fetching ${JSON.stringify({ src, got, done })}`) }
  fetching(0)
  const { blob } = await fetchWhole({ key, version, path: src }, fetching, signal)
  fetching(100, true)
  // With no connection, an older copy here plays, as on the canvas page (web/sound.js).
  return blob ?? kept?.blob
}
let done = 0, own = '', request, leaving = false
function stop() {
  request?.abort()
  if (own) URL.revokeObjectURL(own)
  own = ''
}
new MutationObserver(() => {
  for (const o of JSON.parse(island.querySelector('[data-orders]')?.dataset.orders ?? '[]')) if (o.n > done) { done = o.n; orders[o.what]?.(o) }
  const audio = island.querySelector('audio'), src = audio?.dataset.src ?? ''
  if (!audio || leaving) { stop(); return }
  if (audio.given === src) return
  audio.given = src
  audio.onerror = null
  stop()
  audio.pause()
  audio.removeAttribute('src')
  if (!src) return
  request = new AbortController()
  const { signal } = request
  // A recording made here is on the device, signal or not.
  const failed = () => { if (!signal.aborted) tell(`sound ${navigator.onLine || src.startsWith('tape ') ? 'failed' : 'away'}`) }
  recording(src, signal).then(file => {
    if (signal.aborted) return
    if (!file) return failed()
    audio.onerror = failed
    audio.src = own = URL.createObjectURL(file)
    if ('autoplay' in audio.dataset) audio.play().catch(() => {})
  }, failed)
}).observe(island, { subtree: true, childList: true, attributes: true })

// 4. Sharing the invite (data-share, data-share-text) as every page does: the share sheet, or else copied.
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

start({ app: 'distributeddiscussion', name: 'DistributedDiscussion', worker: '/next/sw.js', cache: 'discuss-next',
  forgetFiles() { leaving = true; stop(); return forgetFiles() },
})
