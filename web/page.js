// What every app's page does for the Blood module: draws it, carries out what it asks (kit/page.blood
// lists the requests), and tells it what happened. An app adds only what no other app needs.
import { start } from './host.js'
import { EV } from './abi.js'
import { awake } from './awake.js'
import { menu } from './menu.js'
import { bottomBar } from './bottom-bar.js'
import { films } from './film.js'
import { sendFile, sendStraight, sendParts, controlUpload, PART_BYTES } from './files.js'
import { forms } from './form.js'
import { dials, drawing } from './drawing.js'
import { display } from './display.js'
import { progress } from './progress.js'
import { shining } from './shine.js'
import { installed, look as lookForRelease } from './install.js'
import { listen } from './live.js'
import { kept, outbox } from './outbox.js'
import { enclosed, holding, sendPhotos, sendToRead, sharedDone, sharedIn, showPhotos, taken } from './photos.js'
import { sendSound, sounds } from './sound.js'
import { snapshot } from './files.js'
import { tapes } from './tape.js'
import { timers } from './timers.js'
import { scrolling } from './touch.js'
import { broken, unopened, watchOver } from './trouble.js'
import * as crossing from './crossing.js'

// Numbered as in kit/page.blood.
const EVENT = { widths: 1, place: 2, answer: 3, key: 4, scroll: 7, app: 8, typed: 9, add: 10, filled: 11, look: 12, changed: 13, newsOver: 14, kept: 15, clock: 16, now: 17, sound: 20, tape: 21, count: 22, frame: 23, dialed: 24, timed: 25 }

let app, send, own, saved, changes, bridge, clocks, shine

export function tell(kind, text, sensitive = false) {
  if (!app) return
  if (!app.event(kind, text)) {
    console.error(JSON.stringify({ stage: 'app-event', kind, detail: sensitive ? '' : text.slice(0, 200) }))
    lookForRelease() // an answer an older page can't read
  }
  send()
}
const tellJson = (kind, value, sensitive = false) => tell(kind, JSON.stringify(value), sensitive)

// Character widths at 16 px, in 1/64 px, in the order kit/text.blood reads them.
function widths() {
  const ink = document.createElement('canvas').getContext('2d')
  const codes = [...Array(0x250).keys(), ...Array.from({ length: 0x40 }, (_, i) => 0x2000 + i)]
  const measure = weight => {
    ink.font = `${weight} 16px system-ui,sans-serif`
    return codes.map(c => c < 32 ? 0 : Math.ceil(ink.measureText(String.fromCodePoint(c)).width * 64))
  }
  const regular = measure(400), bold = measure(600)
  ink.font = '400 16px ui-monospace,SFMono-Regular,Menlo,monospace'
  return JSON.stringify({ regular, bold, mono: Math.ceil(ink.measureText('m'.repeat(64)).width) })
}

// When this device's clock changes, as [{ from, offset }] in seconds, for showing times in its own zone.
function clock() {
  const offset = ms => -60 * new Date(ms).getTimezoneOffset(), month = 30 * 86_400_000
  const turns = [{ from: 0, offset: offset(0) }]
  for (let at = 0, end = Date.now() + 24 * month; at < end; at += month) {
    if (offset(at) === offset(at + month)) continue
    let before = at, after = at + month
    while (after - before > 1000) { const mid = (before + after) / 2; if (offset(mid) === offset(at)) before = mid; else after = mid }
    turns.push({ from: Math.round(after / 1000), offset: offset(at + month) })
  }
  return JSON.stringify(turns)
}

