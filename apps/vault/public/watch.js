// Named invitations and read-only public links both play a complete browser copy.
import { films } from './film.js'
import { keeping, size } from './keep.js'
import { recorded } from './local-media.js'
import { sections } from './sections.js'

const grant = location.pathname.split('/')[2]
const readOnly = location.pathname.startsWith('/s/')
const base = readOnly ? location.pathname : `/api/vault/received/${grant}`
const API = `${base}/${readOnly ? 'file' : 'media'}`
const $ = id => document.getElementById(id)
const watch = $('watch'), status = $('status'), until = $('until')
const ENDED = "Access to this video has ended. Ask the person who shared it for a new invitation."

const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Denver' })

// Where the video was is kept only while the page is open.
const where = new Map()
let video = null

// Access has ended: the video stops, and nothing more can be watched or saved here.
function ended(words = ENDED) {
  keep.close()
  player.close(true)
  watch.disabled = true
  status.textContent = words
}

const player = films({
  saved: { get: k => where.get(k) ?? null, set: (k, v) => where.set(k, v) },
  share() {}, moved() {}, closed() {},
  // Signed out in the middle of it: the page asks for sign-in again, as it does when it opens.
  denied: code => code === 401 ? location.reload() : ended(),
})
function choices(state) {
  watch.textContent = state === 'saved' || state === 'ready' ? 'Play saved copy' : state === 'partial' ? 'Continue saving' : 'Watch'
  status.textContent = video.about
}
const keep = keeping({ player, changed: choices, ended: code => code === 401 ? location.reload() : ended() })

const film = () => ({ key: `video-${video.item}`, version: video.item, title: video.name, about: video.about,
  nudge: 1, keepOnStop: true,
  sections: player => sections(`${base}/cuts`, player, code => code === 401 ? location.reload() : ended(),
    { readOnly, preferred: new URLSearchParams(location.search).get('cut') }) })
watch.onclick = () => video && keep.open(film(), API)

// What the page is for, from the video's own descriptor, which is all the recipient may see of it.
async function open() {
  const r = await fetch(API, { cache: 'no-store' }).catch(() => null)
  if (!r) return status.textContent = 'Watching this needs a connection.'
  if (r.status === 404) return ended()
  if (r.status === 401) return location.reload()
  if (!r.ok) return status.textContent = "Couldn't open this video. Try again."
  // Its body can fail on its own (a connection that drops, or the page going away as it's read): that's said here, not left unhandled.
  const d = await r.json().catch(() => null)
  if (!d) return status.textContent = "Couldn't open this video. Try again."
  video = { item: d.item, name: d.name, about: `${d.duration ? `${Math.round(d.duration)} s · ` : ''}${size(d.bytes)}` }
  if (d.until) until.textContent = `Shared with you until ${day(d.until)}.`
  else until.hidden = true
  choices(await recorded(d).catch(() => 'failed'))
  watch.disabled = false
}
open()
