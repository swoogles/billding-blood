// Watches one video on top of the page, and plays a part of it round and round: see kit/film.blood. The whole file is
// kept on the device (files.js), so going back to the start of a part is instant.
import { fetchWhole, keptFile } from './files.js'

// The shortest part worth repeating, how far a nudge moves an end, and how much is repeated when only its start is known.
const SHORTEST = .5, NUDGE = .5, USUAL = 8
const SPEEDS = [[1, '1×'], [.75, '¾×'], [.5, '½×']]
const WHY = { 0: "No connection, and this video isn't on this device yet.", 401: 'Sign in to watch this.', 404: "That video isn't there any more." }

const tenths = t => Math.round(t * 10) / 10
// "1:04", or "1:04.5" between seconds.
export const clock = t => { const n = Math.round(t * 10), s = Math.floor(n / 10); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${n % 10 ? `.${n % 10}` : ''}` }

function make(tag, about = {}, ...inside) {
  const el = Object.assign(document.createElement(tag), about)
  if (about.label) el.setAttribute('aria-label', about.label)
  el.append(...inside)
  return el
}
const button = (text, onclick, about) => make('button', { type: 'button', textContent: text, onclick, ...about })

// `share` passes on a link, `closed` hears it was closed, `moved` which part is playing (or null), and `saved` keeps where they were.
export function films({ share, closed, moved, saved }) {
  let open = null

  function show(film) {
    close()
    const video = make('video', { controls: true, playsInline: true, preload: 'auto', hidden: true })
    const note = make('p', { className: 'about', role: 'status', textContent: 'Opening…' })
    const part = make('div', { className: 'part' }), speeds = make('div', { className: 'speeds', role: 'group', label: 'Speed' })
    const panel = make('dialog', { id: 'film' },
      make('header', {}, make('h2', { id: 'film-title', textContent: film.title }), button('Close', () => panel.close())),
      video, note, part, make('footer', { hidden: true }, speeds, button('Share this part', pass)))
    panel.setAttribute('aria-labelledby', 'film-title')

    // `loop` is [from, to]. `mark` is where one is to start, until its end is known.
    let loop = film.clip?.to != null ? [film.clip.from, film.clip.to] : null, mark = null, url = '', frame = 0
    const place = `film ${film.key} ${film.version}`
    const end = () => video.duration || Infinity
    const jump = t => { video.currentTime = Math.max(0, t) }
    const play = () => video.play().catch(err => { if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') console.error(JSON.stringify({ stage: 'film-play', key: film.key, detail: String(err) })) })

    function set(next, at) {
      loop = next?.map(tenths) ?? null
      mark = null
      moved(loop)
      draw()
      if (loop && at !== undefined) { jump(at); play() }
    }
    // Moving the start plays from there, and moving the end plays up to it, to hear whether it's right.
    const start = by => { const a = Math.max(0, Math.min(loop[0] + by, loop[1] - SHORTEST)); set([a, loop[1]], a) }
    const finish = by => { const b = Math.min(end(), Math.max(loop[1] + by, loop[0] + SHORTEST)); set([loop[0], b], Math.max(loop[0], b - 2)) }
    function here() {
      const now = video.currentTime
      const [a, b] = now >= mark + SHORTEST ? [mark, now] : now <= mark - SHORTEST ? [now, mark] : [Math.max(0, Math.min(mark, end() - SHORTEST)), Math.min(end(), mark + USUAL)]
      set([a, b], a)
    }
    const nudges = (name, at, move) => make('span', { className: 'nudge', role: 'group', label: name },
      make('small', { textContent: name }), button('−', () => move(-NUDGE), { label: `${name} half a second earlier` }),
      make('output', { textContent: clock(at) }), button('+', () => move(NUDGE), { label: `${name} half a second later` }))
    function draw() {
      const had = document.activeElement?.getAttribute('aria-label')
      if (loop) part.replaceChildren(nudges('Start', loop[0], start), nudges('End', loop[1], finish), button('Stop repeating', () => set(null)))
      else if (mark !== null) part.replaceChildren(make('span', { textContent: `Repeat from ${clock(mark)}` }), button('To here', here, { className: 'primary' }), button('Cancel', () => { mark = null; draw() }))
      else part.replaceChildren(button('Repeat from here', () => { mark = tenths(video.currentTime); draw() }))
      if (had) part.querySelector(`[aria-label="${had}"]`)?.focus()
    }
    function pass() {
      const [a, b] = loop ?? [mark ?? Math.floor(video.currentTime)]
      const to = new URL(film.link, location.href)
      to.searchParams.set('from', a)
      if (b !== undefined) to.searchParams.set('to', b)
      share(to.pathname + to.search, `${film.title} · ${b === undefined ? `from ${clock(a)}` : `${clock(a)}–${clock(b)}`}`)
    }
    for (const [rate, text] of SPEEDS) {
      const b = button(text, () => { video.playbackRate = rate; for (const o of speeds.children) o.setAttribute('aria-pressed', o === b) }, { label: `${text} speed` })
      b.setAttribute('aria-pressed', rate === 1)
      speeds.append(b)
    }

    // Checked at every frame, since `timeupdate` comes only a few times a second. It leaves a paused video wherever it's put.
    const round = () => { if (loop && !video.paused && video.currentTime >= loop[1]) jump(loop[0]) }
    const tick = () => { round(); frame = requestAnimationFrame(tick) }
    video.ontimeupdate = () => { round(); keep() }
    video.onended = () => { if (loop) { jump(loop[0]); play() } else saved.set(place, '') }
    video.onpause = () => keep(true)
    let last = 0
    function keep(now) {
      const at = Math.floor(video.currentTime)
      if (!now && Math.abs(at - last) < 2) return
      last = at
      saved.set(place, at >= 5 && at < end() - 5 ? String(at) : '')
    }
    video.onerror = () => {
      if (!url) return
      console.error(JSON.stringify({ stage: 'film', key: film.key, detail: video.error?.message ?? '' }))
      note.hidden = false
      note.textContent = "This browser can't play it."
    }
    video.onloadedmetadata = () => {
      if (loop && loop[1] > video.duration) set(loop[0] + SHORTEST < video.duration ? [loop[0], video.duration] : null)
      jump(film.clip?.from ?? Number(saved.get(place) || 0))
      play()
    }

    function use(blob) {
      url = URL.createObjectURL(blob)
      video.src = url
      video.hidden = panel.querySelector('footer').hidden = false
      note.hidden = true
      draw()
      tick()
    }
    const gone = new AbortController()
    async function load() {
      const had = await keptFile(film.key)
      if (had?.version === film.version) return had.blob
      note.textContent = 'Saving to this device…'
      const { status, blob } = await fetchWhole(film, n => { note.textContent = `Saving to this device… ${n}%` }, gone.signal)
      if (blob) return blob
      // An older one is better than none.
      if (had) return had.blob
      if (!gone.signal.aborted) note.textContent = WHY[status] ?? "It couldn't be loaded. Close it and try again."
      return null
    }
    load().then(blob => { if (blob && open === panel) use(blob) })

    panel.onclose = () => {
      cancelAnimationFrame(frame)
      if (url) keep(true)
      gone.abort()
      video.pause()
      const old = url
      url = ''
      video.removeAttribute('src')
      if (old) URL.revokeObjectURL(old)
      panel.remove()
      if (open === panel) { open = null; closed() }
    }
    open = panel
    document.body.append(panel)
    panel.showModal()
  }
  // Without saying so, since the app asked.
  function close() { const panel = open; open = null; panel?.close() }
  return { show, close, busy: () => !!open }
}