// The address holds where someone is.
function placeInAddress() {
  const query = new URLSearchParams(location.search)
  return JSON.stringify(Object.fromEntries(Object.entries(own.keys).map(([k, q]) => [k, query.get(q) ?? ''])))
}
function setAddress(method, body) {
  const place = JSON.parse(body), query = new URLSearchParams()
  for (const [k, q] of Object.entries(own.keys)) if (place[k]) query.set(q, place[k])
  const url = query.size ? `?${query}` : location.pathname
  if (method === 'push') history.pushState(null, '', url)
  else history.replaceState(null, '', url)
  keepPlace()
}
// Another app is a tap away, so coming back from one finds this one as it was left, in this tab.
// It's kept as it changes: Safari loses what's written while a page is closing.
const LEFT = 'left at', keepPlace = () => sessionStorage.setItem(LEFT, location.search)
addEventListener('popstate', () => { keepPlace(); tell(EVENT.place, placeInAddress()) })

async function answerTo({ key, method, path, body, tries, patience }) {
  for (let turn = 1; ; turn++) {
    try {
      const r = await fetch(path, { method, signal: AbortSignal.timeout((patience || 15) * 1000), ...(body && { body, headers: { 'content-type': 'application/json' } }) })
      return { key, status: r.status, body: await r.text() }
    } catch (err) {
      console.error(JSON.stringify({ stage: `fetch-${key}`, path, turn, detail: String(err) }))
      if (turn >= tries) return { key, status: 0, body: '' }
      await new Promise(go => setTimeout(go, turn * 1000))
    }
  }
}
// Changes go one at a time, in the order asked, so a later one never overtakes an earlier one.
let last = Promise.resolve(), fetching = 0
function fetchFor(r) {
  fetching++
  const go = async () => {
    const answer = await answerTo(r)
    fetching--
    tellJson(EVENT.answer, answer)
  }
  const done = r.method === 'GET' ? go() : last = last.then(go)
  done.catch(err => console.error(JSON.stringify({ stage: `answer-${r.key}`, detail: String(err) })))
}

// Use a local copy only when the network fails. An explicit denial always
// wins. Only store responses identifying the same account as the current page.
async function readSnapshot({ key, path }) {
  fetching++
  const owner = saved.get('who')
  const answer = navigator.onLine ? await answerTo({ key, path, method: 'GET', tries: 1 }) : { key, status: 0, body: '' }
  try {
    if (owner && owner === saved.get('who')) {
      if (answer.status === 200 && JSON.parse(answer.body).owner === owner) {
        await snapshot(owner, path, answer.body)
      } else if (!answer.status) {
        const cached = await snapshot(owner, path)
        if (cached && owner === saved.get('who')) {
          answer.status = 203
          answer.body = cached
        }
      } else if ([401, 403, 404].includes(answer.status)) await snapshot(owner, path, null)
    }
  } catch {
    if (answer.status === 200) say("Couldn't save an offline copy on this device.")
  } finally {
    fetching--
    if (own.snapshot && (answer.status === 200 || answer.status === 203)) {
      try { answer.body = await own.snapshot(path, answer.body, answer.status === 203) }
      catch { say('Local drafts unavailable. Reopen before editing.') }
    }
    tellJson(EVENT.answer, answer)
  }
}

// The box for adding things, or for searching.
const bar = document.getElementById('add'), box = bar.querySelector('input')
box.addEventListener('input', () => tell(EVENT.typed, box.value))
// Pasted lines are separate things; a one-line box would run them together.
box.addEventListener('paste', e => {
  const text = e.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(text.trim())) return
  e.preventDefault()
  box.setRangeText(text.trim().replace(/\s*[\r\n]+\s*/g, ', '), box.selectionStart, box.selectionEnd, 'end')
  tell(EVENT.typed, box.value)
})
bar.addEventListener('submit', e => {
  e.preventDefault()
  // What's found is already on screen: put the keyboard away.
  if (bar.className === 'search') { box.blur(); return }
  const text = box.value
  if (!text.trim()) return
  box.value = ''
  tell(EVENT.add, text)
  box.focus()
})

const form = forms(answer => tellJson(EVENT.filled, answer))

