// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Help). Remove each part when it does.
// Nothing private is kept here: Help needs a connection, and this only passes things between the island and the browser.
import { start, props, teller, here } from './start.js'
import { kept } from './outbox.js'
import { sendFile } from './files.js'
import { chimes } from './chimes.js'
import { depths } from './depths.js'
import { standIn, paint, picture } from './pictures.js'

const island = document.getElementById('help'), keep = kept('help')
// How the browser and the server answered, each in the hidden field the island named for it.
const subscribed = teller(island, 'subscribed'), sent = teller(island, 'sent')

// Now, the time zone, and when this device's clock changes (help.client.Clock), as web/page.js tells canvas apps.
const offset = ms => -60 * new Date(ms).getTimezoneOffset(), month = 30 * 86_400_000, turns = [{ from: 0, offset: offset(0) }]
for (let at = 0, end = Date.now() + 24 * month; at < end; at += month) {
  if (offset(at) === offset(at + month)) continue
  let before = at, after = at + month
  while (after - before > 1000) { const mid = (before + after) / 2; if (offset(mid) === offset(at)) before = mid; else after = mid }
  turns.push({ from: Math.round(after / 1000), offset: offset(at + month) })
}
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
island.dataset.bwProps = props(1, JSON.stringify({ now: Date.now(), zone, turns, sound: keep.get('sound') !== 'off' }))

start({ app: 'help', name: 'Help', worker: '/next/sw.js', cache: 'help-next' })

// Check-ins are heard and move in 3D (help/depths.blood says how), once a tap lets the page make a sound; this device keeps whether, as
// the canvas page does (help.kept.sound, which signing out clears). A dialog that opens takes the focus.
const sound = chimes(), seen = new WeakSet()
// The canvas page's own moves (depths.js), between a picture of the page as it was tapped and one of the next screen. Without WebGL,
// or for someone who wants little motion, help.css moves it in instead (data-depths says which).
const layer = webgl() ? standIn() : null, moves = layer && depths(layer)
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
if (moves) island.dataset.depths = ''
let tapped = null
const tap = at => { sound.wake(); if (moves && !still()) tapped = { at, shot: picture() } }
island.addEventListener('pointerdown', e => tap({ clientX: e.clientX, clientY: e.clientY }), true)
addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') tap(null) }, true)
new MutationObserver(() => {
  const move = island.querySelector('[data-move]'), dialog = island.querySelector('dialog'), on = island.querySelector('[data-sound]')?.dataset.sound
  if (move && !seen.has(move)) {
    seen.add(move)
    const how = JSON.parse(move.dataset.move)
    sound.play(how.parts)
    if (tapped) go(how, tapped).catch(err => console.error(JSON.stringify({ stage: 'depth', detail: err.message })))
    tapped = null
  }
  if (dialog && !seen.has(dialog)) { seen.add(dialog); dialog.querySelector('[autofocus], input, select, textarea, a, button')?.focus() }
  if (on && on !== (keep.get('sound') ?? 'on')) keep.set('sound', on)
}).observe(island, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-sound'] })

// The island has drawn the next screen. The page as it was tapped covers it at once, until depths.js has that picture and one of this,
// and covers the page itself.
async function go(how, { at, shot }) {
  const before = await shot, cover = document.createElement('canvas')
  cover.dataset.unpictured = ''
  cover.setAttribute('aria-hidden', 'true')
  Object.assign(cover.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: 50, pointerEvents: 'none' })
  paint(cover, before)
  document.body.append(cover)
  try {
    paint(layer.firstChild, before)
    moves.grab(at)
    paint(layer.firstChild, await picture())
    const playing = moves.play(how)
    cover.remove()
    await playing
  } finally { cover.remove() }
}

function webgl() {
  const gl = document.createElement('canvas').getContext('webgl2')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return !!gl
}

// After the island has had the submit: being notified asks the browser straight from the tap, as it only asks then; a PDF goes a piece
// at a time (web/files.js), as on the canvas page.
document.addEventListener('submit', async e => {
  const form = e.target
  if (form.dataset.push && form.elements.second?.value === 'Notify this device') subscribed(await subscribe(form.dataset.push))
  else if (form.dataset.upload) sent(await upload(form))
})

// This page's own worker (web/blood-web/sw.js, which starts with web/parts/push.js) shows Help's "Have a moment?", so the subscription is
// made through it.
async function subscribe(key) {
  try {
    const registration = window.PushManager && await navigator.serviceWorker?.getRegistration(here('/next/'))
    if (!registration) throw Error('none')
    return { status: 200, body: (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })).endpoint }
  } catch (err) {
    return { status: 400, body: err.name === 'NotAllowedError' ? 'Notifications are turned off for Help. Turn them on in your settings, or choose only while Help is open.'
      // One subscription to a site: an admin's alerts have it, with another key.
      : err.name === 'InvalidStateError' ? 'This browser is notified of requests and breakages here. Turn that off from the account menu first.'
      : "Notifications aren't available here. On an iPhone, add Help to the Home Screen and open it from there." }
  }
}

async function upload(form) {
  const file = form.elements.pdf.files[0], most = Number(form.dataset.most)
  if (file.size > most) return { status: 400, body: `That's over ${Math.floor(most / (1 << 20))} MB.` }
  const soFar = done => { const bar = form.querySelector('progress'); if (bar) bar.value = done }
  const { status, body } = await sendFile(form.dataset.upload, file, {}, soFar, { tries: 1, giveUp: 60_000 })
  return { status, body }
}
