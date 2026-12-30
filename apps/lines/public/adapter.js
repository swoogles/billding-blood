import { start } from './start.js'

start({ app: 'lines', name: 'Learn your lines', worker: '/next/sw.js', cache: 'lines-next' })

const island = document.getElementById('lines')
const field = () => island.querySelector('input[name=heard]')
function tell(text) {
  const input = field()
  if (!input) return
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
addEventListener('online', () => tell('online'))
addEventListener('offline', () => tell('offline'))
// First visit: the initial library request may have preceded the worker.
navigator.serviceWorker?.addEventListener('controllerchange', () => tell('visible'))
document.addEventListener('visibilitychange', () => { if (!document.hidden) tell('visible') })

// A speech may end after Stop, or after another one has started. Only the current one gets a reply.
let active
function hush() {
  if (!active) return
  active = null
  speechSynthesis.cancel()
}
function speak(text) {
  hush()
  if (!text) return
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return tell('error')
  const speech = active = new SpeechSynthesisUtterance(text)
  speech.onend = speech.onerror = event => {
    if (active !== speech) return
    active = null
    tell(event.type === 'end' ? 'done' : 'error')
  }
  speechSynthesis.speak(speech)
}
addEventListener('pagehide', hush)

// Let Blood choose the block and the words. A jump number distinguishes two identical cues.
let jump, speaking, forgotten
new MutationObserver(() => {
  const data = field()?.dataset
  if (!data) return
  if (data.forget && forgotten !== data.forget) {
    forgotten = data.forget
    const path = forgotten
    caches.open('lines-next-data').then(cache => cache.delete(path))
  }
  if (jump !== data.jump) {
    jump = data.jump
    document.getElementById(data.target)?.scrollIntoView({ block: 'start' })
  }
  const key = data.speak ? jump : ''
  if (key !== speaking) { speaking = key; speak(data.speak) }
}).observe(island, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-jump', 'data-speak', 'data-forget'] })