// Sent as the page goes away, if the app asked for it (the `farewell` op).
let goodbye = null
addEventListener('pagehide', () => { if (goodbye) fetch(goodbye.path, { method: goodbye.method, keepalive: true }).catch(() => {}) })

// Other people's changes arrive as they happen.
let away = false
const live = listen({ changed: () => tell(EVENT.changed, ''), away: on => { away = on; showStatus() } })

const status = document.getElementById('away')
function showStatus() {
  const n = changes?.count() ?? 0
  const text = !navigator.onLine ? (n ? `Offline · ${n} waiting to save` : 'Offline')
    : n && changes.stuck() ? `${n} waiting to save`
    : away ? "Reconnecting · others' changes may be missing" : ''
  if (status.textContent !== text) status.textContent = text
  status.hidden = !text
}
addEventListener('offline', showStatus)
addEventListener('online', () => { showStatus(); tell(EVENT.look, 'back') })

// "Ana added eggs", with a pop, for a few seconds.
const news = document.getElementById('news')
let newsTimer = 0
function say(text) {
  news.textContent = text
  news.classList.remove('pop')
  void news.offsetWidth // so the animation runs again
  news.classList.add('pop', 'show')
  clearTimeout(newsTimer)
  newsTimer = setTimeout(() => { news.classList.remove('show'); tell(EVENT.newsOver, '') }, 8_000)
}

// Passes on a link or words: the phone's share sheet where there is one, else copied, else shown to copy.
async function share(path, text) {
  // With no link, it's the words themselves that go.
  const url = path && new URL(path, location.href).href
  try {
    if (navigator.share) return await navigator.share(url ? { title: document.title, text, url } : { text })
  } catch (err) {
    if (err.name === 'AbortError') return
    console.error(JSON.stringify({ stage: 'share', detail: String(err) }))
  }
  try {
    await navigator.clipboard.writeText(url || text)
    say(url ? 'Link copied' : 'Copied')
  } catch (err) {
    console.error(JSON.stringify({ stage: 'share-copy', detail: String(err) }))
    form.ask({ id: 'link', title: url ? 'Copy this link' : 'Copy this', about: url ? text : '', ok: 'Done', extra: '', fields: [{ label: url ? 'Link' : 'Text', value: url || text, kind: url ? 'text' : 'long', choices: [], hint: '' }] })
  }
}

// Time to look at the server again: 'back' when the page is shown again, and 'again' every 15 seconds
// while it's being used and isn't told of changes.
let used = Date.now()
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { used = Date.now() }, true)
const sayNow = () => app?.event(EVENT.now, new Date().toISOString())
const look = why => { if (document.visibilityState === 'visible' && !fetching && !form.isOpen()) { sayNow(); tell(EVENT.look, why) } }
document.addEventListener('visibilitychange', () => { used = Date.now(); look('back') })
setInterval(() => { if (document.visibilityState === 'visible') sayNow() }, 15_000)
setInterval(() => { if (!live.connected() && Date.now() - used < 5 * 60_000) look('again') }, 15_000)

// Signing out leaves nothing on the device.
async function leave(path) {
  if (path === '/auth/logout') {
    if (own.beforeLogout && !await own.beforeLogout()) return
    if (!navigator.onLine) { alert("You're offline. Connect to sign out."); return }
    const n = changes.count()
    if (n && !confirm(`${n} ${n === 1 ? "change hasn't" : "changes haven't"} been saved yet. Sign out and lose ${n === 1 ? 'it' : 'them'}?`)) return
    changes.clear()
    clocks.clear()
    saved.clear()
    tape.drop()
    sound.stop()
    await sound.forget()
  }
  // Signing in comes back to where they are now.
  location.assign(path === '/auth/signin' ? `${path}?return=${encodeURIComponent(location.pathname + location.search)}` : path)
}

