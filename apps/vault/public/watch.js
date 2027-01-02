// The page a named recipient gets for one video (V12, /watch/{grant}): the shared player (web/film.js) on it, Watch, and Save to device
// with its size. It's plain JS, as adapter.js is, because there's no island here. Watch plays a copy this browser keeps, if there's a
// verified one, and else streams; Save offers keeping a copy here, a browser download, or a file the person has (keep.js, V13). The only
// requests are for this video's descriptor, links and cuts. A link that's refused for good,
// after a revocation or at the grant's end, stops the video and says so.
import { films } from './film.js'
import { keeping, size } from './keep.js'
import { recorded } from './local-media.js'
import { sections } from './sections.js'

const grant = location.pathname.split('/')[2]
const API = `/api/vault/received/${grant}/media`
const $ = id => document.getElementById(id)
const watch = $('watch'), save = $('save'), status = $('status'), until = $('until')
const ENDED = "Access to this video has ended. Ask the person who shared it for a new invitation."

const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Denver' })

// Where the video was is kept only while the page is open.
const where = new Map()
let video = null

// Access has ended: the video stops, and nothing more can be watched or saved here.
function ended(words = ENDED) {
  keep.close()
  player.close(true)
  watch.disabled = save.disabled = true
  status.textContent = words
}

const player = films({
  saved: { get: k => where.get(k) ?? null, set: (k, v) => where.set(k, v) },
  share() {}, moved() {}, closed() {},
  // Signed out in the middle of it: the page asks for sign-in again, as it does when it opens.
  denied: code => code === 401 ? location.reload() : ended(),
  localError: () => keep.failed(),
})
let local = false
function choices(state) {
  local = state === 'saved' || state === 'ready'
  watch.textContent = local ? 'Play saved copy' : 'Stream now'
  watch.classList.toggle('primary', local)
  save.classList.toggle('primary', !local)
  if (local) save.before(watch)
  else watch.before(save)
  status.textContent = `${video.about} · ` + (local ? 'Saved in this browser. Playback checks access online.' :
    state === 'partial' ? 'Partly saved. Choose Save to device to continue.' :
    'Save once for repeat viewing. Streaming uses data each time.')
}
const keep = keeping({ player, changed: choices, ended: code => code === 401 ? location.reload() : ended() })

// The video as the player is given it: streamed only if it's asked for, and played from a verified copy when there is one.
const film = () => ({ key: `video-${video.item}`, version: video.item, title: video.name, about: video.about, stream: true,
  nudge: 1, keepOnStop: true,
  sections: player => sections(`/api/vault/received/${grant}/cuts`, player, code => code === 401 ? location.reload() : ended(),
    { preferred: new URLSearchParams(location.search).get('cut') }) })
watch.onclick = () => video && keep.watch(film(), API, local)
save.onclick = () => video && keep.open(film(), API, { choose: true })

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
  until.textContent = `Shared with you until ${day(d.until)}.`
  choices(await recorded(d).catch(() => 'failed'))
  watch.disabled = false
  save.textContent = `Save to device (${size(d.bytes)})`
  save.hidden = false
}
open()
