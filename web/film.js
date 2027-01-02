// Watches one video on top of the page, and plays a part of it round and round: see dance_ui/film.blood. Usually the whole
// file is kept on the device (files.js), so going back to the start of a part is instant. A streamed one is played from
// a short-lived link instead, and nothing of it is kept.
import { fetchWhole, keptFile } from './files.js'
import { counter, keptCounts, keepCounts, ordinal, STYLES, PLACES, CORNERS, WIDE } from './counts.js'

// The shortest part worth repeating, the default coarse and fixed fine steps, and the part length when only its start is known.
const SHORTEST = .5, DEFAULT_NUDGE = .5, FINE = .1, USUAL = 8
// The speeds the button on the bar goes round.
const SPEEDS = [[1, '1×'], [.75, '¾×'], [.5, '½×']]
const WHY = { 0: "No connection, and this video isn't on this device yet.", 401: 'Sign in to watch this.', 404: "That video isn't there any more.", 423: 'Unlock to watch this.' }
// A streamed link is replaced this long before it runs out, and one that fails is asked for again this often before giving up.
// A link with less than EARLY to run is replaced at half its life, so a short one isn't asked for again at once.
const EARLY = 30_000, AGAIN = 3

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

// Which part of the longer thing the video is in, such as the song it was danced to (kit.Within), over the picture, with
// buttons either side that hop to the part before or after. `go(t, play)` moves the video to its own time `t`. `ticks`
// are where the parts the video reaches begin, as fractions of it, for its bar.
function within({ name, offset, marks }, video, go) {
  const sorted = [...marks].sort((a, b) => a.at - b.at)
  const said = make('span', { className: 'mark' })
  const back = button('‹', () => hop(-1), { label: `The part of the ${name.toLowerCase()} before` })
  const on = button('›', () => hop(1), { label: `The next part of the ${name.toLowerCase()}` })
  const el = make('span', { className: 'hops', role: 'group', label: `Where this is in the ${name.toLowerCase()}` }, back, said, on)
  // The marks before and after now that the video reaches. Back goes to the start of the one playing, unless that's only just gone by.
  const songAt = () => offset + video.currentTime
  const reached = m => m && m.at - offset >= -.05 && m.at - offset <= (video.duration || 0)
  function targets() {
    const t = songAt(), i = sorted.findLastIndex(m => m.at <= t + .05)
    const back = i < 0 ? null : t - sorted[i].at > 2 ? sorted[i] : sorted[i - 1]
    return [reached(back) ? back : null, reached(sorted[i + 1]) ? sorted[i + 1] : null]
  }
  function hop(by) {
    const m = targets()[by < 0 ? 0 : 1]
    if (m) go(Math.max(0, m.at - offset), !video.paused)
  }
  let drawn = ''
  function draw() {
    const t = songAt(), current = sorted.filter(m => m.at <= t + .05).pop(), [before, after] = targets()
    const key = `${current?.name} ${!before} ${!after}`
    if (key === drawn) return
    drawn = key
    said.textContent = current && t >= 0 ? current.name : ''
    back.disabled = !before
    on.disabled = !after
  }
  const ticks = () => { const d = video.duration || 0; return d ? sorted.map(m => (m.at - offset) / d).filter(x => x > 0 && x < 1) : [] }
  return { el, draw, ticks }
}

// Where a streamed film's path says to play it from, as { status, url, seconds }. Never kept: the link is private.
async function linkTo(path, stop) {
  try {
    const r = await fetch(path, { cache: 'no-store', signal: stop })
    if (!r.ok) return { status: r.status }
    const { url, seconds } = await r.json()
    return url ? { status: 200, url, seconds: seconds > 0 ? seconds : 60 } : { status: 502 }
  } catch { return { status: 0 } }
}

// A film grows out of where it was opened from, such as its row in a list, and shrinks back into it, unless motion is
// turned down: how long each takes, in milliseconds.
const GROW = 320, SHRINK = 260
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'Minimal'
// The whole screen clipped to `el`'s box, for the panel to grow from or shrink to.
function clipTo(el) {
  const r = el?.isConnected && el.getBoundingClientRect()
  if (!r || !r.width || r.bottom < 0 || r.top > innerHeight) return null
  return `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px round 14px)`
}
const WHOLE = 'inset(0px 0px 0px 0px round 0px)'

// How far two quick taps on a side of the picture hop, in seconds, and how quick they must be, in milliseconds.
const HOP = 5, TAPS = 300
// How far a finger goes across the picture, in pixels, to step to the film before or after. A finger going round
// at least ROUND of a circle, and DRAWN pixels, draws a loop.
const SWIPE = 60, ROUND = 1.6 * Math.PI, DRAWN = 80

// "1.2 s", or as a clock from a minute.
const lasting = t => t < 60 ? `${tenths(t)} s` : clock(t)

// The player's look, web/film.css beside this file: loaded once by the player itself, so every page that uses it looks the same.
function looked() {
  if (document.querySelector('link[data-film]')) return
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('film.css', import.meta.url).href })
  link.dataset.film = ''
  document.head.append(link)
}

