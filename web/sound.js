// Plays one thing at a time, for any app: see dance_ui/sound.blood. It's kept on the device (files.js), and the lock screen,
// headphones and speakers can work it.
import { fetchFile, fetchWhole, forgetFiles, keptFile, sendFile } from './files.js'
import { beatsOf } from './tempo.js'

const WHY = { 0: 'away', 401: 'signed-out', 409: 'changed' }

// `said` hears how it's going, `pressed` a button for the next or previous part, and `trouble` what to tell someone.
export function sounds({ said, pressed, trouble }) {
  let el = null, track = null, state = '', got = 0, kept = true, url = '', touched = false, target = null

  const say = () => said({ state, got, kept, at: target ?? el?.currentTime ?? 0, length: el?.duration > 0 && isFinite(el.duration) ? el.duration : track?.length ?? 0, playing: !!el && !el.paused && !el.ended })

  function player() {
    if (el) return el
    el = new Audio()
    el.preload = 'auto'
    for (const e of ['timeupdate', 'seeked', 'durationchange', 'play', 'pause', 'ended']) el.addEventListener(e, () => { if (state === 'ready') say() })
    // It's only where it was asked to go once it knows how long the song is.
    el.addEventListener('loadedmetadata', () => { if (target !== null) { el.currentTime = target; target = null } })
    el.addEventListener('error', () => {
      if (!url) return
      console.error(JSON.stringify({ stage: 'sound', key: track?.key, detail: el.error?.message ?? '' }))
      state = 'failed'
      say()
    })
    const on = (what, f) => { try { navigator.mediaSession?.setActionHandler(what, f) } catch { /* not one this browser has */ } }
    on('play', () => play())
    on('pause', () => pause())
    on('previoustrack', () => pressed('PreviousSound'))
    on('nexttrack', () => pressed('NextSound'))
    return el
  }

  // An iPhone plays only what a finger began. One touch while something is loaded counts for everything after.
  const touch = () => { if (touched || !url || !el?.paused) return; touched = true; target ??= el.currentTime; el.load() }
  for (const e of ['touchend', 'pointerup', 'keydown']) addEventListener(e, touch, true)

  function empty() {
    el?.pause()
    const old = url
    url = ''
    target = null
    if (!old) return
    el.removeAttribute('src')
    el.load()
    URL.revokeObjectURL(old)
  }
  function use(blob) {
    player()
    empty()
    url = URL.createObjectURL(blob)
    el.src = url
    el.load()
    state = 'ready'
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.from, artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] })
    say()
  }

  // `file` is what to play when it's on the page already.
  async function load(next, file) {
    empty()
    track = next
    state = 'opening'
    kept = true
    if (file) return use(file)
    const wanted = () => track === next
    // The copy here plays at once, even if there's a newer one to fetch.
    const had = await keptFile(next.key)
    if (!wanted()) return
    if (had) use(had.blob)
    if (had?.version === next.version) return
    if (!had) { state = 'fetching'; got = 0; say() }
    const { status, blob, kept: keeps } = await (next.whole ? fetchWhole : fetchFile)(next, n => { got = n; if (wanted() && state === 'fetching') say() })
    if (!wanted()) return
    if (blob) {
      kept = keeps
      // Not in the middle of a rehearsal: it's there the next time.
      if (!had || (el.paused && !el.currentTime)) use(blob)
    } else if (!had) { state = WHY[status] ?? 'failed'; say() }
  }

  function play(at) {
    if (state !== 'ready') return
    if (at !== undefined) { if (el.readyState > 0) el.currentTime = at; else target = at }
    if (el.ended && at === undefined) el.currentTime = 0
    el.play().catch(err => {
      if (err.name === 'AbortError') return
      console.error(JSON.stringify({ stage: 'sound-play', key: track?.key, detail: String(err) }))
      trouble("It didn't play. Tap again.")
    })
  }
  const pause = () => el?.pause()
  function seek(at) {
    if (state !== 'ready') return
    if (el.readyState > 0) el.currentTime = at
    else target = at
    say()
  }

  return {
    load, play, pause, seek,
    stop() { track = null; state = ''; empty(); if (navigator.mediaSession) navigator.mediaSession.metadata = null },
    forget: forgetFiles,
    busy: () => state === 'fetching' || (!!el && !el.paused),
    // Where it is right now, for drawing in step with it: `timeupdate` comes only a few times a second.
    now: () => state === 'ready' && el ? { at: el.currentTime, playing: !el.paused && !el.ended } : null,
  }
}

// Sends a song to where it's kept (sendFile), with its tempo measured here, where the file already is.
// `near` is where the song's key spots are, in seconds, which a medley's changes of speed are measured from.
export async function sendSound(file, path, most, soFar, near = []) {
  if (file.size > most) return { status: 400, body: `That's over ${(most / 1e6).toFixed(1)} MB. Export it as an mp3 at 192 kbps and try again.` }
  let beats = null
  try { beats = await beatsOf(file, near) } catch (err) { console.error(JSON.stringify({ stage: 'tempo', type: file.type, detail: String(err) })) }
  return sendFile(path, file, beats ?? {}, soFar)
}
