// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, TRMNL). Remove each part when it does.
import { start, props, carry } from './start.js'

// How far the reader's clock is from UTC, and the time, in seconds, for when a display woke, and a seed no other page has, for naming
// its changes (trmnl.client.Opened, whose schema is 1).
const seed = Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
document.getElementById('trmnl').dataset.bwProps = props(1, `${-new Date().getTimezoneOffset() * 60} ${Math.floor(Date.now() / 1000)} ${seed}`)

// blood-web can't read a file: a photo picked for a message is made small here (at most 1200 px, a JPEG, as web/photos.js does) and
// put as base64 in the hidden field its input names, which goes with the form. Sending waits for it.
const ready = new WeakMap()
document.addEventListener('change', e => {
  const pick = e.target.closest?.('input[type=file][data-photo]')
  if (!pick) return
  const field = pick.form.elements[pick.dataset.photo], file = pick.files[0]
  field.value = ''
  if (file) ready.set(pick.form, small(file).then(b64 => { field.value = b64 }, err => console.error(JSON.stringify({ stage: 'photo-shrink', detail: String(err) }))))
})
document.addEventListener('submit', e => {
  const waiting = ready.get(e.target)
  if (!waiting) return
  e.preventDefault(); e.stopImmediatePropagation()
  ready.delete(e.target)
  // Not in this event's own turn: a form ignores being sent again while it's still saying it's sent.
  waiting.then(() => setTimeout(() => e.target.requestSubmit()))
}, true)
async function small(file, edge = 1200) {
  const img = new Image(), url = URL.createObjectURL(file)
  try {
    img.src = url
    await img.decode()
    const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight)), canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ink = canvas.getContext('2d')
    ink.fillStyle = '#fff'; ink.fillRect(0, 0, canvas.width, canvas.height); ink.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
  } finally { URL.revokeObjectURL(url) }
}

start({ app: 'trmnl', name: 'TRMNL', worker: '/next/sw.js', cache: 'trmnl-next', warnPending: true })
// What the canvas page kept (every answer is all of /api/state) and its waiting settings, the only change it lets wait: a PUT of all of
// them, safe to send again, which the worker queues too. The newest goes over the copy as the server lays it (its pin and message
// stay), so they show as made. Then the island opens, and asks for what's kept and what waits.
const settings = (_key, body, outbox) => {
  const made = outbox.filter(w => w.method === 'PUT' && w.path === '/api/config').at(-1)
  if (!made) return body
  const state = JSON.parse(body), { pin, message } = state.config
  return JSON.stringify({ ...state, config: { ...JSON.parse(made.body), pin, message } })
}
carry({ app: 'trmnl', cache: 'trmnl-next', kept: { state: '/api/state' }, queued: true, mend: settings }).then(() => import('./blood-boot.js'))
