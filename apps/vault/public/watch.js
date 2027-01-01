// The page a named recipient gets for one video (V12, /watch/{grant}): the shared player (web/film.js) on it, Watch, and Save to device
// with its size. It's plain JS, as adapter.js is, because there's no island here: nothing of the vault is kept on the device, and the
// only requests are for this video's own descriptor and its links (GET /api/vault/received/{grant}/media). A link that's refused for
// good, after a revocation or at the grant's end, stops the video and says so. Nothing about anyone else is asked for or shown.
import { films } from './film.js'

const grant = location.pathname.split('/')[2]
const API = `/api/vault/received/${grant}/media`
const $ = id => document.getElementById(id)
const watch = $('watch'), save = $('save'), status = $('status'), until = $('until')
const ENDED = "Access to this video has ended. Ask the person who shared it for a new invitation."

// "1.5 MB", as a phone's files show it.
const size = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} kB` : `${n} bytes`
const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Denver' })

// Where the video was is kept only while the page is open.
const where = new Map()
let video = null

// Access has ended: the video stops, and nothing more can be watched or saved here.
function ended(words = ENDED) {
  player.close(true)
  watch.disabled = save.disabled = true
  status.textContent = words
}

const player = films({
  saved: { get: k => where.get(k) ?? null, set: (k, v) => where.set(k, v) },
  share() {}, moved() {}, closed() {},
  // Signed out in the middle of it: the page asks for sign-in again, as it does when it opens.
  denied: code => code === 401 ? location.reload() : ended(),
})

watch.onclick = () => {
  if (!video) return
  player.show({ key: `video-${video.item}`, version: video.item, path: `${API}?use=stream`, title: video.name, about: video.about, stream: true })
}

// The original, as a download: a link that's signed for it (?use=download), made only when asked for.
save.onclick = async () => {
  save.disabled = true
  const r = await fetch(`${API}?use=download`, { cache: 'no-store' }).catch(() => null)
  save.disabled = false
  if (r?.status === 404) return ended()
  const got = r?.ok ? await r.json().catch(() => null) : null
  if (!got?.url) return status.textContent = "Couldn't save it. Try again."
  const a = Object.assign(document.createElement('a'), { href: got.url, download: video.name })
  document.body.append(a)
  a.click()
  a.remove()
}

// What the page is for, from the video's own descriptor, which is all the recipient may see of it.
async function open() {
  const r = await fetch(API, { cache: 'no-store' }).catch(() => null)
  if (!r) return status.textContent = 'Watching this needs a connection.'
  if (r.status === 404) return ended()
  if (r.status === 401) return location.reload()
  if (!r.ok) return status.textContent = "Couldn't open this video. Try again."
  const d = await r.json()
  video = { item: d.item, name: d.name, about: `${d.width && d.height ? `${d.width}×${d.height} · ` : ''}${size(d.bytes)}` }
  until.textContent = `Shared with you until ${day(d.until)}.`
  status.textContent = `${d.duration ? `${Math.round(d.duration)} s · ` : ''}${size(d.bytes)}`
  watch.disabled = false
  save.textContent = `Save to device (${size(d.bytes)})`
  save.hidden = false
}
open()
