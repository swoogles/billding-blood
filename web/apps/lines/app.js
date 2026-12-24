// Learn your lines: reading aloud, around what every app's page does.
import { begin, tell } from '/page.js'

const SPOKEN = 5

let utterance = null
function hush() {
  utterance = null
  speechSynthesis.cancel()
}
function speak(text) {
  hush()
  const u = utterance = new SpeechSynthesisUtterance(text)
  const done = e => {
    if (utterance !== u) return
    utterance = null
    if (e.type === 'error') console.error(JSON.stringify({ stage: 'speak', detail: e.error }))
    tell(SPOKEN, '')
  }
  u.onend = done
  u.onerror = done
  speechSynthesis.speak(u)
}

begin({
  app: 'lines', accent: 'gold',
  keys: { play: 'play', mine: 'mine', part: 'as', view: 'view', from: 'from', to: 'to' },
  ops: { speak: r => speak(r.body), hush },
  // Reloading would lose someone's place in their part.
  busy: () => new URLSearchParams(location.search).has('as'),
})
