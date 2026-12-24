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

// Where the video is in the longer thing it's part of, such as the song it was danced to (kit.Within): a bar for the
// whole of it with the video's stretch and the marks on it, and the marks the video reaches as buttons that go there.
// `go(t, play)` moves the video to its own time `t`.
function within({ name, offset, length, track, marks }, video, go) {
  let whole = length > 0 ? length : 0
  const now = make('strong'), mark = make('span'), cover = make('small')
  const stretch = make('span', { className: 'covered' }), head = make('span', { className: 'now' })
  const bar = make('div', { className: 'track' }, stretch, head)
  const ticks = marks.map(m => bar.appendChild(make('i', { title: m.name })))
  const jumps = make('div', { className: 'marks', role: 'group', label: `Go to a part of the ${name.toLowerCase()}` })
  const el = make('div', { className: 'within', role: 'group', label: `Where this is in the ${name.toLowerCase()}` },
    make('p', {}, now, mark, cover), bar, jumps)
  bar.setAttribute('aria-hidden', 'true')
  if (!whole && track) keptFile(track).then(kept => {
    if (!kept) return
    const audio = new Audio(), url = URL.createObjectURL(kept.blob)
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => { if (isFinite(audio.duration)) whole = audio.duration; URL.revokeObjectURL(url); drawn = '' }
    audio.onerror = () => URL.revokeObjectURL(url)
    audio.src = url
  })
  const at = t => t < 0 ? `−${clock(-t)}` : clock(t)
  let drawn = '', reach = []
  bar.onclick = e => {
    const box = bar.getBoundingClientRect(), t = (e.clientX - box.left) / box.width * span()
    const d = video.duration || 0
    go(Math.max(0, Math.min(d, t - offset)), !video.paused)
  }
  // How long the bar stands for: the whole song once it's known, else as far as anything on it.
  const span = () => Math.max(whole, offset + (video.duration || 0), ...marks.map(m => m.at + 4), 1)
  function draw() {
    const d = video.duration || 0, t = offset + video.currentTime, all = span()
    const key = `${Math.round(t * 10)} ${d} ${all}`
    if (key === drawn) return
    const first = drawn === '' || !drawn.endsWith(` ${d} ${all}`)
    drawn = key
    const current = marks.filter(m => m.at <= t + .05).pop()
    now.textContent = t < 0 ? `Before the ${name.toLowerCase()} ` : `${name} ${at(t)} `
    mark.textContent = current && t >= 0 ? `${current.name} ` : ''
    head.style.left = `${Math.max(0, Math.min(100, t / all * 100))}%`
    if (!first || !d) return
    const a = Math.max(0, offset), b = Math.min(all, offset + d)
    cover.textContent = `This video is ${at(a)}–${at(b)} of ${whole ? clock(whole) : `the ${name.toLowerCase()}`}`
    stretch.style.left = `${a / all * 100}%`
    stretch.style.width = `${Math.max(0, b - a) / all * 100}%`
    marks.forEach((m, i) => { ticks[i].style.left = `${m.at / all * 100}%`; ticks[i].classList.toggle('out', m.at < a || m.at > b) })
    const inside = marks.filter(m => m.at >= a - .05 && m.at <= b)
    if (inside.map(m => m.at).join() === reach.join()) return
    reach = inside.map(m => m.at)
    jumps.replaceChildren(...inside.map(m => button(m.name, () => go(Math.max(0, m.at - offset), true), { label: `${m.name}, ${name.toLowerCase()} ${clock(m.at)}` })))
  }
  return { el, draw }
}

// `share` passes on a link, `closed` hears it was closed, `moved` which part is playing (or null), `measured` how long
// it is, and `saved` keeps where they were.
export function films({ share, closed, moved, measured, saved }) {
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
      const w = film.within, inWhole = w && w.offset + a >= 0 ? ` (${w.name.toLowerCase()} ${clock(w.offset + a)}${b === undefined ? '' : `–${clock(w.offset + b)}`})` : ''
      share(to.pathname + to.search, `${film.title} · ${b === undefined ? `from ${clock(a)}` : `${clock(a)}–${clock(b)}`}${inWhole}`)
    }
    for (const [rate, text] of SPEEDS) {
      const b = button(text, () => { video.playbackRate = rate; for (const o of speeds.children) o.setAttribute('aria-pressed', o === b) }, { label: `${text} speed` })
      b.setAttribute('aria-pressed', rate === 1)
      speeds.append(b)
    }

    const whole = film.within ? within(film.within, video, (t, go) => { jump(t); if (go) play() }) : null
    if (whole) part.before(whole.el)
    // Room for what the app shows in step with the video, such as where everyone is.
    part.before(make('div', { className: 'beside' }))

    // Checked at every frame, since `timeupdate` comes only a few times a second. It leaves a paused video wherever it's put.
    const round = () => { if (loop && !video.paused && video.currentTime >= loop[1]) jump(loop[0]) }
    const tick = () => { round(); whole?.draw(); frame = requestAnimationFrame(tick) }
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
      if (isFinite(video.duration)) measured?.(film.key, video.duration)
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
