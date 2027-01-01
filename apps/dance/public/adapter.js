// Between the island and the page: the island's orders (Request in dance_ui/page.blood) carried out, and what
// happened told back to it, one event a render. app.js and stage.js, which recover drafts, move dancers and follow
// a recording, use `begin`, `tell` and `soundNow`.
import { menu } from './menu.js'
import { forms } from './form.js'
import { taken } from './photos.js'
import { kept, outbox } from './outbox.js'
import { sounds, sendSound } from './sound.js'
import { films } from './film.js'
import { filmstrip } from './thumbs.js'
import { snapshot, sendStraight } from './files.js'
import { awake } from './awake.js'
import { here } from './start.js'

const island = document.querySelector('#dance'), saved = kept('dance')
const waiting = []
let busy = false
export function tell(kind, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  waiting.push(JSON.stringify({ kind, text }))
  deliver()
}
// One event per render so replies arriving together can't overwrite commands.
function deliver() {
  const field = island.querySelector('input[name=heard]')
  if (busy || !field || !waiting.length) return
  busy = true
  field.value = waiting.shift()
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

const answer = (key, result) => tell(3, { key, ...result })
const form = forms(f => tell(11, f))
const news = document.querySelector('#news')
let quiet
function say(text) {
  news.textContent = text
  news.classList.add('show')
  clearTimeout(quiet)
  quiet = setTimeout(() => news.classList.remove('show'), 6000)
}

async function share(path, text) {
  const url = new URL(path, location.href).href
  try {
    if (navigator.share) return await navigator.share({ title: document.title, text, url })
  } catch (err) { if (err.name === 'AbortError') return }
  try { await navigator.clipboard.writeText(url); say('Link copied') }
  catch { prompt('Copy this link', url) }
}

const sound = sounds({ said: state => tell(20, state), pressed: key => tell(4, key), trouble: say })
export const soundNow = () => sound.now()
let previousPlayback = '[]'
const strips = new WeakMap()
function fillStrip(row, place) {
  const strip = row.querySelector('.strip')
  if (!strip) return
  if (!strips.has(strip)) {
    strips.set(strip, null)
    const [, key, version] = place.match(/^film (\S+) (.*)$/)
    filmstrip(key, version).then(result => {
      if (!result || !strip.isConnected || row.dataset.playback !== place) return
      strips.set(strip, result)
      saved.set(`duration ${place}`, String(result.duration))
      playback()
    })
  }
  const result = strips.get(strip)
  if (!result || strip.dataset.ready) return
  const buttons = strip.querySelectorAll('.frame')
  if (buttons.length !== result.frames.length) return
  buttons.forEach((b, i) => { b.style.backgroundImage = `url(${result.frames[i]})` })
  strip.dataset.ready = 'yes'
}
function playback() {
  const rows = Array.from(island.querySelectorAll('[data-playback]'), row => {
    const place = row.dataset.playback, value = saved.get(place)
    fillStrip(row, place)
    return { place, at: Number(value) || 0, watched: value === 'watched', duration: Number(saved.get(`duration ${place}`)) || 0 }
  })
  const text = JSON.stringify(rows.filter(p => p.at || p.watched || p.duration))
  if (previousPlayback !== text) {
    previousPlayback = text
    tell(4, `Playback:${text}`)
  }
}
const film = films({
  saved, share, remembered: playback, closed: () => tell(4, 'FilmClosed'),
  measured: (key, seconds) => {
    const row = [...island.querySelectorAll('[data-playback]')].find(r => r.dataset.playback.startsWith(`film ${key} `))
    if (row) {
      saved.set(`duration ${row.dataset.playback}`, String(seconds))
      const strip = row.querySelector('.strip')
      if (strip && !strip.dataset.ready) strips.delete(strip)
    }
    tell(4, `FilmLength:${key} ${seconds}`)
  },
  recounted: (key, first) => tell(4, `FilmBeats:${key} ${first}`),
  stepped: by => tell(4, `FilmStep:${by}`),
  origin: ({ key, version, title }) => [...island.querySelectorAll('[data-playback]')].find(r => r.dataset.playback === `film ${key} ${version}`)
    ?? [...island.querySelectorAll('main button.choice')].find(b => b.textContent.trim() === title)?.closest('.line'),
  moved(part) {
    const url = new URL(location.href)
    for (const [i, k] of ['from', 'to'].entries()) part ? url.searchParams.set(k, part[i]) : url.searchParams.delete(k)
    history.replaceState(null, '', url)
  },
})

async function upload(r) {
  const [file] = taken(r.body), most = Number(r.method)
  if (!file) return say('Choose a file first.')
  const progress = n => say(`Sending… ${n}%`)
  awake(true, 'sending')
  try {
    if (r.op === 'song') {
      const [path, near] = r.path.split('?near=')
      answer(r.key, await sendSound(file, path, most, progress, near ? near.split(',').map(Number).filter(Number.isFinite) : []))
    } else {
      answer(r.key, file.size > most ? { status: 400, body: 'That video is too large.' }
        : await sendStraight(r.path, file, JSON.parse(r.again), progress))
    }
  } catch { answer(r.key, { status: 0, body: '' }) }
  finally { awake(false, 'sending') }
}

async function request({ method, path, body }) {
  try {
    const response = await fetch(path, { method, signal: AbortSignal.timeout(15000),
      ...(body && { body, headers: { 'content-type': 'application/json' } }) })
    return { status: response.status, body: await response.text() }
  } catch { return { status: 0, body: '' } }
}

// Stage snapshots are private to one owner. Only a network failure can fall
// back to a saved one. A refusal invalidates that copy.
async function readStage({ key, path }, withDraft) {
  const owner = saved.get('who')
  const result = await request({ path, method: 'GET' })
  try {
    if (owner && owner === saved.get('who')) {
      if (result.status === 200 && JSON.parse(result.body).owner === owner) await snapshot(owner, path, result.body)
      else if (!result.status) {
        const body = await snapshot(owner, path)
        if (body && owner === saved.get('who')) Object.assign(result, { status: 203, body })
      } else if ([401, 403, 404].includes(result.status)) await snapshot(owner, path, null)
    }
  } catch { say("Couldn't keep a copy of the formations.") }
  if ([200, 203].includes(result.status)) {
    try { result.body = await withDraft(path, result.body, result.status === 203) }
    catch { say('Local drafts unavailable. Reopen before editing.') }
  }
  answer(key, result)
}

export function begin(own) {
  const changes = outbox('dance', {
    settled: (write, result) => answer(write.key, result),
    signedOut: () => say('Sign in again to save your changes.'),
    changed: () => {},
  })
  // start.js has no pre-logout hook. Keep the canvas page's draft export
  // warning and erase the shared queue, recordings and stage data together.
  async function leave(path) {
    if (path === '/auth/logout') {
      if (!navigator.onLine) return say('Connect to sign out.')
      if (!await own.beforeLogout()) return
      if (changes.count() && !confirm('Some changes have not been saved. Sign out and lose them?')) return
      changes.clear()
      saved.clear()
      sound.stop()
      await sound.forget()
    }
    location.assign(path === '/auth/signin' ? `${path}?return=${encodeURIComponent(location.pathname + location.search)}` : path)
  }
  menu('dance', 'Move the Butte', { saved, leave,
    actions: () => island.querySelector('[data-pieces]') ? [{ label: 'Pieces', run: () => tell(4, 'Pieces') }] : [],
  })
  // At /, its main app (tools/main_page.mjs), its worker is /sw.js.
  navigator.serviceWorker?.register(here('/next/sw.js')).catch(() => say('Offline use unavailable.'))
  island.addEventListener('click', e => {
    if (e.target.closest('[data-signin]')) { e.preventDefault(); leave('/auth/signin') }
  })
  const place = () => {
    const params = new URLSearchParams(location.search)
    tell(2, Object.fromEntries(Object.entries(own.keys).map(([k, param]) => [k, params.get(param) ?? ''])))
  }
  const refresh = () => {
    if (document.hidden || form.isOpen() || own.busy()) return
    tell(17, new Date().toISOString())
    tell(12, 'back')
  }
  addEventListener('popstate', place)
  addEventListener('online', refresh)
  document.addEventListener('visibilitychange', refresh)
  setInterval(refresh, 15000)
  let last = Promise.resolve()
  const ops = {
    ...own.ops, leave: r => leave(r.path),
    // The address as it is, with the part of a video they're looping, and the crew code if there's one.
    shareHere(r) {
      const url = new URL(location.href)
      if (r.path) url.searchParams.set('crew', r.path)
      share(url.href, r.body)
    },
    url(r) {
      const params = new URLSearchParams()
      for (const [k, value] of Object.entries(JSON.parse(r.body))) if (value) params.set(own.keys[k], value)
      history[`${r.method}State`](null, '', location.pathname + (params.size ? `?${params}` : ''))
    },
    fetch(r) {
      const go = async () => answer(r.key, await request(r))
      if (r.method === 'GET') go()
      else last = last.then(go)
    },
    snapshot: r => readStage(r, own.snapshot),
    write: r => changes.add(r),
    keep: r => saved.set(r.key, r.body),
    recall(r) {
      const body = saved.get(r.key)
      tell(15, { key: r.key, status: body === null ? 404 : 200, body: body ?? '' })
    },
    form: r => form.ask(JSON.parse(r.body)),
    news: r => say(r.body),
    share: r => share(r.path, r.body),
    open(r) {
      const url = new URL(r.path, location.href)
      if (/^https?:$/.test(url.protocol)) window.open(url, '_blank', 'noopener')
    },
    follow: r => location.assign(`webcal://${location.host}${r.path}`),
    submit(r) {
      const url = new URL(r.path, location.href)
      if (url.origin !== location.origin) return
      const f = Object.assign(document.createElement('form'), { method: 'post', action: url.pathname })
      document.body.append(f)
      f.submit()
    },
    film: r => r.body ? film.show(JSON.parse(r.body)) : film.close(),
    awake: r => awake(r.method === 'on'),
    song: upload, straight: upload,
    sound(r) {
      if (r.method === 'load') sound.load(JSON.parse(r.body))
      else if (r.method === 'play') sound.play(r.body ? Number(r.body) : undefined)
      else if (r.method === 'seek') sound.seek(Number(r.body))
      else if (r.method === 'pause') sound.pause()
      else sound.stop()
    },
  }
  let serial
  new MutationObserver(() => {
    const data = island.querySelector('[data-orders]')?.dataset
    if (!data || serial === data.serial) return
    serial = data.serial
    playback()
    for (const order of JSON.parse(data.orders)) ops[order.op]?.(order)
    busy = false
    deliver()
  }).observe(island, { subtree: true, childList: true, attributes: true })
  tell(8, { app: 'dance', seed: crypto.randomUUID(), waiting: changes.count() })
  tell(17, new Date().toISOString())
  place()
  changes.start()
}
