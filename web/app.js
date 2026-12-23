// Learn your lines: reading aloud and pasting scripts, around what every app's page does.
import { begin, tell } from './page.js'

const SPOKEN = 5, PASTED = 6

let utterance = null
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
function hush() {
  utterance = null
  speechSynthesis.cancel()
}

const paste = document.getElementById('paste'), box = document.getElementById('paste-text')
paste.addEventListener('close', () => {
  if (paste.returnValue === 'save' && box.value.trim()) tell(PASTED, box.value)
})

begin({
  keys: { play: 'play', mine: 'mine', part: 'as', view: 'view', from: 'from', to: 'to' },
  ops: {
    speak: r => speak(r.body),
    hush,
    paste() { paste.returnValue = ''; paste.showModal() },
    // Until it's saved, a pasted script stays in the box to correct and try again.
    answered(r, answer) { if (r.key === 'saved' && answer.status === 200) box.value = '' },
  },
})