const sound = sounds({ said: now => tellJson(EVENT.sound, now), pressed: key => tell(EVENT.key, key), trouble: say })
// Where the sound playing is, this frame, for an app drawing in step with it.
export const soundNow = () => sound.now()
const tape = tapes({ said: now => tellJson(EVENT.tape, now) })
const film = films({
  share: (path, text) => share(path, text), closed: () => tell(EVENT.key, 'FilmClosed'), measured: (key, seconds) => tell(EVENT.key, `FilmLength:${key} ${seconds}`), recounted: (key, first) => tell(EVENT.key, `FilmBeats:${key} ${first}`), stepped: by => tell(EVENT.key, by < 0 ? 'ShowPrevious' : 'ShowNext'), acted: (action, [from, to]) => tell(EVENT.key, `FilmAct:${action} ${from} ${to}`), tool: key => tell(EVENT.key, `ViewerTool:${key}`), saved: { get: k => saved.get(k), set: (k, v) => saved.set(k, v) },
  // So the page opens again as it was, and Back does too.
  moved(part) { setAddress('replace', JSON.stringify({ ...JSON.parse(placeInAddress()), from: part ? String(part[0]) : '', to: part ? String(part[1]) : '' })) },
})

const undo = document.getElementById('undo')
const [restore, companion, dismiss] = undo.querySelectorAll('button')
companion.onclick = () => tell(EVENT.key, 'UndoAction')
restore.onclick = () => tell(EVENT.key, 'Undo')
dismiss.onclick = () => tell(EVENT.key, 'DismissUndo')
const dock = bottomBar(key => tell(EVENT.key, `Action:${key}`))
// What's drawn by the browser itself, on top of the rest.
const native = document.getElementById('native')
// Each stays up until the one that takes its place has arrived.
function pictures(all) {
  while (native.children.length > all.length) { nearby.unobserve(native.lastChild); native.lastChild.remove() }
  all.forEach(({ link, about, top, high, photo, left, wide }, i) => {
    const img = native.children[i] ?? native.appendChild(document.createElement('img'))
    img.alt = about
    img.classList.toggle('photo', !!photo)
    // One of several side by side, by where its middle is from the column's.
    img.classList.toggle('tile', !!wide)
    img.style.left = wide ? `calc(50% + ${left}px)` : ''
    img.style.width = wide ? `${wide}px` : ''
    img.style.top = `${top}px`
    img.style.height = `${high}px`
    if (img.link === link) return
    // A tile already showing this file keeps it: only the link's signature changed.
    const shown = wide && img.src && img.link?.split('?')[0] === link.split('?')[0]
    img.link = link
    if (shown) return
    if (wide) { img.removeAttribute('src'); return nearby.observe(img) }
    fetchPicture(img, link, about)
  })
}
function fetchPicture(img, link, about) {
  const next = new Image()
  next.onload = () => { if (img.link === link) img.src = link }
  next.onerror = () => console.warn(JSON.stringify({ stage: 'picture', detail: about }))
  next.src = link
}
// There may be thousands of tiles: each is fetched once it's within a screen of being seen.
const nearby = new IntersectionObserver(seen => seen.forEach(({ target, isIntersecting }) => {
  if (!isIntersecting) return
  nearby.unobserve(target)
  if (target.link && !target.src) fetchPicture(target, target.link, target.alt)
}), { rootMargin: '100% 0px' })
// A frame of a moving drawing carries out what it's asked at once, and leaves the rest of the screen alone.
const moving = drawing(native, seconds => {
  if (!app.event(EVENT.frame, String(seconds))) return
  app.requests().forEach(carry)
})
const turning = dials(native, (key, at) => tellJson(EVENT.dialed, { key, at }))
// Any others on the screen, by their keys: they stay still.
const drawings = new Map([['', moving]])
let counting = 0
const ops = {
  'shared-in': async r => tellJson(EVENT.answer, { key: r.key, status: 200, body: JSON.stringify(await sharedIn()) }),
  'shared-done': () => sharedDone(),
  drawing(r) {
    const placed = JSON.parse(r.body)
    if (!drawings.has(placed.key)) drawings.set(placed.key, drawing(native, () => {}))
    drawings.get(placed.key).show(placed)
  },
  boxes: r => moving.boxes(JSON.parse(r.body)),
  moving: r => moving.run(r.method === 'on'),
  repaint: () => send(),
  dials: r => turning(JSON.parse(r.body)),
  actions: r => dock.show(JSON.parse(r.body)),
  undo(r) {
    undo.hidden = !r.body
    undo.firstElementChild.textContent = r.body
    companion.hidden = !r.key
    companion.textContent = r.key
  },
  shine: r => shine(r.key),
  progress: r => progress(document.getElementById('progress'), r.body, Number(r.key), Number(r.method)),
  fetch: fetchFor,
  // A request to send once, as this page goes away, until it's asked for again or cleared by an empty path: for what's shared only while the page is open.
  farewell(r) { goodbye = r.path ? { path: r.path, method: r.method } : null },
  snapshot: readSnapshot,
  url: r => setAddress(r.method, r.body),
  leave: r => leave(r.path),
  bar(r) {
    bar.hidden = r.method === 'hide'
    bar.className = r.method
    box.value = ''
    box.enterKeyHint = r.method === 'search' ? 'search' : 'done'
    box.placeholder = r.body
    box.setAttribute('aria-label', r.key)
  },
  typed(r) { box.value = r.body; tell(EVENT.typed, box.value) },
  form: r => form.ask(JSON.parse(r.body)),
  pictures: r => pictures(JSON.parse(r.body)),
  native(r) { native.style.transform = `translateY(${-Number(r.body)}px)` },
  async enclose(r) {
    fetching++
    say('Sending…')
    const answer = await enclosed(r)
    fetching--
    tellJson(EVENT.answer, answer)
  },
  listen: r => live.to(r.path),
  news: r => say(r.body),
  words(r) {
    const { words, trouble } = JSON.parse(r.body), tags = { title: 'h1', heading: 'h2' }
    document.getElementById('words').replaceChildren(...words.map(w => {
      const e = document.createElement(tags[w.kind] ?? 'p')
      e.textContent = w.text
      return e
    }))
    const alert = document.getElementById('trouble')
    if (alert.textContent !== trouble) alert.textContent = trouble
  },
  share: r => share(r.path, r.body),
  async photos(r) {
    fetching++
    say('Sending photos…')
    const answer = await sendPhotos(r.body, r.path)
    fetching--
    say(answer.status === 200 ? 'Photos added' : "The photos weren't added")
    tellJson(EVENT.answer, { key: r.key, ...answer })
  },
  // Links can be typed by anyone, so only ones to a page are opened.
  open(r) {
    const url = URL.canParse(r.path, location.href) ? new URL(r.path, location.href) : null
    if (url && /^https?:$/.test(url.protocol)) window.open(url, '_blank', 'noopener')
    else console.error(JSON.stringify({ stage: 'open', detail: r.path.slice(0, 200) }))
  },
  // To another of these apps. A change on its way gets a moment to arrive, so it's there to see.
  // The way there shows at once, while that change arrives.
  async visit(r) {
    const there = bridge.app(r.key)
    if (!there) { say("You haven't been let into that app."); return }
    const shown = crossing.leave(there)
    for (let i = 0; i < 20 && navigator.onLine && changes.count(); i++) await new Promise(done => setTimeout(done, 100))
    await shown
    location.assign(bridge.address(r.key, r.path))
  },
  // The place goes to the app on this page, and nowhere else.
  locate(r) {
    const answer = (status, body = '') => tellJson(EVENT.answer, { key: r.key, status, body }, true)
    if (!navigator.geolocation) return answer(0)
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude, accuracy } }) => answer(200, JSON.stringify({ latitude, longitude, accuracy })),
      err => { console.warn(JSON.stringify({ stage: 'locate', detail: err.message })); answer(err.code === err.PERMISSION_DENIED ? 403 : 0) },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: r.method === 'fresh' ? 0 : 60_000 })
  },
  async song(r) {
    const [file] = taken(r.body)
    if (!file) return
    const bar = document.getElementById('progress'), soFar = done => progress(bar, `Sending the song… ${done}%`, done, 100)
    fetching++
    soFar(0)
    // Its key spots, if it has any, come after the path (kit's Page.send_sound).
    const [path, near] = r.path.split('?near=')
    const answer = await sendSound(file, path, Number(r.method), soFar, near ? near.split(',').map(Number).filter(Number.isFinite) : [])
    fetching--
    progress(bar, '', 0, 0)
    if (answer.status === 200) say('The song is in')
    tellJson(EVENT.answer, { key: r.key, ...answer })
  },
  async read(r) {
    const bar = document.getElementById('progress')
    // Sent is only half of it.
    const soFar = done => progress(bar, done < 100 ? `Sending… ${done}%` : 'Reading it. This can take up to a minute.', done, 200)
    fetching++
    soFar(0)
    const answer = await sendToRead(r.body, r.path, Number(r.method), soFar)
    fetching--
    progress(bar, '', 0, 0)
    tellJson(EVENT.answer, { key: r.key, ...answer })
  },
  async file(r) {
    const [file] = taken(r.body), most = Number(r.method)
    if (!file) return
    const bar = document.getElementById('progress'), soFar = done => progress(bar, `Sending… ${done}%`, done, 100)
    fetching++
    soFar(0)
    const answer = file.size > most ? { status: 400, body: `That's over ${Math.floor(most / (1 << 20))} MB.` } : await sendFile(r.path, file, {}, soFar, { tries: 1, giveUp: 60_000 })
    fetching--
    progress(bar, '', 0, 0)
    tellJson(EVENT.answer, { key: r.key, ...answer })
  },
  'upload-control': r => controlUpload(r.method),
  async straight(r) {
    // A recording is held until the app is done with it, so sending can be tried again.
    const recording = tape.file(r.body), files = recording ? [recording] : taken(r.body)
    const most = Number(r.method), bar = document.getElementById('progress')
    let answer = { status: 400, body: 'Choose a file first.' }
    fetching++
    awake(true, 'sending') // a phone that locks stops sending
    try {
      const about = JSON.parse(r.again || '{}')
      if (own.multipart && about.resume && files.length !== 1) {
        answer = { status: 400, body: 'Choose just the original file to resume.' }
        files.length = 0
      }
      for (const [index, file] of files.entries()) {
        const which = files.length > 1 ? ` ${index + 1} of ${files.length}` : ''
        const soFar = done => progress(bar, `Sending${which}… ${done}%. Keep this page open.`, index * 100 + done, files.length * 100)
        soFar(0)
        if (file.size > most) answer = { status: 400, body: `That's over ${(most / 1e9).toFixed(1).replace('.0', '')} GB.` }
        else if (own.multipart && (about.resume || file.size > PART_BYTES)) {
          const report = (label, percent) => progress(bar, `${label}${which}`, index * 100 + percent, files.length * 100)
          answer = await sendParts(own.multipart, file, about.resume, report, state => {
            awake(state !== 'paused', 'sending')
            tellJson(EVENT.answer, { key: `${r.key}-state`, status: 200, body: state })
          })
        } else answer = await sendStraight(r.path, file, about, soFar)
        if (answer.status < 200 || answer.status >= 300) break
        if (files.length > 1 || own.afterUpload) tellJson(EVENT.answer, { key: `${r.key}-done`, status: 200, body: String(index + 1) })
        if (own.afterUpload) {
          const extra = await own.afterUpload(file, answer.id)
          if (extra?.status === 401 || extra?.status === 423) { answer = extra; break }
        }
      }
    } catch {
      answer = { status: 502, body: "Couldn't finish sending. Try again." }
    } finally {
      awake(false, 'sending')
      fetching--
      progress(bar, '', 0, 0)
    }
    tellJson(EVENT.answer, { key: r.key, ...answer })
  },
  follow(r) { location.assign(`webcal://${location.host}${new URL(r.path, location.href).pathname}`) },
  // Only to this site: the browser sends this page's Origin, which such a route checks.
  submit(r) {
    const url = URL.canParse(r.path, location.href) ? new URL(r.path, location.href) : null
    if (!url || url.origin !== location.origin) return console.error(JSON.stringify({ stage: 'submit', detail: r.path.slice(0, 200) }))
    const form = Object.assign(document.createElement('form'), { method: 'post', action: url.pathname + url.search })
    document.body.append(form)
    form.submit()
  },
  call(r) { if (/^[+]?\d{3,15}$/.test(r.path)) location.assign(`tel:${r.path}`) },
  sound(r) {
    if (r.method === 'load') { const track = JSON.parse(r.body); sound.load(track, tape.file(track.file)) }
    else if (r.method === 'play') sound.play(r.body ? Number(r.body) : undefined)
    else if (r.method === 'pause') sound.pause()
    else if (r.method === 'seek') sound.seek(Number(r.body))
    else sound.stop()
  },
  tape(r) {
    if (r.method === 'open') tape.open()
    else if (r.method === 'start') tape.start(Number(r.body))
    else if (r.method === 'stop') tape.stop()
    else tape.drop()
  },
  later: r => setTimeout(() => tellJson(EVENT.answer, { key: r.key, status: 200, body: '' }), Number(r.body)),
  count(r) {
    clearInterval(counting)
    const end = Date.now() + Number(r.body) * 1000
    if (!Number(r.body)) return
    counting = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      if (!left) clearInterval(counting)
      tell(EVENT.count, String(left))
    }, 1000)
  },
  timer: r => clocks.add(r.key, r.body, Number(r.method)),
  film: r => r.body ? film.show(JSON.parse(r.body)) : film.close(),
  awake: r => awake(r.method === 'on'),
  look: r => showPhotos(JSON.parse(r.body), by => tell(EVENT.key, by < 0 ? 'ShowPrevious' : 'ShowNext'), key => tell(EVENT.key, `ViewerTool:${key}`)),
  // With no signal, `online` does it.
  soon: () => setTimeout(() => { if (navigator.onLine) tell(EVENT.look, 'back') }, 5_000),
  write: r => changes.add(r),
  keep: r => saved.set(r.key, r.body),
  recall(r) {
    const body = saved.get(r.key)
    tellJson(EVENT.kept, { key: r.key, status: body === null ? 404 : 200, body: body ?? '' })
  },
}
function carry(r) {
  const op = ops[r.op] ?? own.ops?.[r.op]
  if (op) op(r)
  else console.error(JSON.stringify({ stage: 'request', detail: `unknown op ${r.op}` }))
}

