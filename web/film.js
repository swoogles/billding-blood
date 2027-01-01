// Watches one video on top of the page, and plays a part of it round and round: see dance_ui/film.blood. Usually the whole
// file is kept on the device (files.js), so going back to the start of a part is instant. A streamed one is played from
// a short-lived link instead, and nothing of it is kept.
import { fetchWhole, keptFile } from './files.js'
import { counter, keptCounts, keepCounts, STYLES, PLACES, CORNERS, WIDE } from './counts.js'

// The shortest part worth repeating, how far a nudge moves an end (and a fine one), and how much is repeated when only
// its start is known.
const SHORTEST = .5, NUDGE = .5, FINE = .1, USUAL = 8
const SPEEDS = [[1, '1×'], [.75, '¾×'], [.5, '½×']]
const WHY = { 0: "No connection, and this video isn't on this device yet.", 401: 'Sign in to watch this.', 404: "That video isn't there any more.", 423: 'Unlock to watch this.' }
// A streamed link is replaced this long before it runs out, and one that fails is asked for again this often before giving up.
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

// Where the video is in the longer thing it's part of, such as the song it was danced to (kit.Within): its time and the
// mark it's in, with buttons either side that hop to the mark before or after, and a bar for the whole of it with the
// video's stretch and the marks on it. `go(t, play)` moves the video to its own time `t`. `hops()` makes another set of
// those buttons, for over the picture in full screen.
function within({ name, offset, length, track, marks }, video, go) {
  let whole = length > 0 ? length : 0
  const sorted = [...marks].sort((a, b) => a.at - b.at)
  const now = make('strong'), cover = make('small')
  const stretch = make('span', { className: 'covered' }), head = make('span', { className: 'now' })
  const bar = make('div', { className: 'track' }, stretch, head)
  const ticks = marks.map(m => bar.appendChild(make('i', { title: m.name })))
  const sets = []
  function hops() {
    const said = make('span', { className: 'mark' })
    const back = button('‹', () => hop(-1), { label: `The part of the ${name.toLowerCase()} before` })
    const on = button('›', () => hop(1), { label: `The next part of the ${name.toLowerCase()}` })
    sets.push({ said, back, on })
    return make('span', { className: 'hops' }, back, said, on)
  }
  const el = make('div', { className: 'within', role: 'group', label: `Where this is in the ${name.toLowerCase()}` },
    make('p', {}, now, ...(sorted.length ? [hops()] : [])), bar, make('p', { className: 'cover' }, cover))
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
  // The running clock always has its tenth, so it's as wide at 1:13.0 as at 1:13.4 and what's beside it stays put.
  const ticking = t => { const n = Math.round(t * 10); return `${Math.floor(n / 600)}:${String(Math.floor(n / 10) % 60).padStart(2, '0')}.${n % 10}` }
  let drawn = ''
  bar.onclick = e => {
    const box = bar.getBoundingClientRect(), t = (e.clientX - box.left) / box.width * span()
    const d = video.duration || 0
    go(Math.max(0, Math.min(d, t - offset)), !video.paused)
  }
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
  // How long the bar stands for: the whole song once it's known, else as far as anything on it.
  const span = () => Math.max(whole, offset + (video.duration || 0), ...marks.map(m => m.at + 4), 1)
  function draw() {
    const d = video.duration || 0, t = songAt(), all = span()
    const key = `${Math.round(t * 10)} ${d} ${all}`
    if (key === drawn) return
    const first = drawn === '' || !drawn.endsWith(` ${d} ${all}`)
    drawn = key
    const current = sorted.filter(m => m.at <= t + .05).pop()
    now.textContent = t < 0 ? `Before the ${name.toLowerCase()}` : `${name} ${ticking(t)}`
    const [back, on] = targets()
    for (const s of sets) {
      s.said.textContent = current && t >= 0 ? current.name : ''
      s.back.disabled = !back
      s.on.disabled = !on
    }
    head.style.left = `${Math.max(0, Math.min(100, t / all * 100))}%`
    if (!first || !d) return
    const a = Math.max(0, offset), b = Math.min(all, offset + d)
    cover.textContent = `This video is ${at(a)}–${at(b)} of ${whole ? clock(whole) : `the ${name.toLowerCase()}`}`
    stretch.style.left = `${a / all * 100}%`
    stretch.style.width = `${Math.max(0, b - a) / all * 100}%`
    marks.forEach((m, i) => { ticks[i].style.left = `${m.at / all * 100}%`; ticks[i].classList.toggle('out', m.at < a || m.at > b) })
  }
  return { el, draw, hops }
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

// How much room the browser's notice about leaving full screen takes at the bottom, in pixels, and for how long, in
// milliseconds.
const NOTICE = 96, NOTICE_FOR = 5000

// How tall a band under the picture must be, in pixels, for the loop's panel.
const BAND = 200

// How far two quick taps on a side of the picture hop, in seconds, and how quick they must be, in milliseconds.
const HOP = 5, TAPS = 300

// "1.2 s", or as a clock from a minute.
const lasting = t => t < 60 ? `${tenths(t)} s` : clock(t)

// `share` passes on a link, `closed` hears it was closed, `moved` which part is chosen (or null), `measured` how long
// it is, `recounted` where its counts were moved to begin, `stepped` asks for the one before (-1) or after (1), `acted`
// does one of the film's `actions` to the part chosen, `tool` one of its `tools` to the film, and `saved` keeps where they were.
export function films({ share, closed, moved, measured, recounted, stepped, acted, tool, saved }) {
  let open = null

  function show(film) {
    close()
    // Its controls are these, not the browser's: the browser's own full screen shows nothing but the video, and not every
    // browser lets a page hide that button. Full screen here is of the screen around it, with the counts over the picture.
    const video = make('video', { playsInline: true, preload: film.stream ? 'metadata' : 'auto', hidden: true })
    const atTop = make('div', { className: 'over' })
    const playing = button('▶', () => video.paused ? play() : video.pause(), { label: 'Play', className: 'play' })
    const seek = make('input', { type: 'range', min: 0, max: 1, step: .1, value: 0, label: 'Where in the video' })
    const shown = make('output', { className: 'time' })
    const full = button('⛶', () => fullScreen(!screen.classList.contains('full')), { label: 'Full screen', className: 'full-screen' })
    // In full screen the part chosen is on this bar too, with an end to drag either way, and ⟲ starts and ends one.
    const looping = button('⟲', () => loopPressed(), { label: 'Loop: start here', className: 'loop-button in-full-only' })
    const stretch = make('span', { className: 'stretch in-full-only' })
    const barFrom = make('button', { type: 'button', className: 'end in-full-only', label: 'Drag the loop start' })
    const barTo = make('button', { type: 'button', className: 'end in-full-only', label: 'Drag the loop end' })
    const controls = make('div', { className: 'controls' }, playing, looping, make('div', { className: 'along' }, seek, stretch, barFrom, barTo), shown, full)
    // Over the bar in full screen: the part's times, and stopping or clearing it.
    const chip = make('div', { className: 'loop-chip', hidden: true })
    // Where the part, its buttons and the speeds go in full screen when there's a band under the picture with room for them.
    const band = make('div', { className: 'band', role: 'group', label: 'The loop', hidden: true })
    const screen = make('div', { className: 'screen' }, video, atTop, chip, band, controls)
    const note = make('p', { className: 'about', role: 'status', textContent: 'Opening…' })
    const part = make('div', { className: 'part' }), speeds = make('div', { className: 'speeds', role: 'group', label: 'Speed' })
    const panel = make('dialog', { id: 'film' },
      make('header', {}, make('div', {}, make('h2', { id: 'film-title', textContent: film.title }), ...(film.about ? [make('p', { className: 'about-line', textContent: film.about })] : [])), button('Close', () => panel.close())),
      screen, note, part, make('footer', { hidden: true }, speeds, ...(film.link ? [button('Share this part', pass)] : []),
        ...(film.tools ?? []).map(t => button(t.label, () => tool?.(t.key)))))
    panel.setAttribute('aria-labelledby', 'film-title')
    if (film.before || film.after) {
      const step = (by, text, label, on) => button(text, () => stepped?.(by), { label, disabled: !on })
      panel.append(make('nav', {}, step(-1, '‹ Previous', 'Previous', film.before), step(1, 'Next ›', 'Next', film.after)))
    }

    // `loop` is the part chosen, [from, to], and `repeating` whether it goes round. `mark` is where one is to start, until
    // its end is known.
    let loop = film.clip?.to != null ? [film.clip.from, film.clip.to] : null, repeating = !!loop, mark = null, url = '', frame = 0
    const place = `film ${film.key} ${film.version}`
    const end = () => video.duration || Infinity
    const jump = t => { video.currentTime = Math.max(0, t) }
    const play = () => video.play().catch(err => { if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') console.error(JSON.stringify({ stage: 'film-play', key: film.key, detail: String(err) })) })

    // A time in the video as people say it: in the song's time when it's lined up with one (what the counts and the bar above
    // go by), or else the video's own. Before the song begins, that's its start.
    const inSong = t => clock(film.within ? Math.max(0, film.within.offset + t) : t)
    function set(next, at) {
      loop = next?.map(tenths) ?? null
      repeating = !!loop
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
    // The part on a bar of the whole video, with an end to drag either way, its times above it. Letting go plays from the
    // start moved, or up to the end. From the keyboard, arrows move an end a tenth of a second, or half one with Shift.
    const from = make('button', { type: 'button', className: 'from', label: 'Drag the start' }), to = make('button', { type: 'button', className: 'to', label: 'Drag the end' })
    const chosen = make('span', { className: 'chosen' }), head = make('span', { className: 'head' })
    const range = make('div', { className: 'range', hidden: true }, chosen, head, from, to)
    const span = make('output', { className: 'span' })
    function drawRange() {
      const d = video.duration
      range.hidden = span.hidden = stretch.hidden = barFrom.hidden = barTo.hidden = !loop || !(d > 0 && isFinite(d))
      if (range.hidden) return
      const at = t => `${Math.max(0, Math.min(100, t / d * 100))}%`
      from.style.left = chosen.style.left = barFrom.style.left = stretch.style.left = at(loop[0])
      to.style.left = barTo.style.left = at(loop[1])
      chosen.style.width = stretch.style.width = `calc(${at(loop[1])} - ${at(loop[0])})`
      span.textContent = `${inSong(loop[0])} – ${inSong(loop[1])} · ${lasting(loop[1] - loop[0])}`
    }
    function drag(end, move) {
      end.onpointerdown = e => {
        end.setPointerCapture(e.pointerId)
        const box = end.parentNode.getBoundingClientRect(), d = video.duration
        const along = e => tenths(Math.max(0, Math.min(d, (e.clientX - box.left) / box.width * d)))
        end.onpointermove = e => {
          const t = along(e)
          loop = end === from || end === barFrom ? [Math.min(t, loop[1] - SHORTEST), loop[1]] : [loop[0], Math.max(t, loop[0] + SHORTEST)]
          loop = [Math.max(0, loop[0]), Math.min(d, loop[1])]
          drawRange()
        }
        end.onpointerup = end.onpointercancel = () => { end.onpointermove = end.onpointerup = null; move(0) }
      }
      end.onkeydown = e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        move((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? NUDGE : FINE))
      }
    }
    drag(from, by => start(by))
    drag(to, by => finish(by))
    drag(barFrom, by => start(by))
    drag(barTo, by => finish(by))
    // With counts, the eight playing now in the video's own time, or the one after it.
    function eight(after) {
      const w = film.within, [a, b] = counts.eightAt(w.offset + (after ? loop[1] + .05 : video.currentTime))
      return [Math.max(0, a - w.offset), Math.min(end(), b - w.offset)]
    }
    const thisEight = () => { const [a, b] = eight(); if (b - a >= SHORTEST) set([a, b], a) }
    const nextEight = () => { const [, b] = eight(true); if (b > loop[1]) set([loop[0], b]) }
    // Looping stops and starts again without losing the part; Clear forgets it.
    const goRound = () => { repeating = !repeating; draw(); if (repeating) { jump(loop[0]); play() } }
    const doing = (film.actions ?? []).map(a => button(a.label, () => acted?.(a.key, loop), { className: 'act' }))
    function draw() {
      const had = document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent
      if (loop) part.replaceChildren(...(counts ? [button('Add the next 8', nextEight)] : []),
        button(repeating ? 'Stop looping' : 'Loop again', goRound), button('Clear', () => set(null)), ...doing)
      else if (mark !== null) part.replaceChildren(make('span', { textContent: `Loop from ${inSong(mark)}` }), button('To here', here, { className: 'primary' }), button('Cancel', () => { mark = null; draw() }))
      else part.replaceChildren(button('Loop from here', () => { mark = tenths(video.currentTime); draw() }), ...(counts ? [button('Repeat this 8', thisEight)] : []))
      drawRange()
      drawLoopButton()
      if (had) [...part.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === had || b.textContent === had)?.focus()
      if (counts) {
        // With a part, the chip over the bar stops it or clears it.
        repeat.hidden = !!loop
      }
    }
    // ⟲: a part's start, then its end; with a part, stopping it going round or starting it again.
    function loopPressed() {
      if (loop) goRound()
      else if (mark !== null) here()
      else { mark = tenths(video.currentTime); draw() }
    }
    function drawLoopButton() {
      looping.setAttribute('aria-label', loop ? (repeating ? 'Loop: stop' : 'Loop: again') : mark !== null ? 'Loop: end here' : 'Loop: start here')
      looping.classList.toggle('on', !!loop && repeating)
      looping.classList.toggle('marked', !loop && mark !== null)
      chip.hidden = !loop && mark === null
      if (loop) chip.replaceChildren(make('span', { textContent: `⟲ ${inSong(loop[0])} – ${inSong(loop[1])} · ${lasting(loop[1] - loop[0])}` }),
        ...(counts ? [button('Next 8', nextEight, { label: 'Add the next 8' })] : []),
        button(repeating ? 'Stop' : 'Again', goRound), button('✕', () => set(null), { label: 'Clear the loop' }))
      else if (mark !== null) chip.replaceChildren(make('span', { textContent: `Loop from ${inSong(mark)}. Tap ⟲ again where it ends.` }), button('✕', () => { mark = null; draw() }, { label: 'Cancel the loop' }))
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
    // Counts in eights over the picture, when the song's beat is known: a bouncing ball, or, for an admin, the way this
    // device last chose.
    const beats = film.within?.beats
    const counts = beats ? counter(screen, { beats, marks: film.within.marks }) : null
    // In full screen, beside ⟲: the eight playing, round and round.
    const repeat = button('Repeat this 8', thisEight, { className: 'repeat-eight in-full-only' })
    if (counts) looping.after(repeat)
    let corner = 'tr'
    if (counts && !film.admin) {
      counts.set('bounce', 'eight')
      if (beats.movable) speeds.after(make('div', { className: 'counts-pick', role: 'group', label: 'Counts' }, button('Counts off?', () => recount(true))))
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
      speeds.after(pick)
      if (beats.movable) pick.append(button('Counts off?', () => recount(true)))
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
    // In full screen, over the picture: the part of the song and its hops, and repeating an eight.
    atTop.append(make('span', { className: 'in-full' }, ...(whole ? [whole.hops()] : [])))
    function fullScreen(on) {
      if (!on) {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
        else if (document.webkitFullscreenElement) document.webkitExitFullscreen()
        screen.classList.remove('full', 'faux')
      } else if (screen.requestFullscreen) screen.requestFullscreen().then(turn, () => screen.classList.add('full', 'faux'))
      else if (screen.webkitRequestFullscreen) screen.webkitRequestFullscreen()
      // iPhones only let a bare video have the whole screen, so there the screen covers the page instead.
      else screen.classList.add('full', 'faux')
      if (!on) globalThis.screen.orientation?.unlock?.()
      if (!on || screen.classList.contains('faux')) { if (!fixing.hidden) putFixing(); fit() }
      full.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen')
    }
    // A phone held upright turns a wide video on its side in full screen, as the browser's own full screen would.
    function turn() {
      if (video.videoWidth > video.videoHeight) globalThis.screen.orientation?.lock?.('landscape').catch(() => {})
    }
    // A tap on the picture plays or pauses it, once it's clear no second tap is coming. Two quick taps on its left or
    // right third hop back or ahead HOP seconds, and each tap after them another HOP; two in the middle go to full
    // screen or back.
    const hopped = make('span', { className: 'hopped', hidden: true })
    screen.append(hopped)
    let taps = 0, lastTap = 0, side = 0, tapping = 0, hops = 0, showing = 0
    video.onclick = e => {
      const box = video.getBoundingClientRect(), x = (e.clientX - box.left) / box.width
      const here = x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0
      const soon = e.timeStamp - lastTap < TAPS && here === side
      lastTap = e.timeStamp
      side = here
      taps = soon ? taps + 1 : 1
      clearTimeout(tapping)
      if (taps === 1) { tapping = setTimeout(() => video.paused ? play() : video.pause(), TAPS); return }
      if (!here) { if (taps === 2) fullScreen(!screen.classList.contains('full')); return }
      hops = taps === 2 ? 1 : hops + 1
      jump(Math.min(end(), video.currentTime + here * HOP))
      hopped.textContent = here < 0 ? `« ${hops * HOP} s` : `${hops * HOP} s »`
      hopped.className = `hopped ${here < 0 ? 'back' : 'ahead'}`
      hopped.hidden = false
      clearTimeout(showing)
      showing = setTimeout(() => { hopped.hidden = true }, 700)
    }
    // The controls: play, where it is, how long it is, and full screen.
    let dragging = false
    seek.oninput = () => { dragging = true; jump(Number(seek.value)); drawControls() }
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
    video.addEventListener('play', drawPlaying)
    video.addEventListener('pause', drawPlaying)
    screen.onfullscreenchange = screen.onwebkitfullscreenchange = () => {
      const on = (document.fullscreenElement ?? document.webkitFullscreenElement) === screen
      screen.classList.toggle('full', on)
      // The browser says along the bottom how to leave full screen, for a few seconds, and no page can stop it: the
      // controls stand above it meanwhile.
      clearTimeout(noticed)
      screen.classList.toggle('notice', on)
      if (on) noticed = setTimeout(() => { screen.classList.remove('notice'); fit() }, NOTICE_FOR)
      if (!fixing.hidden) putFixing()
      full.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen')
      fit()
    }
    let noticed = 0

    // The counts go in the corner of the picture they chose, and the buttons over it in the other top corner. In full
    // screen the picture may be a strip across the middle, so they go by its corners and not the screen's: just outside
    // it where the black band beside it has room, so they cover none of it, and else just inside.
    function fit() {
      // Outside full screen the controls are under the picture; in it, over the bottom of it.
      const full = screen.classList.contains('full'), CONTROLS = full ? controls.offsetHeight + (screen.classList.contains('notice') ? NOTICE : 0) : 0
      const W = screen.clientWidth, H = full ? screen.clientHeight : video.offsetHeight
      let x = 0, y = 0, w = W, h = H
      if (full && video.videoWidth && video.videoHeight) {
        const k = Math.min(W / video.videoWidth, H / video.videoHeight)
        w = video.videoWidth * k; h = video.videoHeight * k; x = (W - w) / 2; y = (H - h) / 2
      }
      const box = screen.querySelector('.counts')
      const left = corner[1] === 'l', low = corner[0] === 'b'
      // A phone held upright has a band under a wide picture: the part, its buttons and the speeds go there.
      // By the controls' own height: the few seconds they stand above the browser's notice don't change the layout.
      const banded = full && H - y - h - controls.offsetHeight >= BAND
      if (banded !== !band.hidden) {
        band.hidden = !banded
        screen.classList.toggle('banded', banded)
        if (banded) band.append(...toBand)
        else toBand.forEach((el, i) => spots[i].after(el))
      }
      if (banded) Object.assign(band.style, { top: `${y + h + 12}px`, bottom: `${CONTROLS + 8}px` })
      chip.style.bottom = `${CONTROLS + 8}px`
      const put = (el, onLeft, under) => {
        const tall = el.offsetHeight
        const top = !under ? (y >= tall + 16 ? y - tall - 8 : y + 8) : (banded ? y + h - tall - 8 : H - y - h >= tall + 16 ? y + h + 8 : y + h - tall - 8 - CONTROLS)
        Object.assign(el.style, { top: `${top}px`, bottom: 'auto', left: onLeft ? `${x + 8}px` : 'auto', right: onLeft ? 'auto' : `${W - x - w + 8}px` })
        return top
      }
      // The buttons take the top corner the counts leave free, in at most 60% of the picture's width.
      const across = box && !box.hidden && box.classList.contains('wide')
      const buttonsLeft = across || !(left && !low)
      atTop.style.maxWidth = `${w * .6}px`
      atTop.style.justifyContent = buttonsLeft ? 'flex-start' : 'flex-end'
      const buttonsTop = put(atTop, buttonsLeft, false)
      if (!box || box.hidden) return
      if (box) box.style.width = ''
      let top
      box.classList.toggle('across', !!across)
      if (across) {
        // One thin row across the middle of the picture: as tall as `most` allows, shorter if that's too wide for `room`.
        const most = full ? Math.min(52, h * .14) : Math.min(44, h * .18)
        const fitTo = (room, tallest = most) => {
          box.style.setProperty('--row-h', `${tallest}px`)
          if (box.offsetWidth > room) box.style.setProperty('--row-h', `${Math.max(26, tallest * room / box.offsetWidth)}px`)
          return box.offsetWidth <= room + 1
        }
        const end = x + w - 8, after = atTop.offsetLeft + atTop.offsetWidth + 12, row = atTop.firstElementChild?.offsetHeight ?? 36
        let at
        // No taller than the buttons when it's beside them.
        if (!low && fitTo(end - after, Math.min(most, row + 4))) {
          // Beside the buttons, in their first row: in the picture's middle unless the buttons are in the way.
          at = Math.min(Math.max(x + (w - box.offsetWidth) / 2, after), end - box.offsetWidth)
          top = Math.max(0, buttonsTop + (row - box.offsetHeight) / 2)
        } else {
          fitTo(w - 16)
          at = x + (w - box.offsetWidth) / 2
          top = put(box, true, low)
          if (!low) {
            const tall = box.offsetHeight, buttons = atTop.offsetHeight
            // Above the picture when the band there has room for both, the counts nearer it; else inside, under the buttons.
            if (y >= tall + buttons + 24) { top = y - tall - 8; atTop.style.top = `${top - buttons - 8}px` }
            else { top = buttonsTop < y ? y + 8 : buttonsTop + buttons + 8; if (buttonsTop < y) atTop.style.top = `${y - buttons - 8}px` }
          }
        }
        Object.assign(box.style, { left: `${at}px`, top: `${top}px`, right: 'auto', bottom: 'auto' })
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
      const now = [screen, screen.querySelector('.counts'), atTop].map(e => e ? `${e.offsetWidth}x${e.offsetHeight}` : '').join()
      if (now !== sizes) { fit(); sizes = [screen, screen.querySelector('.counts'), atTop].map(e => e ? `${e.offsetWidth}x${e.offsetHeight}` : '').join() }
    })
    resized.observe(screen)
    resized.observe(atTop)
    if (counts) resized.observe(screen.querySelector('.counts'))
    video.addEventListener('loadedmetadata', fit)
    // Room for what the app shows in step with the video, such as where everyone is.
    part.before(make('div', { className: 'beside' }), span, range)
    // What moves to the band in full screen, and where each goes back to.
    const toBand = [span, range, part, speeds]
    const spots = toBand.map(el => { const spot = document.createComment(''); el.before(spot); return spot })

    // Checked at every frame, since `timeupdate` comes only a few times a second. It leaves a paused video wherever it's put.
    const round = () => { if (loop && repeating && !video.paused && video.currentTime >= loop[1]) jump(loop[0]) }
    const tick = () => {
      round()
      whole?.draw()
      counts?.update(film.within.offset + video.currentTime)
      if (!range.hidden) head.style.left = `${video.currentTime / video.duration * 100}%`
      drawControls()
      frame = requestAnimationFrame(tick)
    }
    video.ontimeupdate = () => { round(); keep() }
    video.onended = () => { if (loop && repeating) { jump(loop[0]); play() } else saved.set(place, '') }
    video.onpause = () => keep(true)
    let last = 0
    function keep(now) {
      // Letting go of the file goes back to 0, which isn't where they were.
      if (!url) return
      const at = Math.floor(video.currentTime)
      if (!now && Math.abs(at - last) < 2) return
      last = at
      saved.set(place, at >= 5 && at < end() - 5 ? String(at) : '')
    }
    video.onerror = () => {
      if (!url) return
      // Most likely its link ran out: a new one, at the same place.
      if (film.stream && misses++ < AGAIN) return stream(video.readyState ? { at: video.currentTime, playing: !video.paused } : again)
      console.error(JSON.stringify({ stage: 'film', key: film.key, detail: video.error?.message ?? '' }))
      note.hidden = false
      note.textContent = "This browser can't play it."
    }
    video.onloadedmetadata = () => {
      if (isFinite(video.duration)) measured?.(film.key, video.duration)
      if (loop && loop[1] > video.duration) set(loop[0] + SHORTEST < video.duration ? [loop[0], video.duration] : null)
      drawRange()
      jump(again?.at ?? film.clip?.from ?? Number(saved.get(place) || 0))
      if (again?.playing ?? true) play()
      again = null
    }

    let started = false, again = null
    function use(src) {
      url = src
      video.src = src
      if (started) return
      started = true
      video.hidden = panel.querySelector('footer').hidden = false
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
        return
      }
      fresh = Date.now() + seconds * 1000 - EARLY
      again = at
      use(link)
    }
    // Before the browser asks an old link for more, so it never has to fail first.
    const stale = () => { if (film.stream && url && Date.now() > fresh) stream({ at: video.currentTime, playing: !video.paused }) }
    video.onseeking = video.onplay = stale
    video.onplaying = () => { misses = 0 }
    function release() {
      const old = url
      url = ''
      video.removeAttribute('src')
      video.load()
      if (old.startsWith('blob:')) URL.revokeObjectURL(old)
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
    if (film.stream) stream(null)
    else load().then(blob => { if (blob && open === panel) use(URL.createObjectURL(blob)) })

    panel.onclose = () => {
      cancelAnimationFrame(frame)
      if (screen.classList.contains('full')) fullScreen(false)
      keep(true)
      gone.abort()
      video.pause()
      release()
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
