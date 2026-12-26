// Help, with check-ins that move in 3D and are heard: depths.js and chimes.js, as help/depths.blood says.
import { begin, tell } from '/page.js'
import { depths } from './depths.js'
import { chimes } from './chimes.js'

// Being notified of the daily check-in: this browser's push subscription, made with Help's own key, whose address the page
// then sends with the time. The notification only says "Have a moment?" (server/trouble.blood, web/sw.js).
async function subscribe(r) {
  const { key } = JSON.parse(r.body)
  let status = 200, body = ''
  try {
    const registration = window.PushManager && await navigator.serviceWorker?.getRegistration()
    if (!registration) throw Error('none')
    body = (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })).endpoint
  } catch (err) {
    status = 400
    body = err.name === 'NotAllowedError' ? 'Notifications are turned off for Help. Turn them on in your settings, or choose only while Help is open.'
      // One subscription to a site: an admin's alerts have it, with another key.
      : err.name === 'InvalidStateError' ? 'This browser is notified of requests and breakages here. Turn that off from the account menu first.'
      : "Notifications aren't available here. On an iPhone, add Help to the Home Screen and open it from there."
  }
  tell(3, JSON.stringify({ key: 'subscribed', status, body }))
}

const surface = document.getElementById('surface')
const moves = depths(surface), sound = chimes()
// The page just before a tap is what the move starts from, and a tap is what lets a phone make a sound.
surface.addEventListener('pointerdown', e => { sound.wake(); moves.grab(e) }, true)
addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { sound.wake(); moves.grab(null) } }, true)

begin({
  app: 'help', accent: 'lagoon',
  keys: { lab: 'lab' },
  ops: {
    subscribe,
    depth(r) {
      const move = JSON.parse(r.body)
      sound.play(move.parts)
      moves.play(move).catch(err => console.error(JSON.stringify({ stage: 'depth', detail: err.message })))
    },
  },
})
