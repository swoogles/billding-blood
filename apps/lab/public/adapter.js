// What blood-web has no command for yet, and so is written by hand. Remove each part when it does.
import { start, props, teller } from './start.js'
import { kept } from './outbox.js'

const island = document.getElementById('lab'), saved = kept('lab')

// 1. Which runner this device is (lab.client.State.here), kept on it. tools/lab-runner.command opens the page with ?this=<runner>
//    on the machine it just started a runner on; the page says so from then on, and the address loses it.
const asked = new URLSearchParams(location.search).get('this')
if (asked !== null) {
  saved.set('here', /^[a-z][a-z0-9-]{0,39}$/.test(asked) ? asked : '')
  const url = new URL(location.href)
  url.searchParams.delete('this')
  history.replaceState(history.state, '', url)
}
// A Mac, where the runner's commands are pasted: an iPad says Macintosh too, but it's touched.
const mac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2
// How far the reader's clock is ahead of UTC, in seconds, too (lab.client.Opened, schema 2).
island.dataset.bwProps = props(2, JSON.stringify({ offset: -new Date().getTimezoneOffset() * 60, here: saved.get('here') ?? '', mac }))
new MutationObserver(() => {
  const here = document.getElementById('here')?.dataset.here
  if (here !== undefined && (saved.get('here') ?? '') !== here) saved.set('here', here)
}).observe(island, { subtree: true, childList: true, attributes: true })

// 2. A button with data-copy copies it, and the page hears "copied <it>" to say so; or else it's shown to copy.
const tell = teller(island, 'port')
document.addEventListener('click', async e => {
  const button = e.target.closest?.('[data-copy]')
  if (!button) return
  try {
    await navigator.clipboard.writeText(button.dataset.copy)
    tell(`copied ${button.dataset.copy}`)
  } catch {
    prompt('Copy this', button.dataset.copy)
  }
})

start({ app: 'lab', name: 'Lab', worker: '/next/sw.js', cache: 'lab-next' })
