// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Hali). Remove each part when it does.
import { start, props } from './start.js'
import { showReel, updateReel } from './reel.js'

const island = document.getElementById('hali')
// The canvas page's own mark for having seen the opening film, so neither page plays it twice. Signing out forgets it.
const WELCOMED = 'hali.kept.future-fun'
const welcomed = () => { try { return localStorage.getItem(WELCOMED) !== null } catch { return false } }

// How far the reader's clock is from UTC and the time, in seconds, and whether the opening's been seen (hali.client.Opened, schema 1).
island.dataset.bwProps = props(1, `${-new Date().getTimezoneOffset() * 60} ${Math.floor(Date.now() / 1000)} ${welcomed() ? 1 : 0}`)
start({ app: 'hali', name: 'Hali', worker: '/next/sw.js', cache: 'hali-next' })

// The film player, the canvas page's own (reel.js). Blood says in #reel what it plays: one more in data-opens opens it, and new
// data-plans are taken in while it's open. Being told of what's new is asked in #watch the same way.
let opens = 0, asks = 0, plans = '[]'
new MutationObserver(() => {
  const reel = document.getElementById('reel')?.dataset, watching = document.getElementById('watch')
  if (reel && +reel.opens > opens) {
    opens = +reel.opens; plans = reel.plans
    const opening = reel.opening ? JSON.parse(reel.opening) : undefined
    if (opening) try { localStorage.setItem(WELCOMED, 'seen') } catch {}
    showReel({ plans: JSON.parse(plans), start: +reel.start, opening })
  } else if (reel && reel.plans !== plans) { plans = reel.plans; updateReel({ plans: JSON.parse(plans) }) }
  if (watching && +watching.dataset.asks > asks) { asks = +watching.dataset.asks; watch(watching) }
}).observe(island, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-opens', 'data-plans', 'data-asks'] })

// This browser's push subscription, which the admins' alerts share, so turning it off only tells the server. What came of it goes
// back to Blood in #watch's field, as hali.client.Heard.
async function watch(w) {
  let heard
  try {
    const registration = window.PushManager && await navigator.serviceWorker?.getRegistration('/next/')
    if (!registration) throw Error("This browser can't be told. On an iPhone, add Hali to the Home Screen and open it from there.")
    const push = registration.pushManager
    const sub = w.dataset.on === '1' ? await push.subscribe({ userVisibleOnly: true, applicationServerKey: w.dataset.key }) : await push.getSubscription()
    if (!sub) throw Error("This browser wasn't being told.")
    heard = { endpoint: sub.endpoint }
  } catch (err) {
    heard = { trouble: err.name === 'NotAllowedError' ? 'Notifications are turned off for Hali in this browser.' : String(err.message || err) }
  }
  const field = w.querySelector('input')
  field.value = JSON.stringify(heard)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

// Looking again when the page is shown again, or the connection is back: blood-web has no event for either.
const again = () => { if (document.visibilityState === 'visible') document.querySelector('#look button')?.click() }
document.addEventListener('visibilitychange', again)
addEventListener('online', again)

// A photo chosen in a form goes as a JPEG at most 1200 on its longest side, in base64, in the form's hidden `picture`, as the
// canvas page sends one (web/photos.js). Sending waits for it.
document.addEventListener('change', async e => {
  const input = e.target.closest?.('input[data-picture]'), form = input?.form, file = input?.files?.[0]
  if (!form || !file) return
  const ok = form.querySelector('[type=submit]')
  ok.disabled = true
  try { form.elements.picture.value = await base64(await small(file, 1200)) } finally { ok.disabled = false }
})

async function small(file, edge) {
  const url = URL.createObjectURL(file), img = new Image()
  try {
    img.src = url
    await img.decode()
    const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight)), canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ink = canvas.getContext('2d')
    ink.fillStyle = '#fff'; ink.fillRect(0, 0, canvas.width, canvas.height)
    ink.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise(done => canvas.toBlob(b => done(b ?? file), 'image/jpeg', 0.85))
  } catch { return file } finally { URL.revokeObjectURL(url) }
}

async function base64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