// `share` passes on a link, `closed` hears it was closed, `moved` which part is chosen (or null), `measured` how long
// it is, `recounted` where its counts were moved to begin, `stepped` asks for the one before (-1) or after (1), `acted`
// does one of the film's `actions` to the part chosen, `tool` one of its `tools` to the film, and `saved` keeps where they were.
// `origin` finds what a film was opened from, to grow out of and shrink back into, and `localError` hears that a film's `local`
// file (played from its own link, never over the network) won't play. A film with `keepOnStop` keeps its part when Stop is
// pressed: Stop only stops it repeating, and Resume or Clear (✕ on the part) come after. `denied` hears that a streamed film's
// link was refused for good (401 or 404), after the film has stopped; a renewed link keeps where it was, its speed and whether it's paused.
export function films({ share, closed, moved, measured, recounted, stepped, acted, tool, saved, origin, remembered, localError, denied }) {
  looked()
  let open = null

  function show(film) {
    // Stepping from one to the next doesn't grow or shrink.
    const stepping = !!open
    close(true)
    const nudge = film.nudge ?? DEFAULT_NUDGE
    // A `local` file is played from its own link and nothing else: no keeping, no link, no retry, no expiry.
    const local = !!film.local, streamed = !local && !!film.stream
    // Its controls are these, not the browser's: the browser's own full screen shows nothing but the video, and not every
    // browser lets a page hide that button. Full screen here is of the screen around it, with the counts over the picture.
    const video = make('video', { playsInline: true, preload: streamed ? 'metadata' : 'auto', hidden: true })
    // What's let go of when the film is, such as its listeners.
    const listening = new AbortController()
    const atTop = make('div', { className: 'over' })
    const playing = button('▶', () => video.paused ? play() : video.pause(), { label: 'Play', className: 'play' })
    const seek = make('input', { type: 'range', min: 0, max: 1, step: .1, value: 0, label: 'Where in the video' })
    const shown = make('output', { className: 'time' })
    const full = button('⛶', () => fullScreen(!isFull()), { label: 'Full screen', className: 'full-screen' })
    // Everything else, in a sheet over the picture: sharing, the app's tools, the counts, and the films either side.
    const more = button('⋯', () => { sheet.hidden = !sheet.hidden }, { label: 'More', className: 'more' })
    const sheet = make('div', { className: 'more-sheet', role: 'group', label: 'More', hidden: true })
    const chose = f => () => { sheet.hidden = true; f() }
    // The part chosen is on this bar, gold, with an end to drag either way. Loop repeats the eight playing when there are
    // counts, and else starts a part and ends it; with a part, it's Stop. With counts, the eights either side of the part
    // wait dashed on the bar, to add with a tap.
    const looping = button('⟲ Loop', () => loopPressed(), { label: 'Loop: start here', className: 'loop-button' })
    const stretch = make('span', { className: 'stretch' })
    const barFrom = make('button', { type: 'button', className: 'end from', textContent: '‹', label: 'Drag the loop start' })
    const barTo = make('button', { type: 'button', className: 'end to', textContent: '›', label: 'Drag the loop end' })
    const before = make('button', { type: 'button', className: 'ghost', textContent: '+8', label: 'Add the 8 before', hidden: true })
    const after = make('button', { type: 'button', className: 'ghost', textContent: '+8', label: 'Add the 8 after', hidden: true })
    // How fast it plays: each tap the next of SPEEDS, gold when slower than it was filmed.
    const speed = button('1×', () => {
      const i = (SPEEDS.findIndex(([rate]) => rate === video.playbackRate) + 1) % SPEEDS.length
      video.playbackRate = SPEEDS[i][0]
      drawSpeed()
    }, { className: 'speed' })
    const drawSpeed = () => {
      const [rate, text] = SPEEDS.find(([rate]) => rate === video.playbackRate) ?? SPEEDS[0]
      speed.textContent = text
      speed.setAttribute('aria-label', `Speed ${text}`)
      speed.classList.toggle('slow', rate < 1)
    }
    drawSpeed()
    // The time sits over the bar's right end, so the buttons have the row under it.
    const along = make('div', { className: 'along' }, seek, stretch, before, after, barFrom, barTo, shown)
    const controls = make('div', { className: 'controls' }, playing, looping, speed, along, make('span', { className: 'gap' }), more, full)
    // The loop: what it's called, and what can be done with it.
    const chip = make('div', { className: 'loop-chip', hidden: true })
    // Under the controls, just above the title: the part of the song with its hops, and the loop. In full screen, where
    // there's no title, they're over the picture instead.
    const info = make('div', { className: 'info' })
    // The player is the whole screen: the picture as high as it goes, its title under the controls, and under that only
    // what the app shows in step with it. ⛶ hides the title and the browser's own bars.
    const screen = make('div', { className: 'screen full' }, video, atTop, chip, sheet, controls)
    const note = make('p', { className: 'about', role: 'status', textContent: 'Opening…' })
    const panel = make('dialog', { id: 'film' }, screen,
      info, make('header', {}, button('✕', () => panel.shut(), { label: 'Close', className: 'close' }),
        make('div', {}, make('h2', { id: 'film-title', textContent: film.title }), ...(film.about ? [make('p', { className: 'about-line', textContent: film.about })] : []))),
      note)
    panel.setAttribute('aria-labelledby', 'film-title')
    if (film.link) sheet.append(button('Share this part', chose(() => pass())))
    sheet.append(...(film.tools ?? []).map(t => button(t.label, chose(() => tool?.(t.key)))))
    if (film.before || film.after) {
      const step = (by, text, label, on) => button(text, chose(() => stepped?.(by)), { label, disabled: !on })
      sheet.append(step(-1, '‹ Previous', 'Previous', film.before), step(1, 'Next ›', 'Next', film.after))
    }

    // `loop` is the part chosen, [from, to], going round. `mark` is where one is to start, until its end is known.
    // `repeat` is whether the part chosen goes round: it stops, but is kept, only under `keepOnStop`.
    let loop = film.clip?.to != null ? [film.clip.from, film.clip.to] : null, mark = null, url = '', frame = 0, repeat = true
    const repeating = () => !!loop && repeat
    const place = `film ${film.key} ${film.version}`
    const end = () => video.duration || Infinity
    const jump = t => { video.currentTime = Math.max(0, t) }
    // Play at the end starts again from the start, or from the part's: not every browser does so by itself, and some
    // stop just short of the end without saying it ended.
    const play = () => {
      if (video.ended || video.currentTime >= end() - .25) jump(loop ? loop[0] : 0)
      return video.play().catch(err => { if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') console.error(JSON.stringify({ stage: 'film-play', key: film.key, detail: String(err) })) })
    }

    // A time in the video as people say it: in the song's time when it's lined up with one (what the counts and the bar above
    // go by), or else the video's own. Before the song begins, that's its start.
    const inSong = t => clock(film.within ? Math.max(0, film.within.offset + t) : t)
    function set(next, at) {
      sections?.stop()
      if (!next) sections?.clearEdit()
      // The video's exact end can fall between tenths.
      const duration = end()
      loop = next?.map(t => t >= duration ? duration : Math.min(duration, tenths(t))) ?? null
      repeat = true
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
    function drawRange() {
      const d = video.duration
      stretch.hidden = barFrom.hidden = barTo.hidden = !loop || !(d > 0 && isFinite(d))
      if (stretch.hidden) before.hidden = after.hidden = true
      if (stretch.hidden) return
      const at = t => `${Math.max(0, Math.min(100, t / d * 100))}%`
      barFrom.style.left = stretch.style.left = at(loop[0])
      barTo.style.left = at(loop[1])
      stretch.style.width = `calc(${at(loop[1])} - ${at(loop[0])})`
      if (!counts) return
      const w = film.within.offset, a = Math.max(0, counts.eightAt(w + loop[0] - .05)[0] - w), b = Math.min(d, counts.eightAt(w + loop[1] + .05)[1] - w)
      before.hidden = loop[0] <= .05
      after.hidden = loop[1] >= d - .05
      Object.assign(before.style, { left: at(a), width: `calc(${at(loop[0])} - ${at(a)})` })
      Object.assign(after.style, { left: at(loop[1]), width: `calc(${at(b)} - ${at(loop[1])})` })
    }
    // Letting go of an end plays from the start moved, or up to the end. With counts it goes to the nearest eight.
    function drag(end, move) {
      end.title = `Arrow keys: ${FINE} s. Shift + arrow keys: ${nudge} s.`
      end.setAttribute('aria-description', end.title)
      end.onpointerdown = e => {
        end.setPointerCapture(e.pointerId)
        const box = end.parentNode.getBoundingClientRect(), d = video.duration
        const along = e => tenths(Math.max(0, Math.min(d, (e.clientX - box.left) / box.width * d)))
        end.onpointermove = e => {
          const t = along(e)
          loop = end === barFrom ? [Math.min(t, loop[1] - SHORTEST), loop[1]] : [loop[0], Math.max(t, loop[0] + SHORTEST)]
          loop = [Math.max(0, loop[0]), Math.min(d, loop[1])]
          drawRange()
        }
        end.onpointerup = end.onpointercancel = () => { end.onpointermove = end.onpointerup = null; if (counts) loop = toEights(loop); move(0) }
      }
      end.onkeydown = e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        move((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? nudge : FINE))
      }
    }
    drag(barFrom, by => start(by))
    drag(barTo, by => finish(by))
    // With counts, the eight playing now in the video's own time, or the one after it.
    function eight(after) {
      const w = film.within, [a, b] = counts.eightAt(w.offset + (after ? loop[1] + .05 : video.currentTime))
      return [Math.max(0, a - w.offset), Math.min(end(), b - w.offset)]
    }
    const thisEight = () => { const [a, b] = eight(); if (b - a >= SHORTEST) set([a, b], a) }
    const nextEight = () => { const [, b] = eight(true); if (b > loop[1]) set([loop[0], b]) }
    const eightBefore = () => { const w = film.within.offset, a = Math.max(0, counts.eightAt(w + loop[0] - .05)[0] - w); if (a < loop[0]) set([a, loop[1]], a) }
    before.onclick = () => eightBefore()
    after.onclick = () => nextEight()
    // A part's ends moved to the nearest eights, at least one eight long.
    function toEights([a, b]) {
      const w = film.within.offset, near = t => { const [s, e] = counts.eightAt(w + t); return (w + t - s < e - w - t ? s : e) - w }
      const from = Math.max(0, near(a)), to = Math.min(end(), near(b))
      return [from, to - from >= SHORTEST ? to : Math.min(end(), counts.eightAt(w + from + .05)[1] - w)]
    }
    // What a part is called: its eights when it's whole ones, else its times.
    function called([a, b]) {
      const w = film.within?.offset ?? 0, whole = t => { const [s, e] = counts.eightAt(w + t); return Math.min(Math.abs(w + t - s), Math.abs(e - w - t)) < .06 }
      if (!counts || !whole(a) || !whole(b)) return `⟲ ${inSong(a)} – ${inSong(b)} · ${lasting(b - a)}`
      const first = counts.eightOf(w + a + .05), last = counts.eightOf(w + b - .05)
      return `⟲ ${ordinal(first)}${last > first ? `–${ordinal(last)}` : ''} 8`
    }
    const doing = (film.actions ?? []).map(a => button(a.label, () => acted?.(a.key, loop), { className: 'act' }))
    // Optional saved ranges use this player's selection, handles, preview and playback clock.
    const sections = film.sections?.({ video, signal: listening.signal, button, make, play, jump, set, selection: () => loop })
    if (sections) {
      if (sections.action) doing.unshift(sections.action)
      info.after(sections.drawer)
    }
    function draw() {
      drawRange()
      drawLoopButton()
    }
    // ⟲: with counts, the eight playing; without, a part's start, then its end. With a part, letting it go.
    function loopPressed() {
      sections?.stop()
      if (repeating()) stopped()
      else if (loop) set(loop, loop[0])
      else if (counts) thisEight()
      else if (mark !== null) here()
      else { mark = tenths(video.currentTime); draw() }
    }
    // Stop under `keepOnStop` keeps the part and pauses it, and else clears it, as it always has.
    function stopped() {
      if (!film.keepOnStop) return set(null)
      repeat = false
      video.pause()
      draw()
    }
    function drawLoopButton() {
      looping.setAttribute('aria-label', repeating() ? 'Loop: stop' : loop ? 'Loop: resume' : counts ? 'Loop: repeat this 8' : mark !== null ? 'Loop: end here' : 'Loop: start here')
      looping.textContent = repeating() ? '■ Stop' : loop ? '⟲ Resume' : mark !== null ? '⟲ End here' : '⟲ Loop'
      along.classList.toggle('reaching', !!loop)
      looping.classList.toggle('on', repeating())
      looping.classList.toggle('marked', !loop && mark !== null)
      chip.hidden = !loop && mark === null
      // A part kept but not going round can be cleared, which forgets it.
      if (loop) chip.replaceChildren(make('span', { textContent: called(loop) }), ...doing, ...(repeating() ? [] : [button('✕', () => set(null), { label: 'Clear the loop' })]))
      else if (mark !== null) chip.replaceChildren(make('span', { textContent: `Loop from ${inSong(mark)}. Tap End here where it ends.` }), button('✕', () => { mark = null; draw() }, { label: 'Cancel the loop' }))
      queueMicrotask(fit)
    }
    function pass() {
      const [a, b] = loop ?? [mark ?? Math.floor(video.currentTime)]
      const to = new URL(film.link, location.href)
      to.searchParams.set('from', a)
      if (b !== undefined) to.searchParams.set('to', b)
      const w = film.within, inWhole = w && w.offset + a >= 0 ? ` (${w.name.toLowerCase()} ${clock(w.offset + a)}${b === undefined ? '' : `–${clock(w.offset + b)}`})` : ''
      share(to.pathname + to.search, `${film.title} · ${b === undefined ? `from ${clock(a)}` : `${clock(a)}–${clock(b)}`}${inWhole}`)
    }

    const whole = film.within?.marks.length ? within(film.within, video, (t, go) => { jump(t); if (go) play() }) : null
    // Counts in eights over the picture, when the song's beat is known: a bouncing ball, or, for an admin, the way this
    // device last chose.
    const beats = film.within?.beats
    const counts = beats ? counter(screen, { beats, marks: film.within.marks }) : null
    let corner = 'tr'
    if (counts && !film.admin) {
      counts.set('bounce', 'eight')
      if (beats.movable) sheet.prepend(make('div', { className: 'counts-pick', role: 'group', label: 'Counts' }, button('Counts off?', chose(() => recount(true)))))
      queueMicrotask(fit)
    } else if (counts) {
      const kept = keptCounts()
      const style = make('select', { label: 'Counts' }), place = make('select', { label: 'Where in the song' }), at = make('select', { label: 'Which corner' })
      style.append(new Option('No counts', ''), ...STYLES.map(([id, said]) => new Option(said, id)))
      place.append(...PLACES.map(([id, said]) => new Option(said, id)))
      at.append(...CORNERS.map(([id, said]) => new Option(said, id)))
      style.value = kept.style
      place.value = kept.place
      at.value = corner = kept.corner
      const shown = () => {
        place.hidden = !style.value || style.value === 'phrase'
        at.hidden = !style.value
        corner = at.value
        // The long ones go across the picture, so only top or bottom matters for them; the side is kept for the others.
        const across = WIDE.has(style.value), side = corner[1]
        at.replaceChildren(...(across ? [[`t${side}`, 'Across the top'], [`b${side}`, 'Across the bottom']] : CORNERS).map(([id, said]) => new Option(said, id)))
        at.value = corner
        counts.set(style.value, place.value)
        keepCounts(style.value, place.value, corner)
        fit()
      }
      style.onchange = place.onchange = at.onchange = shown
      const pick = make('div', { className: 'counts-pick', role: 'group', label: 'Counts' }, style, place, at)
      sheet.prepend(pick)
      if (beats.movable) pick.append(button('Counts off?', chose(() => recount(true))))
      queueMicrotask(shown)
    }
    // A leader moves where the 1 falls, by a beat at a time, seeing it on the picture, then keeps it for everyone. A tap on
    // the counts opens it too, in full screen as well.
    let kept = counts?.firsts()
    // The song's time, which the counts go by.
    const songTime = () => film.within.offset + video.currentTime
    const said = make('span', { role: 'status' })
    const fixing = make('div', { className: 'recount', role: 'group', label: 'Move the counts', hidden: true },
      make('strong', { textContent: 'Move the 1' }), said,
      make('span', { className: 'by beats' }, button('−1', () => shift(-1), { label: 'The 1 a beat earlier' }), button('+1', () => shift(1), { label: 'The 1 a beat later' })),
      make('span', { className: 'by' }, button('Save for everyone', everyone, { className: 'primary' }), button('Cancel', () => recount(false))))
    // In a medley, the 1 of the song playing.
    function shift(by) {
      const t = songTime(), i = counts.index(t)
      counts.move(by, t)
      // The nearest way round the eight: two later rather than six earlier.
      let off = ((Math.round((counts.firsts()[i] - kept[i]) / counts.beatAt(t)) % 8) + 8) % 8
      if (off > 4) off -= 8
      said.textContent = off ? `${Math.abs(off)} ${Math.abs(off) === 1 ? 'beat' : 'beats'} ${off > 0 ? 'later' : 'earlier'}` : 'As it was'
    }
    function recount(on) {
      if (!on) counts.reset(kept)
      said.textContent = on ? 'Play it and watch the 1' : ''
      fixing.hidden = !on
      if (on) putFixing()
    }
    // Under the video, or in full screen over the picture below the counts, so they can be watched as it moves.
    function putFixing() {
      if (screen.classList.contains('full')) screen.append(fixing)
      else screen.after(fixing)
      fit()
    }
    function everyone() {
      const now = counts.firsts()
      now.forEach((first, i) => { if (first !== kept[i]) recounted?.(film.key, first) })
      kept = now
      recount(false)
    }
    if (counts && beats.movable) {
      screen.after(fixing)
      const box = screen.querySelector('.counts')
      box.classList.add('movable')
      box.title = 'Counts off? Tap to move the 1'
      box.onclick = () => recount(fixing.hidden)
    }
    // Under the controls, just above the title: the part of the song and its hops, then the loop.
    info.append(...(whole ? [whole.el] : []), chip)
    // Full screen is the same player with the browser's own bars hidden. A browser that can't (an iPhone's) already has
    // the player over the whole page, so it only says it did.
    const isFull = () => !!(document.fullscreenElement ?? document.webkitFullscreenElement) || panel.classList.contains('faux')
    function fullScreen(on) {
      if (!on) {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
        else if (document.webkitFullscreenElement) document.webkitExitFullscreen()
        panel.classList.remove('faux')
      } else if (panel.requestFullscreen) panel.requestFullscreen().catch(() => panel.classList.add('faux'))
      else if (panel.webkitRequestFullscreen) panel.webkitRequestFullscreen()
      else panel.classList.add('faux')
      full.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen')
    }
    // A tap on the picture plays or pauses it, once it's clear no second tap is coming. Two quick taps on its left or
    // right third hop back or ahead HOP seconds, and each tap after them another HOP; two in the middle go to full
    // screen or back.
    const hopped = make('span', { className: 'hopped', hidden: true })
    screen.append(hopped)
    let taps = 0, lastTap = 0, side = 0, tapping = 0, hops = 0, showing = 0
    // A finger drawn across the picture steps to the film before or after, where there is one. One drawn round, most of
    // a circle, loops the eight playing (or USUAL seconds from here), or lets a loop go; a gold trail follows it.
    const ink = make('canvas', { className: 'ink' })
    screen.append(ink)
    let path = null, swiped = false, faded = 0
    // How far round a finger went about the middle of where it went, in radians, and how far it went.
    function turning(points) {
      const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length
      let turned = 0, long = 0
      for (let i = 1; i < points.length; i++) {
        let d = Math.atan2(points[i][1] - cy, points[i][0] - cx) - Math.atan2(points[i - 1][1] - cy, points[i - 1][0] - cx)
        if (d > Math.PI) d -= 2 * Math.PI
        if (d < -Math.PI) d += 2 * Math.PI
        turned += d
        long += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
      }
      return { turned: Math.abs(turned), long }
    }
    function trail(points, alpha) {
      const box = screen.getBoundingClientRect(), g = ink.getContext('2d')
      if (ink.width !== screen.clientWidth || ink.height !== screen.clientHeight) { ink.width = screen.clientWidth; ink.height = screen.clientHeight }
      g.clearRect(0, 0, ink.width, ink.height)
      if (!points || alpha <= 0) return
      Object.assign(g, { strokeStyle: `rgba(255,183,3,${alpha})`, lineWidth: 8, lineCap: 'round', lineJoin: 'round', shadowColor: '#ffb703', shadowBlur: 12 })
      g.beginPath()
      points.forEach(([x, y], i) => i ? g.lineTo(x - box.left, y - box.top) : g.moveTo(x - box.left, y - box.top))
      g.stroke()
    }
    function fade(points) {
      const from = performance.now()
      cancelAnimationFrame(faded)
      const step = now => { const a = 1 - (now - from) / 600; trail(points, a); if (a > 0) faded = requestAnimationFrame(step) }
      faded = requestAnimationFrame(step)
    }
    function drewLoop() {
      if (loop) loopPressed()
      else if (counts) thisEight()
      else { const now = tenths(video.currentTime); set([now, Math.min(end(), now + USUAL)], now) }
      const spun = make('span', { className: 'spun', textContent: '⟲' })
      screen.append(spun)
      setTimeout(() => spun.remove(), 800)
    }
    video.onpointerdown = e => { path = [[e.clientX, e.clientY]]; video.setPointerCapture?.(e.pointerId) }
    video.onpointermove = e => {
      if (!path) return
      path.push([e.clientX, e.clientY])
      if (path.length > 8 && turning(path).turned > Math.PI / 2) trail(path, 1)
    }
    video.onpointerup = video.onpointercancel = () => {
      const drawn = path
      path = null
      if (!drawn || drawn.length < 2) return
      const { turned, long } = turning(drawn), dx = drawn.at(-1)[0] - drawn[0][0], dy = drawn.at(-1)[1] - drawn[0][1]
      if (turned >= ROUND && long >= DRAWN) { swiped = true; fade(drawn); drewLoop(); return }
      if (turned > Math.PI / 2) fade(drawn)
      if (Math.abs(dx) < SWIPE || Math.abs(dy) > Math.abs(dx)) return
      swiped = true
      const by = dx < 0 ? 1 : -1
      if (by < 0 ? film.before : film.after) stepped?.(by)
    }
    video.onclick = e => {
      if (swiped) { swiped = false; return }
      if (!sheet.hidden) { sheet.hidden = true; return }
      const box = video.getBoundingClientRect(), x = (e.clientX - box.left) / box.width
      const here = x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0
      const soon = e.timeStamp - lastTap < TAPS && here === side
      lastTap = e.timeStamp
      side = here
      taps = soon ? taps + 1 : 1
      clearTimeout(tapping)
      if (taps === 1) { tapping = setTimeout(() => video.paused ? play() : video.pause(), TAPS); return }
      if (!here) { if (taps === 2) fullScreen(!isFull()); return }
      hops = taps === 2 ? 1 : hops + 1
      sections?.stop()
      jump(Math.min(end(), video.currentTime + here * HOP))
      hopped.textContent = here < 0 ? `« ${hops * HOP} s` : `${hops * HOP} s »`
      hopped.className = `hopped ${here < 0 ? 'back' : 'ahead'}`
      hopped.hidden = false
      clearTimeout(showing)
      showing = setTimeout(() => { hopped.hidden = true }, 700)
    }
    // The controls: play, where it is, how long it is, and full screen.
    let dragging = false
    seek.oninput = () => { sections?.stop(); dragging = true; jump(Number(seek.value)); drawControls() }
    seek.onchange = () => { dragging = false }
    const plainClock = t => { const s = Math.floor(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
    function drawControls() {
      const d = video.duration > 0 && isFinite(video.duration) ? video.duration : 0
      seek.max = d || 1
      if (!dragging) seek.value = video.currentTime
      shown.textContent = `${plainClock(video.currentTime)} / ${plainClock(d)}`
    }
    const drawPlaying = () => {
      playing.textContent = video.paused ? '▶' : '❚❚'
      playing.setAttribute('aria-label', video.paused ? 'Play' : 'Pause')
    }
    video.addEventListener('play', drawPlaying, { signal: listening.signal })
    video.addEventListener('pause', drawPlaying, { signal: listening.signal })
    panel.onfullscreenchange = panel.onwebkitfullscreenchange = () => {
      full.setAttribute('aria-label', isFull() ? 'Leave full screen' : 'Full screen')
      fit()
    }

    // The counts go in the corner of the picture they chose, and the buttons over it in the other top corner. In full
    // screen the picture may be a strip across the middle, so they go by its corners and not the screen's: just outside
    // it where the black band beside it has room, so they cover none of it, and else just inside.
    function fit() {
      // The controls are over the bottom of the screen.
      const full = screen.classList.contains('full'), CONTROLS = full ? controls.offsetHeight : 0
      const W = screen.clientWidth, H = full ? screen.clientHeight : video.offsetHeight
      const box = screen.querySelector('.counts')
      const left = corner[1] === 'l', low = corner[0] === 'b'
      const across = box && !box.hidden && box.classList.contains('wide')
      // The picture is as high as it goes: at the top, just under counts that go across.
      const high = true, under = across && !low ? box.offsetHeight + 4 : 0
      Object.assign(video.style, high ? { height: `${H - under}px`, marginTop: `${under}px`, objectPosition: '50% 0%' } : { height: '', marginTop: '', objectPosition: '' })
      let x = 0, y = 0, w = W, h = H
      if (full && video.videoWidth && video.videoHeight) {
        const k = Math.min(W / video.videoWidth, (H - under) / video.videoHeight)
        w = video.videoWidth * k; h = video.videoHeight * k; x = (W - w) / 2; y = high ? under : (H - h) / 2
      }
      chip.style.bottom = `${(full ? CONTROLS : controls.offsetHeight) + 8}px`
      sheet.style.bottom = chip.style.bottom
      const put = (el, onLeft, under) => {
        const tall = el.offsetHeight
        const top = !under ? (y >= tall + 16 ? y - tall - 8 : y + 8) : (H - y - h - CONTROLS >= tall + 16 ? y + h + 8 : Math.min(y + h, H - CONTROLS) - tall - 8)
        Object.assign(el.style, { top: `${top}px`, bottom: 'auto', left: onLeft ? `${x + 8}px` : 'auto', right: onLeft ? 'auto' : `${W - x - w + 8}px` })
        return top
      }
      // The buttons take the top corner the counts leave free, in at most 60% of the picture's width.
      const buttonsLeft = across || !(left && !low)
      atTop.style.maxWidth = `${w * .6}px`
      atTop.style.justifyContent = buttonsLeft ? 'flex-start' : 'flex-end'
      const buttonsTop = put(atTop, buttonsLeft, false)
      if (!box || box.hidden) return
      if (box) box.style.width = ''
      let top
      box.classList.toggle('across', !!across)
      if (across) {
        // The whole width of the screen, in every view: just above the picture where there's room, or else over its top
        // (or, chosen, just under it or over its bottom). As tall as `most` allows, shorter if that's too wide.
        const most = full ? Math.min(52, Math.max(30, h * .14)) : Math.min(44, Math.max(28, h * .18)), room = W - 16
        box.style.setProperty('--row-h', `${most}px`)
        if (box.offsetWidth > room) box.style.setProperty('--row-h', `${Math.max(22, most * room / box.offsetWidth)}px`)
        box.style.width = `${room}px`
        const tall = box.offsetHeight, below = H - y - h - CONTROLS
        if (!low) top = y >= tall + 4 ? y - tall - 2 : y
        else top = below >= tall + 4 ? y + h + 2 : Math.min(y + h, H - CONTROLS) - tall
        Object.assign(box.style, { left: '8px', top: `${top}px`, right: 'auto', bottom: 'auto' })
        // The part and its hops: above the counts where there's room, else just under them.
        if (!low) {
          const buttons = atTop.offsetHeight
          Object.assign(atTop.style, { top: `${top >= buttons + 12 ? top - buttons - 6 : top + tall + 6}px`, left: `${x + 8}px`, right: 'auto' })
        }
      } else {
        top = put(box, left, low)
        // A low corner with no room under the picture comes up to the buttons' corner: they take the other one.
        if (low && left === buttonsLeft && top < buttonsTop + atTop.offsetHeight + 8) {
          atTop.style.justifyContent = left ? 'flex-end' : 'flex-start'
          put(atTop, !left, false)
        }
      }
      // Moving the counts, in full screen: beside them, nearer the middle of the picture.
      if (fixing.hidden || fixing.parentNode !== screen) { if (fixing.parentNode !== screen) Object.assign(fixing.style, { top: '', left: '', right: '' }); return }
      put(fixing, across ? false : left, false)
      fixing.style.top = `${low ? top - fixing.offsetHeight - 8 : top + box.offsetHeight + 8}px`
    }
    // Again when the screen changes, or what's in it: the counts drawn another way, or the font coming in.
    let sizes = ''
    const resized = new ResizeObserver(() => {
      // Measured in the next frame: restyling what's observed inside its own callback makes WebKit report a loop of resizes as an error.
      requestAnimationFrame(() => {
        if (listening.signal.aborted) return
        const now = [screen, screen.querySelector('.counts'), atTop].map(e => e ? `${e.offsetWidth}x${e.offsetHeight}` : '').join()
        if (now !== sizes) { fit(); sizes = [screen, screen.querySelector('.counts'), atTop].map(e => e ? `${e.offsetWidth}x${e.offsetHeight}` : '').join() }
      })
    })
    resized.observe(screen)
    resized.observe(atTop)
    if (counts) resized.observe(screen.querySelector('.counts'))
    video.addEventListener('loadedmetadata', fit, { signal: listening.signal })
    // Where each part of the song begins, on the bar.
    video.addEventListener('loadedmetadata', () => { if (whole) along.append(...whole.ticks().map(x => make('i', { className: 'tick', style: `left: ${x * 100}%` }))) }, { signal: listening.signal })
    // Room for what the app shows in step with the video, such as where everyone is.
    note.after(make('div', { className: 'beside' }))

    // Checked at every frame, since `timeupdate` comes only a few times a second. It leaves a paused video wherever it's put.
    // A streamed link is renewed here too, so one that runs out while it's playing (or paused) is replaced before it fails.
    const round = () => {
      if (video.paused) return
      if (repeating() && video.currentTime >= loop[1]) jump(loop[0])
      else if (sections && !video.seeking && !renewing) sections.advance()
    }
    const tick = () => {
      round()
      if (streamed) stale()
      whole?.draw()
      counts?.update(film.within.offset + video.currentTime)
      drawControls()
      frame = requestAnimationFrame(tick)
    }
    video.ontimeupdate = () => { round(); keep() }
    video.onended = () => {
      if (repeating()) { jump(loop[0]); play() }
      else if (sections?.active()) sections.advance(true)
      else saved.set(place, 'watched')
    }
    video.onpause = () => keep(true)
    let last = 0, renewing = false
    function keep(now) {
      // Letting go of the file goes back to 0, which isn't where they were; and a renewed link's reload pauses it for a moment.
      if (!url || renewing) return
      const at = Math.floor(video.currentTime)
      if (!now && Math.abs(at - last) < 2) return
      last = at
      if (video.ended && !loop) saved.set(place, 'watched')
      else if (at >= 5 && at < end() - 5) saved.set(place, String(at))
      else if (saved.get(place) !== 'watched') saved.set(place, '')
    }
    video.onerror = () => {
      if (!url) return
      if (local) return failLocal()
      // Most likely its link ran out: a new one, at the same place.
      if (streamed && misses++ < AGAIN) return stream(video.readyState ? resume() : again)
      console.error(JSON.stringify({ stage: 'film', key: film.key, detail: video.error?.message ?? '' }))
      note.hidden = false
      note.textContent = "This browser can't play it."
    }
    video.onloadedmetadata = () => {
      renewing = false
      if (isFinite(video.duration)) measured?.(film.key, video.duration)
      if (loop && loop[1] > video.duration) set(loop[0] + SHORTEST < video.duration ? [loop[0], video.duration] : null)
      drawRange()
      if (!again && sections?.onOpen()) return
      // A renewed link starts where it was, at the speed it was, and paused if it was.
      if (again?.rate) video.playbackRate = again.rate
      jump(again?.at ?? film.clip?.from ?? (Number(saved.get(place)) || 0))
      if (again?.playing ?? true) play()
      again = null
    }

    let started = false, again = null
    function use(src) {
      // Changing the link of a film that has started is a renewal: it reloads, and keeps its place.
      renewing = started
      url = src
      video.src = src
      if (started) return
      started = true
      video.hidden = false
      note.hidden = true
      draw()
      tick()
    }
    const gone = new AbortController()
    // Streamed: `path` gives a link that lasts a while. `fresh` is when to stop trusting it, and `again` where to carry on
    // with the next.
    let fresh = 0, misses = 0, asking = false
    async function stream(at) {
      if (asking) return
      asking = true
      const { status, url: link, seconds } = await linkTo(film.path, gone.signal)
      asking = false
      if (open !== panel) return
      if (!link) {
        release()
        note.hidden = false
        note.textContent = status ? WHY[status] ?? "It couldn't be loaded. Close it and try again." : 'Watching this needs a connection.'
        if (status === 401 || status === 404) denied?.(status)
        return
      }
      const life = seconds * 1000
      fresh = Date.now() + Math.max(life - EARLY, life / 2)
      again = at
      use(link)
    }
    // Where the video is now, for the link that replaces this one.
    const resume = () => ({ at: video.currentTime, playing: !video.paused, rate: video.playbackRate })
    // Before the browser asks an old link for more, so it never has to fail first.
    const stale = () => { if (streamed && url && Date.now() > fresh) stream(resume()) }
    video.onseeking = video.onplay = stale
    video.onplaying = () => { misses = 0 }
    function release() {
      const old = url
      url = ''
      video.removeAttribute('src')
      video.load()
      if (old.startsWith('blob:')) URL.revokeObjectURL(old)
    }
    // Letting go of the video, for good: its picture and listeners stop, and its link is revoked (release).
    function letGo() {
      cancelAnimationFrame(frame)
      listening.abort()
      video.onerror = video.onended = video.ontimeupdate = video.onpause = video.onseeking = video.onplay = video.onplaying = video.onloadedmetadata = null
      release()
    }
    // A local file that won't play is said so, and let go: nothing is tried over the network.
    function failLocal() {
      console.error(JSON.stringify({ stage: 'film-local', key: film.key, detail: video.error?.message ?? '' }))
      letGo()
      note.hidden = false
      note.textContent = "This file can't be played here."
      localError?.()
    }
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
    if (local) use(URL.createObjectURL(film.local))
    else if (streamed) stream(null)
    else load().then(blob => { if (blob && open === panel) use(URL.createObjectURL(blob)) })

    panel.onclose = () => {
      cancelAnimationFrame(frame)
      if (isFull()) fullScreen(false)
      keep(true)
      // Back and swipes also close a panel, without sending the Close action.
      remembered?.()
      gone.abort()
      video.pause()
      letGo()
      panel.remove()
      if (open === panel) { open = null; closed() }
    }
    // Closing shrinks it back into what it was opened from, where that's on screen.
    let shutting = false
    panel.shut = () => {
      if (shutting) return
      shutting = true
      video.pause()
      const to = !isFull() && !still() && clipTo(origin?.(film))
      if (!to) return panel.close()
      panel.animate({ clipPath: [WHOLE, to], opacity: [1, 1, .4] }, { duration: SHRINK, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).onfinish = () => panel.close()
    }
    panel.oncancel = e => { e.preventDefault(); panel.shut() }
    open = panel
    document.body.append(panel)
    panel.showModal()
    const from = !stepping && !still() && clipTo(origin?.(film))
    if (from) panel.animate({ clipPath: [from, WHOLE] }, { duration: GROW, easing: 'cubic-bezier(.2,.8,.2,1)' })
  }
  // Without saying so, since the app asked: at once when another takes its place.
  function close(quick) {
    const panel = open
    open = null
    if (quick) panel?.close()
    else panel?.shut()
  }
  return { show, close, busy: () => !!open }
}