addEventListener('keydown', e => {
  if (!undo.hidden && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey &&
      e.key.toLowerCase() === 'z' && !document.querySelector('dialog[open]') &&
      !e.target.closest?.('input,textarea,select,[contenteditable]')) {
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) restore.click()
    return
  }
  if (form.isOpen() || e.target === box || e.target.closest?.('dialog[open],#native,#account') || e.metaKey || e.ctrlKey || e.altKey) return
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Escape'].includes(e.key)) {
    if (e.key !== 'Escape') { e.preventDefault(); e.stopPropagation() }
    tell(EVENT.key, e.key)
  }
}, true)

// Once scrolling stops, rows can come and go with the screen again.
let settling = 0
const settled = () => { clearTimeout(settling); settling = setTimeout(() => tell(EVENT.scroll, 'end'), 160) }
export function scrollPage(down) { dock.scroll(down); tell(EVENT.scroll, String(down)); settled() }
scrolling(document.getElementById('surface'), { scrolled: scrollPage, cancel: () => send(EV.blur), swiped: way => tell(EVENT.key, way) })

// Keeps the box above a phone's keyboard. Zooming in makes the view smaller too, and must not: the page would be squeezed out of sight.
const fit = () => { document.body.style.height = `${Math.round(visualViewport.height * visualViewport.scale)}px`; scrollTo(0, 0) }
visualViewport?.addEventListener('resize', fit)
// Safari's own pinch, which it doesn't always leave to touch-action.
document.addEventListener('gesturestart', e => e.preventDefault())

