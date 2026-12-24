// Help, and in its lab (?lab=1) check-ins that move in 3D and are heard: depths.js and chimes.js, as help/depths.blood says.
import { begin } from '/page.js'
import { depths } from './depths.js'
import { chimes } from './chimes.js'

const surface = document.getElementById('surface')
const moves = depths(surface), sound = chimes()
const lab = new URLSearchParams(location.search).has('lab')
if (lab) {
  // The page just before a tap is what the move starts from, and a tap is what lets a phone make a sound.
  surface.addEventListener('pointerdown', e => { sound.wake(); moves.grab(e) }, true)
  addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { sound.wake(); moves.grab(null) } }, true)
}

begin({
  app: 'help', accent: 'lagoon',
  keys: { lab: 'lab' },
  ops: {
    depth(r) {
      const move = JSON.parse(r.body)
      sound.play(move.parts)
      moves.play(move).catch(err => console.error(JSON.stringify({ stage: 'depth', detail: err.message })))
    },
  },
})