const id = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16))

// Starts an app. `keys` are what its address holds, `ops` does what only this app asks for, and
// `busy` says when a reload would lose something.
// The app is the page's own (`data-app`, from its folder in web/apps), unless `settings` names another.
export function begin(settings) {
  own = { app: document.documentElement.dataset.app, ...settings }
  saved = kept(own.app)
  // Changes wait on the device until the server has them.
  changes = outbox(own.app, {
    settled(write, answer) {
      // What couldn't be added goes back in the box to try again.
      if (write.again && answer.status >= 300) box.value = [write.again, box.value.trim()].filter(Boolean).join(', ')
      tellJson(EVENT.answer, { key: write.key, ...answer })
    },
    signedOut: () => tellJson(EVENT.answer, { key: 'signed out', status: 401, body: '' }),
    changed: showStatus,
  })
  clocks = timers(document.getElementById('timers'), { saved, changed: now => tellJson(EVENT.timed, now) })
  installed(() => form.isOpen() || holding() || fetching > 0 || (!!box.value && bar.className !== 'search') || changes.count() > 0 || sound.busy() || film.busy() || tape.busy() || clocks.busy() || !!own.busy?.())
  const name = document.getElementById('current-app').textContent
  if (own.theme) document.documentElement.dataset.theme = own.theme
  if (own.accent) document.documentElement.dataset.accent = own.accent
  let layout
  const preferences = display(saved, own.layouts, value => {
    layout = value
    if (app) tell(18, value)
  }, mode => {
    if (app) tell(19, mode)
  })
  bridge = menu(own.app, name, { saved, leave, display: preferences })
  shine = shining(saved, bridge.highlights)
  const left = sessionStorage.getItem(LEFT)
  if (left && !location.search && bridge.fromAnotherApp()) history.replaceState(null, '', left)
  keepPlace()
  const arrived = crossing.arrive(bridge.cameFrom(), bridge.app(own.app)?.long || name)
  const mayLose = () => tape.busy() || holding()
  const stopped = err => { arrived(); broken(err, mayLose); return true }
  start({
    captureScroll: true,
    // Safari's WebGPU copies an old picture over the words when a strip lies on the page. These pages don't need it, and
    // without it every browser draws them the same way.
    plain: true,
    onFail: stopped,
    onOpen(surface) {
      ({ app, send } = surface)
      watchOver({ frame: surface.frame, mayLose, repair() { document.body.style.height = ''; send() } })
      // A start for ids made on this page, that no other page has.
      app.event(EVENT.app, JSON.stringify({ app: own.app, theme: own.theme || '', accent: own.accent || '', zone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '', seed: id(), waiting: changes.count() }))
      if (layout) app.event(18, layout)
      app.event(19, document.documentElement.dataset.motion || (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Minimal' : 'Gentle'))
      app.event(EVENT.widths, widths())
      app.event(EVENT.clock, clock())
      sayNow()
      app.event(EVENT.place, placeInAddress())
      showStatus()
      clocks.begin()
      changes.start()
      // Once what it opened on is drawn.
      requestAnimationFrame(() => requestAnimationFrame(arrived))
    },
    onFrame() { app?.requests().forEach(r => queueMicrotask(() => carry(r))) },
  }).catch(err => { arrived(); if (/^Graphics/.test(err.message)) stopped(err); else unopened(err); lookForRelease() })
}
