import { filmstrip } from '/filmstrip.js'
import { trackpad } from '/trackpad.js'
import { tell, soundNow } from '/page.js'
import { keptFile } from '/files.js'
import { stage3d, pathsThrough, CAMERAS } from '/stage3d.js'

const pick = (action, data = {}) => tell(4, 'Pick:' + JSON.stringify({ action, ...data }))
export function picks({ body }) { document.querySelector('#formations[open]')?.showPicks(JSON.parse(body).ids) }
export function stageNote({ body }) { document.querySelector('#formations[open]')?.note(body) }
export function stagePlay({ body }) { document.querySelector('#formations[open]')?.play(JSON.parse(body)) }

// Which dancer this person is in a piece, remembered on the device for the stage and the videos alike.
const meKey = piece => `dance.me.${piece}`
function whoAmI(piece) { try { return localStorage.getItem(meKey(piece)) } catch { return null } }
function iAm(piece, id) { try { id ? localStorage.setItem(meKey(piece), id) : localStorage.removeItem(meKey(piece)) } catch {} }

// Which formation the dancers are on at `t` seconds into the song, and how far they are on their walk to the next:
// as dance.StagePlan.moment_at, over the spans Blood worked out.
function momentAt(spans, t) {
  let i = 0
  for (let k = 0; k < spans.length; k++) if (spans[k].arrive <= t) i = k
  if (i + 1 >= spans.length || t <= spans[i].leave) return [i, 0]
  const walk = spans[i + 1].arrive - spans[i].leave
  return walk > 0 ? [i, Math.min(1, (t - spans[i].leave) / walk)] : [i + 1, 0]
}
const between = (a, b, part) => b && part ? [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part] : a
const songClock = t => { const s = Math.max(0, Math.floor(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

// Blood supplies ordered formations, identities and group colors. SVG uses
// stage units directly: the origin is center, positive y toward the audience.
const css = document.createElement('link')
css.rel = 'stylesheet'
css.href = '/stage.css'
document.head.append(css)

const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function svg(parent, tag, attrs, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (text !== undefined) el.textContent = text
  parent.append(el)
  return el
}

export function floor(parent, { half_width: w, half_depth: d, wing }) {
  const width = 2 * (w + wing)
  const map = svg(parent, 'svg', { viewBox: `${-w-wing-.5} ${-d-.5} ${width+1} ${2*d+1.6}`, role: 'img' })
  // Lit from the front: the floor brightens toward the audience, and the front edge is drawn as a lip.
  const glow = svg(svg(map, 'defs', {}), 'linearGradient', { id: 'floor-light', x1: 0, y1: 0, x2: 0, y2: 1 })
  svg(glow, 'stop', { offset: '0%', 'stop-color': 'var(--tint)' })
  svg(glow, 'stop', { offset: '100%', 'stop-color': 'var(--card)' })
  svg(map, 'rect', { x: -w-wing, y: -d, width, height: 2*d, fill: 'var(--tint)', class: 'wings' })
  svg(map, 'rect', { x: -w, y: -d, width: 2*w, height: 2*d, fill: 'url(#floor-light)', stroke: 'var(--soft)', 'stroke-width': .05, class: 'floor' })
  // Uploaded stage dimensions have no upper bound. Limit grid density.
  const step = Math.max(1, Math.ceil(Math.max(w, d) / 30))
  for (let i = -30; i <= 30; i++) {
    const n = i * step, line = { stroke: i ? 'var(--edge)' : 'var(--soft)', 'stroke-width': i ? .03 : .05 }
    if (Math.abs(n) < w) svg(map, 'line', { x1: n, x2: n, y1: -d, y2: d, ...line })
    if (Math.abs(n) < d) svg(map, 'line', { x1: -w, x2: w, y1: n, y2: n, ...line })
  }
  svg(map, 'line', { x1: -w, x2: w, y1: d, y2: d, stroke: 'var(--purple)', 'stroke-width': .12, 'stroke-linecap': 'round', class: 'lip' })
  svg(map, 'text', { y: d+.78, 'font-size': .48, 'letter-spacing': .12, fill: 'var(--soft)' }, 'AUDIENCE')
  return map
}

// A section's formations as letters under its card: A, B, C, each with its count. Same shape as a filmstrip, so the
// editor uses either alike.
function letters(row, choose) {
  let active
  function select(i) {
    if (active === row.children[i]) return
    active?.removeAttribute('aria-current')
    active = row.children[i]
    active?.setAttribute('aria-current', 'true')
    active?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'instant' })
  }
  function set(cards) {
    active = null
    row.replaceChildren(...cards.map(({ title, caption }, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      const name = document.createElement('strong'), detail = document.createElement('small')
      name.textContent = title
      detail.textContent = caption
      button.append(name, detail)
      button.onclick = () => choose(i)
      return button
    }))
  }
  return { set, select, replacePreview() {}, dispose() {} }
}

export function closeStage() { for (const panel of document.querySelectorAll('#formations')) panel.close() }

export function stage({ body }, recover) {
  const model = JSON.parse(body)
  const { title, people, times } = model
  let { forms, chapters, spans, passes } = model
  let index = model.index
  const panel = document.createElement('dialog')
  panel.id = 'formations'
  panel.path = model.path
  panel.version = model.version
  panel.setAttribute('aria-labelledby', 'piece-name')
  panel.innerHTML = `
    <header><strong id="piece-name"></strong><small role="status"></small><button type="button">Close</button></header>
    <main></main>
    <aside>
      <div class="selection"><span class="picked-count"><output>0 selected</output><button type="button" aria-label="Clear">✕</button></span><span class="chips"></span><button type="button" class="swap" hidden><span aria-hidden="true">⇄ </span>Swap</button></div>
      <div role="group" aria-label="Song sections"></div>
      <div role="group" aria-label="Section formations" class="letters"></div>
    </aside>
    <nav aria-label="Formations">
      <button type="button" class="play" aria-label="Play from here">▶</button>
      <div class="where">
        <div aria-live="polite"><strong></strong><small></small></div>
        <div class="timeline" role="slider" tabindex="0" aria-label="Where in the song"><span class="now"></span></div>
      </div>
    </nav>
    <p class="close-passes" role="status" hidden><span></span><button type="button">Select them</button><button type="button" aria-label="Hide this warning">✕</button></p>
    <section>
      <div class="pad" role="application" aria-label="Trackpad" tabindex="0" hidden>Slide to move · Tap an edge to nudge<br>Two fingers to turn or pinch</div>
      <div class="preferences"><span class="history" hidden><button type="button" aria-label="Undo">↶</button><button type="button" aria-label="Redo">↷</button></span><label><input type="checkbox" name="paths"> Paths</label><button type="button" class="more-button">More…</button></div>
      <ul></ul>
    </section>
    <dialog class="stage-more" aria-label="More"><div class="more-items"><label><input type="checkbox" name="names"> Show names</label><button class="pad-settings-button" hidden>Pad settings</button></div>
      <form method="dialog"><button>Done</button></form></dialog>`
  const find = s => panel.querySelector(s)
  find('header strong').textContent = title + (model.offline ? ' · Offline copy' : '')
  find('header button').onclick = () => panel.close()
  const playButton = find('nav .play')
  // Animations are for people who want them: the app's Minimal setting or the device's reduced motion turns them off.
  const calm = () => document.documentElement.dataset.motion === 'Minimal' || matchMedia('(prefers-reduced-motion: reduce)').matches
  const names = find('input[name=names]'), pathsBox = find('input[name=paths]')
  // What's used now and then waits in a sheet, so the stage keeps its room on a phone.
  const more = find('.stage-more'), items = find('.more-items')
  find('.more-button').onclick = () => more.showModal()
  const fromMore = f => () => { more.close(); f() }
  let saving = false, locked = !model.editing, playing = null, playFrame = 0
  const history = find('.history'), close = find('header button')
  const copy = document.createElement('button')
  copy.hidden = !model.editing
  history.after(copy)
  const piece = model.path.split('/').pop()
  const me = document.createElement('select')
  me.setAttribute('aria-label', 'Which one are you?')
  me.add(new Option('Which one are you?', ''))
  for (const p of people) me.add(new Option(`${p.name || p.label} (#${p.id})`, p.id))
  me.value = people.some(p => p.id === whoAmI(piece)) ? whoAmI(piece) : ''
  me.onchange = () => { iAm(piece, me.value); markMe() }
  items.prepend(me)
  // Starting over replaces everything, so not while changes are still on their way.
  let unsent = model.pending
  const restart = document.createElement('button')
  restart.textContent = 'Start over…'
  restart.hidden = !model.editing
  restart.onclick = fromMore(() => {
    if (locked || saving || playing) return
    if (unsent) { panel.note('Wait until your changes are sent'); return }
    pick('restart')
  })
  items.append(restart)
  const printing = document.createElement('button')
  printing.textContent = 'Print'
  printing.onclick = fromMore(() => printSheet())
  items.append(printing)
  // Every formation on paper, in order, with who's who: for the studio wall, or a dancer's own copy.
  function printSheet() {
    const colors = getComputedStyle(document.documentElement)
    const vars = ['--tint', '--card', '--soft', '--edge', '--ink', '--purple', '--violet', ...people.map(p => `--group${p.color}`)]
    const root = vars.map(v => `${v}:${colors.getPropertyValue(v)}`).join(';')
    const cards = []
    chapters.forEach(c => c.starts.forEach((count, k) => {
      const i = c.first + k, holder = document.createElement('div')
      const map = floor(holder, model.stage)
      for (const p of people) {
        const at = forms[i].dancers[p.id]
        if (!at) continue
        const dot = svg(map, 'g', { transform: `translate(${at[0]} ${at[1]})` })
        svg(dot, 'circle', { r: .43, fill: `var(--group${p.color})`, stroke: 'var(--ink)', 'stroke-width': .04 })
        svg(dot, 'text', { y: .15, 'font-weight': 700, 'font-size': .42, 'text-anchor': 'middle' }, p.id)
      }
      const title = `${c.name}${c.starts.length > 1 ? ' ' + String.fromCharCode(65 + k) : ''}`
      cards.push(`<section><h2>${escape(title)} <small>${k ? `count ${count} · ` : ''}${songClock(spans[i]?.arrive ?? c.at)}</small></h2>${holder.innerHTML}</section>`)
    }))
    const who = people.map(p => `<li><b style="background:var(--group${p.color})">${p.id}</b> ${escape(p.name || p.label)}${p.name ? ` · ${escape(p.label)}` : ''}</li>`).join('')
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'
    panel.append(frame)
    const doc = frame.contentDocument
    doc.open()
    doc.write(`<!doctype html><html><head><title>${escape(title)} formations</title><style>
      :root{${root}} body{font:12px system-ui,sans-serif;margin:12mm;color:#000}
      h1{font-size:18px;margin:0 0 6px} ul{display:flex;flex-wrap:wrap;gap:4px 14px;padding:0;margin:0 0 10px;list-style:none}
      li b{display:inline-block;min-width:18px;text-align:center;border-radius:9px;margin-right:3px}
      main{display:grid;grid-template-columns:1fr 1fr;gap:8mm} section{break-inside:avoid}
      h2{font-size:13px;margin:0 0 2px} h2 small{font-weight:400;color:#555} svg{width:100%;height:auto;text-anchor:middle}
    </style></head><body><h1>${escape(title)}</h1><ul>${who}</ul><main>${cards.join('')}</main></body></html>`)
    doc.close()
    const done = () => setTimeout(() => frame.remove(), 1000)
    frame.contentWindow.onafterprint = done
    setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); if (!('onafterprint' in frame.contentWindow)) done() }, 100)
  }
  // As the studio mirror shows it: left and right swapped, and dragging still goes the way it looks.
  const mirrorBox = document.createElement('label')
  mirrorBox.innerHTML = '<input type="checkbox" name="mirror"> Mirror, as in the studio'
  items.append(mirrorBox)
  let mirrored = false
  try { mirrored = localStorage.getItem('dance.mirror') === '1' } catch {}
  mirrorBox.firstChild.checked = mirrored
  const flip = x => mirrored ? -x : x
  mirrorBox.firstChild.onchange = () => {
    mirrored = mirrorBox.firstChild.checked
    panel.classList.toggle('mirrored', mirrored)
    try { localStorage.setItem('dance.mirror', mirrored ? '1' : '0') } catch {}
  }
  panel.classList.toggle('mirrored', mirrored)
  // The coach: while it plays, says where this person goes next a moment before they walk, and counts the walk.
  const coachBox = document.createElement('label')
  coachBox.innerHTML = '<input type="checkbox" name="coach"> Coach me while it plays'
  items.append(coachBox)
  try { coachBox.firstChild.checked = localStorage.getItem('dance.coach') === '1' } catch {}
  coachBox.firstChild.onchange = () => {
    if (coachBox.firstChild.checked && !me.value) { coachBox.firstChild.checked = false; me.focus(); panel.note('Choose which one you are first'); return }
    try { localStorage.setItem('dance.coach', coachBox.firstChild.checked ? '1' : '0') } catch {}
    if (coachBox.firstChild.checked) say('Coach on')
  }
  const coaching = () => coachBox.firstChild.checked && !!me.value
  function say(words) {
    if (!window.speechSynthesis) return
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(words)
    u.rate = 1.1
    speechSynthesis.speak(u)
  }
  let sound = null
  function click(high) {
    try {
      sound ??= new AudioContext()
      const o = sound.createOscillator(), g = sound.createGain(), at = sound.currentTime
      o.frequency.value = high ? 1320 : 880
      g.gain.setValueAtTime(.0001, at)
      g.gain.exponentialRampToValueAtTime(.25, at + .005)
      g.gain.exponentialRampToValueAtTime(.0001, at + .09)
      o.connect(g).connect(sound.destination)
      o.start(at)
      o.stop(at + .1)
    } catch {}
  }
  // Stage directions, from the dancer's side: their left is the audience's right.
  function area([x, y]) {
    const { half_width: w, half_depth: d } = model.stage
    const across = x > w / 3 ? 'stage left' : x < -w / 3 ? 'stage right' : ''
    const deep = y > d / 3 ? 'downstage' : y < -d / 3 ? 'upstage' : ''
    return deep && across ? `${deep} ${across.slice(6)}` : deep ? `${deep} center` : across || 'center stage'
  }
  // What the coach has said this time through: the walks called, and the count last clicked.
  let called = new Set(), counted = ''
  function coach(t) {
    if (!coaching()) return
    const id = me.value
    for (let k = 0; k + 1 < spans.length; k++) {
      const a = forms[k]?.dancers[id], b = forms[k + 1]?.dancers[id]
      if (!a || !b) continue
      const leave = spans[k].leave, arrive = spans[k + 1].arrive, walk = arrive - leave
      const far = Math.hypot(b[0] - a[0], b[1] - a[1])
      const c = chapters.find(c => k + 1 >= c.first && k + 1 < c.first + c.starts.length)
      const counts = c?.walks?.[k + 1 - c.first] || Math.max(1, Math.round(walk * 2))
      if (!called.has(k) && t >= leave - 1.6 && t < arrive) {
        called.add(k)
        say(far < .3 ? `Hold. ${nameOf(k + 1)}` : `${area(b)}, ${counts} counts`)
      }
      if (far >= .3 && t >= leave && t < arrive && walk > 0) {
        const n = Math.floor((t - leave) / (walk / counts))
        const key = `${k}:${n}`
        if (key !== counted && n < counts) { counted = key; click(n === counts - 1) }
      }
    }
  }

  // The real floor through the phone's camera, with everyone's spot drawn where they stand, in step with the stage.
  const live = document.createElement('button')
  live.textContent = 'Live floor'
  live.onclick = fromMore(() => liveFloor())
  items.append(live)
  function liveFloor() {
    const box = document.createElement('dialog')
    box.className = 'live-floor'
    box.setAttribute('aria-label', 'Live floor')
    box.innerHTML = `<video autoplay playsinline muted></video>
      <header><div><strong></strong><small></small></div><button type="button">Close</button></header>
      <footer><button type="button" aria-label="Previous formation">‹</button><button type="button" class="go" aria-label="Play from here">▶</button><button type="button" aria-label="Next formation">›</button><button type="button" class="again">Line up</button></footer>`
    panel.append(box)
    const video = box.querySelector('video'), [shut] = box.querySelectorAll('header button'), [back, go, on, again] = box.querySelectorAll('footer button')
    const marks = floorSpots(box, video, { stage: model.stage, people, keep: `dance.livefloor.${piece}`,
      spots: () => dots.map(spotOf), followed: () => me.value || null, told: text => { box.querySelector('small').textContent = text } })
    let stream = null, frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      box.querySelector('strong').textContent = find('nav strong').textContent
      if (!marks.catching) box.querySelector('small').textContent = find('nav small').textContent
      go.textContent = playButton.textContent
      go.setAttribute('aria-label', playButton.getAttribute('aria-label'))
      marks.paint()
    }
    back.onclick = () => { if (playing) stopPlaying(); step(-1) }
    on.onclick = () => { if (playing) stopPlaying(); step(1) }
    go.onclick = () => playButton.click()
    again.onclick = () => marks.lineUp()
    shut.onclick = () => box.close()
    box.onclose = () => { cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); marks.dispose(); box.remove() }
    box.showModal()
    tick()
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
      .then(s => {
        if (!box.open) { s.getTracks().forEach(t => t.stop()); return }
        stream = s
        video.srcObject = s
        video.onloadedmetadata = () => { if (!marks.lined) marks.lineUp() }
      })
      .catch(err => {
        console.error(JSON.stringify({ stage: 'live-floor', detail: String(err) }))
        box.close()
        panel.note(err?.name === 'NotAllowedError' ? 'The camera is turned off for this app' : 'No camera here')
      })
    if (!navigator.mediaDevices) { box.close(); panel.note('No camera here') }
  }
  // A clip to send: the 3D stage from the director's chair, with the song, from the formation on screen to the end.
  const recording = document.createElement('button')
  recording.textContent = 'Record a clip'
  recording.onclick = fromMore(() => recordClip())
  items.append(recording)
  let taping = null
  async function recordClip() {
    if (taping || !forms.length) return
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { panel.note("This device can't record a clip"); return }
    if (playing) stopPlaying()
    const W = 1280, H = 720, from = spans[index]?.arrive ?? 0, end = songEnd()
    const holder = document.createElement('div')
    holder.className = 'clip-stage'
    holder.style.cssText = `position:fixed;left:-${W * 2}px;top:0;width:${W}px;height:${H}px`
    document.body.append(holder)
    let t = from
    const scene = stage3d(holder, { stage: model.stage, people, keep: true, scale: 1, tap() {},
      source: { spots: () => spotsAt(t), picked: () => false, me: () => me.value || null, label: n => people[n].id, playing: () => true, moment: () => momentAt(spans, t), time: () => t } })
    if (!scene) { holder.remove(); panel.note("This device can't record a clip"); return }
    scene.choose('Director')
    // The song, when it's on the device or can be fetched; else the clip is silent.
    const audio = new AudioContext(), out = audio.createMediaStreamDestination()
    let song = null
    try {
      const kept = await keptFile(`music-${piece}`)
      const blob = kept?.blob ?? (navigator.onLine ? await (await fetch(`/api/dance/music/${piece}/song`, { signal: AbortSignal.timeout(20_000) })).blob() : null)
      if (blob?.size) song = await audio.decodeAudioData(await blob.arrayBuffer())
    } catch (err) { console.error(JSON.stringify({ stage: 'clip-song', detail: String(err) })) }
    // Each frame: the 3D picture, the dancers' numbers, the formation, and the time, onto one canvas that's recorded.
    const paper = document.createElement('canvas')
    paper.width = W
    paper.height = H
    const ctx = paper.getContext('2d')
    const stream = paper.captureStream(30)
    for (const track of out.stream.getAudioTracks()) stream.addTrack(track)
    const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) ?? ''
    const recorder = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 4_000_000 } : {})
    const parts = []
    recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
    const bar = document.createElement('div')
    bar.className = 'clip-bar'
    bar.innerHTML = '<span><b>●</b> Recording <output>0:00</output></span><button type="button">Stop</button>'
    panel.append(bar)
    let frame = 0, began = 0
    const source = song ? audio.createBufferSource() : null
    if (source) { source.buffer = song; source.connect(out); source.connect(audio.destination) }
    const finish = () => {
      if (!taping) return
      taping = null
      cancelAnimationFrame(frame)
      try { source?.stop() } catch {}
      recorder.stop()
    }
    bar.querySelector('button').onclick = finish
    recorder.onstop = () => {
      scene.dispose()
      holder.remove()
      bar.remove()
      audio.close()
      const blob = new Blob(parts, { type: recorder.mimeType || 'video/webm' })
      if (!blob.size) { panel.note("This device couldn't record the clip"); return }
      const file = new File([blob], `${title} formations.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: blob.type })
      if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], title: `${title} formations` }).catch(() => save(file))
      else save(file)
      panel.note(song ? 'Clip made' : 'Clip made, without the song')
    }
    const save = file => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(file)
      a.download = file.name
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
    }
    function paint() {
      frame = requestAnimationFrame(paint)
      t = from + (song ? audio.currentTime - began : (performance.now() - began) / 1000)
      if (t >= end) { finish(); return }
      ctx.drawImage(scene.canvas, 0, 0, W, H)
      ctx.textAlign = 'center'
      ctx.font = '700 18px system-ui, sans-serif'
      for (const p of people) {
        const at = scene.where(p.id)
        if (!at) continue
        ctx.fillStyle = 'rgba(0,0,0,.55)'
        ctx.beginPath(); ctx.roundRect(at.x - 16, at.y - 62, 32, 24, 8); ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.fillText(p.id, at.x, at.y - 44)
      }
      const [i, walking] = momentAt(spans, t)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#fff'
      ctx.font = '700 34px system-ui, sans-serif'
      ctx.fillText(title, 36, 60)
      ctx.font = '500 24px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(255,255,255,.8)'
      ctx.fillText(`${songClock(t)} · ${walking ? `walking to ${nameOf(i + 1)}` : nameOf(i)}`, 36, 96)
      bar.querySelector('output').textContent = songClock(t - from)
    }
    taping = { finish }
    recorder.start(1000)
    if (source) { await audio.resume(); began = audio.currentTime; source.start(0, Math.max(0, from)) }
    else began = performance.now()
    paint()
  }
  const naming = document.createElement('button')
  naming.textContent = 'Names…'
  naming.hidden = !model.editing
  naming.onclick = fromMore(() => { if (!locked && !saving && !playing) pick('names') })
  items.append(naming)
  const review = document.createElement('button')
  review.textContent = 'Drafts'
  review.hidden = !model.backups
  review.onclick = () => recover(panel).catch(() => panel.failed('Unable to read local drafts.'))
  find('.preferences').prepend(review)
  const [undo, redo] = history.children, swap = find('.swap')
  history.hidden = !model.editing
  function enable() {
    close.disabled = saving
    playButton.disabled = saving || dragging || !forms.length
    copy.disabled = naming.disabled = restart.disabled = locked || saving || !!playing
    copy.textContent = showing ? 'Formation…' : 'Start section…'
    // Swap is there only when it can be used: two dancers picked, on a formation, by a leader.
    const still = locked || saving || !!playing || !showing
    swap.hidden = !model.editing || selected.size !== 2
    swap.disabled = still
    undo.disabled = locked || saving || !!playing || !model.undo
    redo.disabled = locked || saving || !!playing || !model.redo
  }
  function savingLocally() {
    saving = true
    enable()
    find('header small').textContent = 'Saving locally…'
  }
  // What the last change was, so the dots can glide into place after the ones that jump.
  let lastAction = ''
  function edit(action, x = 0, y = 0) {
    if (locked || saving || playing) return
    lastAction = action
    savingLocally()
    pick(action, { index, x, y })
  }
  panel.oncancel = e => { if (saving) e.preventDefault() }
  // Arrow keys on the trackpad nudge half a step, as tapping its edges does.
  const nudges = { ArrowLeft: [-.5, 0], ArrowRight: [.5, 0], ArrowUp: [0, -.5], ArrowDown: [0, .5] }
  const nudge = key => { if (showing && selected.size) { const [x, y] = nudges[key]; edit('move', flip(x), y) } }
  swap.onclick = () => edit('swap')
  undo.onclick = () => edit('undo')
  redo.onclick = () => edit('redo')
  // The status line says each new thing with a little lift, and Saved with a tick that fades.
  const status = find('header small')
  new MutationObserver(() => {
    status.classList.toggle('ok', status.textContent === 'Saved')
    status.classList.remove('said')
    void status.offsetWidth
    status.classList.add('said')
  }).observe(status, { childList: true, characterData: true, subtree: true })
  panel.note = message => {
    saving = false
    enable()
    find('header small').textContent = message
  }
  panel.failed = message => { locked = true; panel.note(message) }
  panel.sync = ({ conflict, pending }) => {
    if (conflict) {
      review.hidden = false
      review.textContent = 'Review draft'
      panel.failed(`${conflict}. Draft kept here.`)
    }
    else find('header small').textContent = pending ? `${pending} waiting to sync` : 'Saved'
    unsent = pending
  }
  names.parentElement.lastChild.textContent = people.some(p => p.name) ? ' Show names' : ' Show group labels'
  const map = floor(find('main'), model.stage)
  // Under the dots: where each came from, the way they walk, and where two come close on the way.
  const arrow = svg(svg(map, 'defs', {}), 'marker', { id: 'walk-end', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto' })
  svg(arrow, 'path', { d: 'M0 0L10 5L0 10z', fill: 'var(--purple)' })
  const trails = svg(map, 'g', { 'pointer-events': 'none', class: 'trails' })
  const warned = svg(map, 'g', { 'pointer-events': 'none', class: 'warned' })
  // While playing, each dancer leaves a short fading tail, and a ring spreads from everyone as a formation lands.
  const tails = svg(map, 'g', { 'pointer-events': 'none', class: 'tails' })
  const ripples = svg(map, 'g', { 'pointer-events': 'none', class: 'ripples' })
  // A soft light on the stage follows whoever is picked.
  const light = svg(svg(map, 'defs', {}), 'radialGradient', { id: 'spot-light' })
  svg(light, 'stop', { offset: '0%', 'stop-color': 'var(--violet)', 'stop-opacity': .32 })
  svg(light, 'stop', { offset: '100%', 'stop-color': 'var(--violet)', 'stop-opacity': 0 })
  const spot = svg(map, 'circle', { r: 3, fill: 'url(#spot-light)', class: 'spot', 'pointer-events': 'none' })
  const dots = people.map(p => {
    const dot = svg(map, 'g', { 'data-dancer': p.id })
    // The body moves by animation, the dot by its transform, so the transform always says where they stand.
    const body = svg(dot, 'g', { class: 'body' })
    svg(body, 'circle', { r: .7, class: 'halo', fill: `var(--group${p.color})` })
    svg(body, 'circle', { r: .43, class: 'disc', fill: `var(--group${p.color})`, stroke: 'var(--ink)', 'stroke-width': .04 })
    svg(body, 'text', { y: .15, 'font-weight': 700, 'font-size': .42 }, p.id)
    svg(dot, 'title', {}, `${p.name || p.label} · #${p.id}`)
    const entry = document.createElement('li')
    const toggle = document.createElement('button')
    toggle.style.borderLeft = `5px solid var(--group${p.color})`
    toggle.textContent = `${p.label} (#${p.id})${p.name ? ' · ' + p.name : ''}`
    toggle.onclick = () => pick('one', { value: p.id })
    entry.append(toggle)
    find('ul').append(entry)
    return dot
  })
  const groups = new Map(), clear = find('.picked-count button'), chips = find('.chips')
  clear.onclick = () => pick('clear')
  for (const p of people) {
    if (!groups.has(p.group)) {
      const button = document.createElement('button')
      button.type = 'button'
      button.style.setProperty('--group', `var(--group${p.color})`)
      button.onclick = () => pick('group', { value: p.group })
      chips.append(button)
      groups.set(p.group, { button, members: [] })
    }
    groups.get(p.group).members.push(p.id)
  }
  const tag = svg(map, 'g', { 'pointer-events': 'none' })
  const back = svg(tag, 'rect', { height: .95, y: -.62, rx: .22, fill: 'var(--purple)' })
  const label = svg(tag, 'text', { y: .04, fill: 'var(--card)', 'font-size': .56 })
  let selected = new Set(), showing, dragging = false
  let feel = { speed: 4, boost: true, snapLive: true, snapEnd: true, buzz: true, ghost: true,
    aroundStage: false, turnSnap: false, snapTwist: true }
  try { Object.assign(feel, JSON.parse(localStorage.getItem('dance.trackpad'))) } catch {}
  function updateTag(override) {
    const one = selected.size === 1 && people.find(p => selected.has(p.id))
    tag.style.display = one && showing ? '' : 'none'
    if (!one || !showing) return
    const [x, y] = override ?? showing.dancers[one.id]
    const { half_width, wing, half_depth } = model.stage
    label.textContent = one.name || one.label
    const width = Math.min(2*(half_width+wing), label.getComputedTextLength()+.6)
    back.setAttribute('width', width)
    back.setAttribute('x', -width/2)
    const bound = half_width+wing-width/2
    tag.setAttribute('transform', `translate(${Math.max(-bound, Math.min(x, bound))} ${y + (y < -half_depth+1.4 ? 1.25 : -1)})`)
  }
  // The light sits over the middle of those picked, and leaves when nobody is.
  function placeSpot(at) {
    const spots = at ?? (showing ? [...selected].map(id => showing.dancers[id]).filter(Boolean) : [])
    if (!spots.length) { spot.classList.remove('on'); return }
    const xs = spots.map(s => s[0]), ys = spots.map(s => s[1])
    const reach = Math.max(1.6, (Math.max(...xs) - Math.min(...xs)) / 2 + 1.4, (Math.max(...ys) - Math.min(...ys)) / 2 + 1.4)
    spot.style.transform = `translate(${(Math.max(...xs) + Math.min(...xs)) / 2}px, ${(Math.max(...ys) + Math.min(...ys)) / 2}px) scale(${reach / 3})`
    spot.classList.add('on')
  }
  const entries = panel.querySelectorAll('li button')
  panel.showPicks = ids => {
    const before = selected
    selected = new Set(ids)
    find('output').textContent = `${ids.length} selected`
    find('.picked-count').classList.toggle('some', ids.length > 0)
    clear.disabled = !ids.length
    for (const [name, { button, members }] of groups) {
      const count = members.filter(id => selected.has(id)).length
      button.textContent = `${name} ${count}/${members.length}`
      button.style.setProperty('--fill', `${count / members.length * 100}%`)
      button.setAttribute('aria-pressed', count === members.length ? 'true' : count ? 'mixed' : 'false')
    }
    let added = false
    people.forEach((p, n) => {
      const now = selected.has(p.id)
      dots[n].classList.toggle('picked', now)
      entries[n].setAttribute('aria-pressed', String(now))
      if (now && !before.has(p.id)) {
        added = true
        if (!calm()) dots[n].querySelector('.disc').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' })
      }
    })
    if (added && feel.buzz) navigator.vibrate?.(8)
    placeSpot()
    updateTag()
    enable()
    panel.redrawTrails?.()
  }
  // A sideways swipe across the stage goes to the next or previous formation; a tap picks.
  let swipe = null, swiped = false
  map.addEventListener('pointerdown', e => { swipe = { x: e.clientX, y: e.clientY }; swiped = false })
  map.addEventListener('pointerup', e => {
    if (!swipe || dragging || scrubbing) return
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y
    swipe = null
    if (Math.abs(dx) < 48 || Math.abs(dy) > Math.abs(dx) * .6) return
    swiped = true
    if (playing) stopPlaying()
    step(dx < 0 ? 1 : -1)
  })
  // The stage in 3D, from any seat, or from where this person stands. It draws what the flat stage has.
  const stageMain = find('main')
  const turn = document.createElement('button')
  turn.type = 'button'
  turn.className = 'view-toggle'
  turn.textContent = '3D'
  turn.setAttribute('aria-label', 'Stage in 3D')
  turn.setAttribute('aria-pressed', 'false')
  const cams = document.createElement('div')
  cams.className = 'cameras'
  cams.hidden = true
  cams.setAttribute('role', 'group')
  cams.setAttribute('aria-label', 'Camera')
  for (const name of CAMERAS) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = name
    b.onclick = () => camera(name)
    cams.append(b)
  }
  const ribbonBox = document.createElement('label')
  ribbonBox.innerHTML = '<input type="checkbox" name="ribbons"> Ribbons'
  cams.append(ribbonBox)
  stageMain.append(turn, cams)
  let scene = null, liveTime = 0, liveMoment = [0, 0], ribbonsStale = true
  const spotOf = dot => dot.style.display === 'none' ? null : (dot.getAttribute('transform') ?? '').match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? null
  // Where everyone is `t` seconds into the song, as the flat stage would draw them then.
  const spotsAt = t => {
    const [i, walking] = momentAt(spans, t), to = forms[i + 1]?.dancers
    return people.map(p => forms[i]?.dancers[p.id] ? between(forms[i].dancers[p.id], to?.[p.id], walking) : null)
  }
  function threeD(on) {
    if (on && !scene) {
      const holder = document.createElement('div')
      holder.className = 'stage3d-holder'
      stageMain.append(holder)
      scene = stage3d(holder, { stage: model.stage, people, tap: (x, y, reach) => { if (showing && !dragging) pick('tap', { x, y, index, reach }) },
        source: { spots: () => dots.map(spotOf), picked: id => selected.has(id), me: () => me.value || null, label: n => dots[n].querySelector('text').textContent,
          playing: () => !!playing, moment: () => liveMoment, time: () => liveTime } })
      if (!scene) { holder.remove(); panel.note("3D isn't available on this device"); return }
      scene.holder = holder
      scene.onchange(markCamera)
      let wanted = 'Balcony'
      try { wanted = localStorage.getItem('dance.camera') || wanted } catch {}
      camera(CAMERAS.includes(wanted) ? wanted : 'Balcony')
      ribbons()
    }
    if (!on && scene) { scene.dispose(); scene.holder.remove(); scene = null }
    panel.classList.toggle('in-3d', on)
    turn.setAttribute('aria-pressed', String(on))
    turn.textContent = on ? '2D' : '3D'
    turn.setAttribute('aria-label', on ? 'Flat stage' : 'Stage in 3D')
    cams.hidden = !on
    try { localStorage.setItem('dance.3d', on ? '1' : '0') } catch {}
  }
  function camera(name) {
    if (!scene) return
    if (name === 'My view' && !me.value) { more.showModal(); me.focus(); panel.note('Choose which one you are first'); return }
    scene.choose(name)
    markCamera(name)
    try { localStorage.setItem('dance.camera', name) } catch {}
  }
  function markCamera(name) { for (const b of cams.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.textContent === name)) }
  function ribbons() {
    const on = ribbonBox.firstChild.checked
    scene?.showRibbons(on)
    if (!scene || !on || !ribbonsStale || !forms.length) return
    const end = songEnd()
    scene.ribbons(pathsThrough(people, end, spotsAt, Math.max(.1, end / 600)), end)
    ribbonsStale = false
  }
  ribbonBox.firstChild.onchange = ribbons
  turn.onclick = () => threeD(!scene)
  panel.view3d = () => scene
  map.onclick = e => {
    if (swiped) { swiped = false; return }
    if (!showing || dragging) return
    const ctm = map.getScreenCTM(), inverse = ctm.inverse()
    let { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse)
    // Whether the browser counts the mirror's CSS in where things are on screen differs: undone here if it doesn't.
    if (mirrored && ctm.a > 0) x = -x
    pick('tap', { x, y, index, reach: 22*Math.abs(inverse.a) })
  }
  panel.showPicks([])
  const pad = find('.pad'), settings = find('.pad-settings-button')
  pad.hidden = settings.hidden = !model.editing
  settings.onclick = fromMore(() => {
    const box = document.createElement('dialog')
    box.className = 'pad-settings'
    box.innerHTML = `<h2>Trackpad</h2><form method="dialog">
      <label>Speed <input type="range" min="2" max="14" name="speed"></label>
      <label><input name="boost" type="checkbox"> Fast swipes go further</label>
      <label><input name="snapLive" type="checkbox"> Snap while sliding</label>
      <label><input name="snapEnd" type="checkbox"> Snap on release</label>
      <label><input name="buzz" type="checkbox"> Vibrate on steps</label>
      <label><input name="ghost" type="checkbox"> Show starting positions</label>
      <label><input name="aroundStage" type="checkbox"> Use stage center as pivot</label>
      <label><input name="turnSnap" type="checkbox"> Turn in 15° steps</label>
      <label><input name="snapTwist" type="checkbox"> Snap after turning or pinching</label>
      <button>Done</button></form>`
    for (const input of box.querySelectorAll('input')) {
      if (input.type === 'checkbox') input.checked = feel[input.name]
      else input.value = feel.speed
      input.oninput = () => {
        feel[input.name] = input.type === 'checkbox' ? input.checked : Number(input.value)
        try { localStorage.setItem('dance.trackpad', JSON.stringify(feel)) } catch { panel.note('Settings last until closing') }
      }
    }
    document.body.append(box)
    box.onclose = () => box.remove()
    box.showModal()
  })
  const origins = svg(map, 'g', { 'pointer-events': 'none', opacity: .36 })
  // Once someone has used the trackpad a few times, its instructions step back to a sign; they come back while moving.
  const taught = pad.innerHTML
  let uses = 0
  try { uses = Number(localStorage.getItem('dance.pad.uses')) || 0 } catch {}
  pad.setAttribute('aria-description', pad.textContent)
  const instruction = () => uses >= 3 ? '<span class="sign" aria-hidden="true">✥</span>' : taught
  pad.innerHTML = instruction()
  const pivot = svg(map, 'circle', { r: .25, fill: 'var(--card)', stroke: 'var(--purple)', 'stroke-width': .1, 'pointer-events': 'none' })
  pivot.style.display = 'none'
  let lastStep
  function hold(on) {
    dragging = on
    pad.classList.toggle('moving', on)
    for (const el of panel.querySelectorAll('header,aside,nav,.preferences,ul')) el.inert = on
    if (!on) { origins.replaceChildren(); pivot.style.display = 'none'; pad.innerHTML = instruction() }
    else { uses++; try { localStorage.setItem('dance.pad.uses', uses) } catch {} }
  }
  panel.preview = data => {
    if (!dragging || !showing) return
    const steps = data.steps ?? data
    const changed = new Map(steps.map(s => [s.id, [s.after.x, s.after.y]]))
    people.forEach(({ id }, n) => {
      if (!selected.has(id)) return
      const [x,y] = changed.get(id) ?? showing.dancers[id]
      dots[n].setAttribute('transform', `translate(${x} ${y})`)
      if (selected.size === 1) updateTag([x,y])
    })
    placeSpot(people.filter(p => selected.has(p.id)).map(p => changed.get(p.id) ?? showing.dancers[p.id]))
    if (data.twist) {
      pivot.style.display = ''
      pivot.setAttribute('cx', data.pivot.x)
      pivot.setAttribute('cy', data.pivot.y)
      const t = data.twist
      pad.textContent = t.turning ? `Turn ${Math.round(t.degrees)}°` : t.scaling ? `Scale ${t.scale.toFixed(2)}×` : 'Turn or pinch…'
      return
    }
    const s = steps[0]
    const dx = s ? s.after.x-s.before.x : 0, dy = s ? s.after.y-s.before.y : 0
    pad.textContent = `${dx.toFixed(1)} across · ${dy.toFixed(1)} down`
    const tick = `${Math.round(dx*2)},${Math.round(dy*2)}`
    if (feel.buzz && tick !== lastStep) navigator.vibrate?.(6)
    lastStep = tick
  }
  // In the mirror, what's on the right is the stage's left: a finger's way across, or the edge it taps, swaps.
  const mirror = (action, step) => !mirrored || !step ? step : action === 'edge' ? { ...step, x: 1 - step.x } : { ...step, x: -step.x }
  const disposePad = trackpad(pad, {
    begin() {
      if (saving || locked || playing || !showing) return false
      if (!selected.size) { panel.note('Select dancers first'); return false }
      hold(true)
      lastStep = '0,0'
      if (feel.ghost) for (const id of selected) {
        const [cx,cy] = showing.dancers[id]
        svg(origins, 'circle', { cx, cy, r: .42, fill: 'var(--purple)' })
      }
      pick('start')
      return true
    },
    change: (action, step) => pick(action, { ...mirror(action, step), index, feel }),
    finish(action, step) {
      hold(false)
      show(chapter, part)
      if (locked) return
      savingLocally()
      pick(action, { ...mirror(action, step), index, feel })
    },
    cancel() { hold(false); show(chapter, part) }
  })
  const colors = getComputedStyle(document.documentElement)
  const palette = people.map(p => colors.getPropertyValue(`--group${p.color}`))
  function preview(i, partial = false) {
    const canvas = document.createElement('canvas')
    canvas.width = 204
    canvas.height = 76
    const ctx = canvas.getContext('2d')
    const { half_width: w, half_depth: d, wing } = model.stage
    const scale = Math.min(98/(w+wing), 34/d)
    ctx.translate(102, 38)
    ctx.strokeStyle = colors.getPropertyValue('--soft')
    ctx.strokeRect(-w*scale, -d*scale, w*2*scale, d*2*scale)
    people.forEach((p, n) => {
      const [x, y] = partial && !selected.has(p.id) ? showing.dancers[p.id] : forms[i].dancers[p.id]
      ctx.fillStyle = palette[n]
      ctx.beginPath()
      ctx.arc(x*scale, y*scale, 3.5, 0, 2*Math.PI)
      ctx.fill()
    })
    return canvas
  }
  copy.onclick = () => {
    const box = document.createElement('dialog')
    box.className = 'copy-positions'
    box.innerHTML = `<h2></h2><p></p><form method="dialog"><button value="">Cancel</button></form>`
    const form = box.querySelector('form')
    const creating = !showing
    const whom = !creating && selected.size ? `${selected.size} selected` : 'Everyone'
    const destination = `${chapters[chapter].name}, count ${chapters[chapter].starts[part] ?? 0}`
    box.querySelector('h2').textContent = creating ? 'Start section' : destination
    box.querySelector('p').textContent = `Copy positions: ${whom} · into ${destination}`
    for (const [action, i] of [['previous', index-1], ['next', creating ? index : index+1]]) {
      if (!forms[i]) continue
      const source = chapters.find(c => i >= c.first && i < c.first+c.starts.length)
      const button = document.createElement('button')
      button.value = action
      button.append(preview(i, !creating && selected.size > 0), `Copy ${action} · ${source.name}, count ${source.starts[i-source.first]}`)
      form.lastElementChild.before(button)
    }
    if (!creating) {
      const current = chapters[chapter]
      if (current.walks?.length) {
        const timing = document.createElement('fieldset')
        timing.innerHTML = `<legend>Timing</legend>
          <label>Start at count <input name="target" type="number" inputmode="numeric" min="1" max="512" required></label>
          <label>Walk for <select name="counts"></select> counts</label>
          <button value="timing">Apply timing</button>`
        const start = timing.querySelector('input')
        start.disabled = !part
        start.parentElement.hidden = !part
        start.value = current.starts[part]
        const counts = timing.querySelector('select')
        for (const n of new Set([2,4,8,16,current.walks[part]])) counts.add(new Option(n, n))
        counts.value = current.walks[part]
        form.lastElementChild.before(timing)
        for (const b of form.querySelectorAll('button:not([value=timing])')) b.formNoValidate = true
      }
      const spread = document.createElement('button')
      spread.value = 'grid'
      spread.textContent = `Spread into grid · ${whom}`
      form.lastElementChild.before(spread)
      const add = document.createElement('button')
      add.value = 'append'
      add.textContent = 'Add formation after the last'
      form.lastElementChild.before(add)
      if (part) {
        const remove = document.createElement('button')
        remove.value = 'removePart'
        remove.textContent = `Remove formation ${String.fromCharCode(65+part)}`
        form.lastElementChild.before(remove)
      }
    }
    document.body.append(box)
    box.onclose = () => {
      box.remove()
      if (!box.returnValue || !panel.open || locked || saving) return
      if (box.returnValue === 'timing') {
        savingLocally()
        pick('timing', { value: chapters[chapter].id, index, target: Number(form.elements.target.value),
          counts: Number(form.elements.counts.value) })
        return
      }
      if (['append', 'removePart'].includes(box.returnValue)) {
        if (box.returnValue === 'removePart' && !confirm(`Remove ${destination} for everyone? Undo can restore it.`)) return
        savingLocally()
        pick(box.returnValue, { value: chapters[chapter].id, index })
        return
      }
      if (!creating) return edit(box.returnValue)
      savingLocally()
      pick('create', { value: chapters[chapter].id, index: box.returnValue === 'previous' ? index-1 : index })
    }
    box.showModal()
  }
  // Playing: the dots walk on the song's clock, the song's own when it's on the page, else a silent one. The strips
  // follow, and stopping leaves the formation danced then on screen, to edit.
  playButton.onclick = () => {
    if (playing) { stopPlaying(); return }
    if (saving || dragging || !forms.length) return
    pick('play', { index: Math.max(0, Math.min(index, forms.length - 1)) })
  }
  panel.play = ({ from, heard }) => {
    if (!panel.open || saving || dragging) return
    playing = { from, heard, began: performance.now(), shown: -1 }
    // Anything already under way when it starts has been said.
    called = new Set(spans.map((s, k) => k).filter(k => spans[k + 1] && spans[k].leave - 1.6 < from))
    counted = ''
    playButton.textContent = '❚❚'
    playButton.setAttribute('aria-label', 'Stop playing')
    panel.classList.add('playing')
    spot.classList.remove('on')
    pad.hidden = true
    enable()
    drawTrails()
    cancelAnimationFrame(playFrame)
    playFrame = requestAnimationFrame(playTick)
  }
  function clockNow() {
    const since = (performance.now() - playing.began) / 1000
    if (!playing.heard) return since > 1 + (spans.at(-1)?.arrive ?? 0) - playing.from + 2 ? null : playing.from + since
    const now = soundNow()
    // The song is given a moment to start, and stopping it elsewhere stops this.
    if (!now || (!now.playing && since > 1.5)) return null
    return now.playing ? now.at : playing.from
  }
  function playTick() {
    if (!playing || !panel.open) return
    const t = clockNow()
    if (t === null) { stopPlaying(); return }
    const i = momentAt(spans, t)[0]
    if (i !== playing.shown) {
      const landed = playing.shown >= 0
      playing.shown = i
      showFormation(i)
      if (landed) ripple(i)
    }
    drawAt(t)
    coach(t)
    playFrame = requestAnimationFrame(playTick)
  }
  const showFormation = (i, glide = false) => {
    const c = chapters.findIndex(c => i >= c.first && i < c.first + c.starts.length)
    if (c >= 0) show(c, i - chapters[c].first, glide)
  }
  function ripple(i) {
    if (calm()) return
    people.forEach((p, n) => {
      const at = forms[i].dancers[p.id]
      if (!at) return
      const ring = svg(ripples, 'circle', { cx: at[0], cy: at[1], r: .45, fill: 'none', stroke: `var(--group${p.color})`, 'stroke-width': .08 })
      ring.style.transformBox = 'fill-box'
      ring.style.transformOrigin = 'center'
      ring.animate([{ transform: 'scale(1)', opacity: .9 }, { transform: 'scale(3)', opacity: 0 }], { duration: 650, easing: 'ease-out' }).onfinish = () => ring.remove()
    })
  }
  // Where each dot was a moment ago, for its tail.
  let trail = []
  function drawTails(now) {
    if (calm() || !playing) { tails.replaceChildren(); trail = []; return }
    trail.push(now)
    if (trail.length > 8) trail.shift()
    tails.replaceChildren()
    const from = trail[0]
    people.forEach((p, n) => {
      const a = from[n], b = now[n]
      if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < .05) return
      svg(tails, 'line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: `var(--group${p.color})`, 'stroke-width': .5, 'stroke-linecap': 'round', opacity: .28 })
    })
  }
  // Everyone where they are `t` seconds into the song, between formations if they're walking.
  function drawAt(t) {
    const [i, walking] = momentAt(spans, t)
    for (const dot of dots) dot.style.display = ''
    const to = forms[i + 1]?.dancers
    const now = people.map((p, n) => {
      const at = forms[i].dancers[p.id]
      if (!at) return null
      const [x, y] = between(at, to?.[p.id], walking)
      dots[n].setAttribute('transform', `translate(${x} ${y})`)
      if (selected.size === 1 && selected.has(p.id)) updateTag([x, y])
      return [x, y]
    })
    drawTails(now)
    liveTime = t
    liveMoment = [i, walking]
    find('nav small').textContent = `${songClock(t)}${walking ? ` · walking to ${nameOf(i + 1)}` : ''}`
    placeHead(t)
  }
  // The whole song along the bottom: a tick where each formation is reached, its walk shaded before it. Dragging
  // along it shows any moment, and letting go opens the formation nearest then.
  const timeline = find('.timeline'), head = timeline.querySelector('.now')
  const songEnd = () => Math.max(model.length || 0, (spans.at(-1)?.arrive ?? 0) + 4, ...chapters.map(c => c.at + 4))
  function drawTimeline() {
    for (const old of timeline.querySelectorAll('i,b')) old.remove()
    const all = songEnd(), at = (el, a, b = a) => { el.style.left = `${a / all * 100}%`; el.style.width = b > a ? `${(b - a) / all * 100}%` : ''; el.dataset.at = a; timeline.append(el) }
    spans.forEach((span, k) => {
      if (k && span.arrive > spans[k - 1].leave) at(document.createElement('b'), spans[k - 1].leave, span.arrive)
      at(document.createElement('i'), span.arrive)
    })
    for (const c of chapters) { const cue = document.createElement('i'); cue.className = 'cue'; at(cue, c.at) }
    timeline.setAttribute('aria-valuemin', 0)
    timeline.setAttribute('aria-valuemax', Math.round(all))
  }
  function placeHead(t) {
    head.style.left = `${Math.max(0, Math.min(1, t / songEnd())) * 100}%`
    // What's been reached lights up.
    for (const tick of timeline.querySelectorAll('i,b')) tick.classList.toggle('past', Number(tick.dataset.at) <= t + .01)
    timeline.setAttribute('aria-valuenow', Math.round(t))
    timeline.setAttribute('aria-valuetext', songClock(t))
  }
  let scrubbing = false
  const timeAt = e => { const box = timeline.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * songEnd() }
  timeline.onpointerdown = e => {
    if (dragging || saving || !forms.length) return
    stopPlaying()
    scrubbing = true
    timeline.setPointerCapture(e.pointerId)
    drawAt(timeAt(e))
  }
  timeline.onpointermove = e => { if (scrubbing) drawAt(timeAt(e)) }
  timeline.onpointerup = e => {
    if (!scrubbing) return
    scrubbing = false
    const [i, walking] = momentAt(spans, timeAt(e))
    showFormation(walking > .5 ? i + 1 : i, true)
  }
  timeline.onpointercancel = () => { if (scrubbing) { scrubbing = false; show(chapter, part) } }
  try { pathsBox.checked = localStorage.getItem('dance.paths') === '1' } catch {}
  pathsBox.onchange = () => {
    try { localStorage.setItem('dance.paths', pathsBox.checked ? '1' : '0') } catch {}
    drawTrails()
  }
  const hidden = new Set()
  const warning = find('.close-passes'), [selectClose, hideClose] = warning.querySelectorAll('button')
  const nameFor = id => { const p = people.find(p => p.id === id); return p ? `${p.name || p.label} (#${id})` : `#${id}` }
  // The walk into the formation on screen, for everyone or only those selected, and the close passes on it.
  function drawTrails() {
    trails.replaceChildren()
    warned.replaceChildren()
    const here = playing || !showing ? [] : passes?.[index] ?? []
    const shown = here.length && !hidden.has(index)
    warning.hidden = !shown
    if (shown) {
      const first = here[0]
      warning.firstChild.textContent = `⚠ ${nameFor(first.a)} and ${nameFor(first.b)} ${first.part >= .999 ? 'stand' : 'pass'} ${first.gap.toFixed(1)} apart` +
        (here.length > 1 ? `, and ${here.length - 1} more close` : '')
      for (const p of here) svg(warned, 'circle', { cx: p.x, cy: p.y, r: .62, fill: 'none', stroke: 'var(--red, #c62828)', 'stroke-width': .09, 'stroke-dasharray': '.18 .1' })
    }
    if (!pathsBox.checked || playing || !showing || index === 0) return
    const before = forms[index - 1].dancers
    for (const p of people) {
      if (selected.size && !selected.has(p.id)) continue
      const a = before[p.id], b = showing.dancers[p.id]
      if (!a || !b) continue
      svg(trails, 'circle', { cx: a[0], cy: a[1], r: .36, fill: `var(--group${p.color})`, opacity: .35 })
      const far = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (far < 1) continue
      // Stopping at the dot's edge, so the arrow shows.
      const end = (far - .5) / far
      svg(trails, 'line', { x1: a[0], y1: a[1], x2: a[0] + (b[0] - a[0]) * end, y2: a[1] + (b[1] - a[1]) * end,
        stroke: 'var(--purple)', 'stroke-width': .07, 'marker-end': 'url(#walk-end)', opacity: .8, pathLength: 1 })
    }
  }
  selectClose.onclick = () => {
    const here = passes?.[index] ?? []
    const ids = [...new Set(here.flatMap(p => [p.a, p.b]))]
    pick('clear')
    for (const id of ids) pick('one', { value: id })
  }
  hideClose.onclick = () => { hidden.add(index); drawTrails() }
  panel.redrawTrails = drawTrails
  function nameOf(k) {
    const c = chapters.find(c => k >= c.first && k < c.first + c.starts.length)
    return !c ? '' : c.starts.length > 1 ? `${c.name} ${String.fromCharCode(65 + k - c.first)}` : c.name
  }
  function stopPlaying() {
    cancelAnimationFrame(playFrame)
    if (!playing) return
    if (playing.heard) pick('pause')
    playing = null
    playButton.textContent = '▶'
    playButton.setAttribute('aria-label', 'Play from here')
    panel.classList.remove('playing')
    drawTails()
    show(chapter, part, true)
  }
  let chapter = -1, part = 0
  const sections = filmstrip(find('aside [role=group]'), c => show(c, 0, true))
  const parts = letters(find('.letters'), j => show(chapter, j, true))
  const refreshSections = () => sections.set(chapters.map(({ name, first, starts }, c) => ({
    title: name, caption: `${times[c]} · ${starts.length || 'Empty'}`,
    preview: starts.length ? preview(first) : null
  })))
  refreshSections()
  // Where each dot is drawn now, to glide from.
  const drawn = () => dots.map(d => (d.getAttribute('transform') ?? '').match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number))
  function show(c, j, glide = false) {
    const current = chapters[c]
    if (!current) return
    const was = glide && !playing && !dragging && !calm() ? drawn() : null
    const { first, starts, name } = current
    if (chapter !== c) {
      parts.set(starts.map((at, k) => ({
        title: String.fromCharCode(65+k), caption: `Count ${at}`
      })))
      sections.select(c)
    }
    chapter = c
    part = j
    parts.select(j)
    index = first + j
    find('nav strong').textContent = name
    const walk = current.walks?.[j]
    find('nav small').textContent = starts.length ? `${index+1} of ${forms.length} · ${songClock(spans[index]?.arrive ?? current.at)}` +
      (walk && index ? ` · Walk ${walk} counts` : '') : 'No formation yet'
    for (const dot of dots) dot.style.display = starts.length ? '' : 'none'
    showing = starts.length ? forms[index] : null
    if (!playing) { liveTime = spans[index]?.arrive ?? current.at; liveMoment = [index, 0] }
    placeHead(starts.length ? spans[index]?.arrive ?? current.at : current.at)
    pad.hidden = !model.editing || !showing || !!playing
    updateTag()
    enable()
    if (!starts.length) { map.setAttribute('aria-label', `${name}: empty stage`); drawTrails(); return }
    const form = forms[index]
    map.setAttribute('aria-label', `${form.name}. Audience below. ` + people.map(p =>
      `${p.label} (#${p.id}) ${p.name}: ${form.dancers[p.id]?.join(', ')}`).join('; '))
    people.forEach((p, n) => {
      const [x, y] = form.dancers[p.id]
      dots[n].setAttribute('transform', `translate(${x} ${y})`)
      // They walk there, a little apart, rather than jump.
      const from = was?.[n]
      if (from && dots[n].style.display !== 'none' && (from[0] !== x || from[1] !== y))
        dots[n].firstChild.animate([{ transform: `translate(${from[0] - x}px, ${from[1] - y}px)` }, { transform: 'none' }],
          { duration: 380, delay: Math.min(n * 12, 160), easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' })
    })
    placeSpot()
    drawTrails()
    panel.classList.toggle('one-letter', starts.length <= 1)
  }
  panel.committed = (i, sheet, history, movement, timing, close) => {
    ribbonsStale = true
    setTimeout(() => ribbons())
    if (close) passes = close
    if (timing) { spans = timing; drawTimeline() }
    model.undo = !!history.past.length
    model.redo = !!history.future.length
    saving = false
    if (movement.created || movement.part || movement.timing?.length) {
      forms = sheet.plan.formations
      chapters = sheet.chapters
      chapter = -1
      refreshSections()
      const c = chapters.findIndex(c => c.id === movement.cue)
      const starts = chapters[c].starts
      const target = movement.timing?.find(t => t.at === movement.at)?.to ?? movement.at
      const focus = movement.removing ? starts.filter(at => at < movement.at).length-1 : starts.indexOf(target)
      show(c, Math.max(0, focus), lastAction === 'undo' || lastAction === 'redo')
      lastAction = ''
      if (movement.timing?.length > 1) find('nav small').textContent += ` · ${movement.timing.length} formations adjusted`
      return
    }
    forms[i] = sheet.plan.formations[i]
    const c = chapters.findIndex(s => i >= s.first && i < s.first+s.starts.length)
    const j = i - chapters[c].first
    show(c, j, ['undo', 'redo', 'swap', 'grid', 'previous', 'next', 'move'].includes(lastAction))
    lastAction = ''

    parts.replacePreview(j, preview(i))
    if (!j) sections.replacePreview(c, preview(i))
  }
  function markMe() { people.forEach((p, n) => dots[n].classList.toggle('me', p.id === me.value)) }
  markMe()
  panel.renamed = fresh => {
    saving = false
    for (const p of fresh) {
      const n = people.findIndex(q => q.id === p.id)
      if (n < 0) continue
      people[n].name = p.name
      dots[n].querySelector('title').textContent = `${p.name || p.label} · #${p.id}`
      entries[n].textContent = `${p.label} (#${p.id})${p.name ? ' · ' + p.name : ''}`
    }
    names.parentElement.lastChild.textContent = people.some(p => p.name) ? ' Show names' : ' Show group labels'
    names.onchange()
    for (const [n, p] of people.entries()) me.options[n + 1].textContent = `${p.name || p.label} (#${p.id})`
    updateTag()
    enable()
    find('header small').textContent = 'Names saved locally'
  }
  names.addEventListener('change', () => panel.classList.toggle('with-names', names.checked))
  names.onchange = () => people.forEach((p, n) => {
    const text = dots[n].querySelector('text')
    const label = names.checked ? (p.name && p.name.length <= 4 ? p.name : p.label.length <= 4 ? p.label : p.id) : p.id
    text.textContent = label
    text.setAttribute('font-size', Math.min(.42, 1.4 / label.length))
  })
  // One formation on, or back, crossing into the next section or the one before.
  function step(by) {
    if (by < 0) part ? show(chapter, part-1, true) : show(chapter-1, Math.max(0, (chapters[chapter-1]?.starts.length ?? 0)-1), true)
    else part+1 < chapters[chapter].starts.length ? show(chapter, part+1, true) : show(chapter+1, 0, true)
  }
  panel.onkeydown = e => {
    if (dragging) { e.preventDefault(); return }
    if (e.target === pad && e.key.startsWith('Arrow')) {
      e.preventDefault()
      nudge(e.key)
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) redo.click()
      else undo.click()
      return
    }
    if (e.key === ' ' && !e.target.closest('button,input,select,textarea,.pad,.timeline')) {
      e.preventDefault()
      playButton.click()
      return
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      if (playing) stopPlaying()
      step(e.key === 'ArrowLeft' ? -1 : 1)
    }
  }
  // One closing after another has opened mustn't forget the new one.
  panel.onclose = () => { taping?.finish(); scene?.dispose(); scene = null; stopPlaying(); disposePad(); sections.dispose(); parts.dispose(); panel.remove(); if (!document.querySelector('#formations')) pick('close') }
  drawTimeline()
  try { if (localStorage.getItem('dance.3d') === '1') requestAnimationFrame(() => panel.open && threeD(true)) } catch {}
  const start = chapters.findIndex(c => index >= c.first && index < c.first + c.starts.length)
  show(start, index - chapters[start].first)
  if (model.conflict || model.pending) panel.sync(model)
  document.body.append(panel)
  panel.showModal()
}

// Where everyone is while a video plays, on the song's clock: song time is the video's plus `offset`. Blood gives each
// formation's span (dance.StagePlan.spans); between one's `leave` and the next one's `arrive` they walk in a straight
// line, as dance.StagePlan.spots_at. Tapping a dancer follows them, and is remembered for the piece.
// The video's spots on its picture, while one is open.
let filmMarks = null

// A newer list of videos came, with a different line-up kept for everyone for the one open.
export function filmLineup({ body }) {
  const { film, lineup } = JSON.parse(body)
  if (filmMarks?.film === film) filmMarks.marks.share(lineup)
}

export function filmStage({ body }) {
  const model = JSON.parse(body)
  const panel = document.querySelector('#film[open]'), slot = panel?.querySelector('.beside'), video = panel?.querySelector('video')
  if (!slot || !video) return
  const { people, forms, spans, labels, offset } = model
  let followed = whoAmI(model.piece)
  const caption = document.createElement('p')
  caption.className = 'film-stage-caption'
  caption.setAttribute('aria-live', 'off')
  // The whole editor, on the formation danced now. The video waits underneath.
  const open = document.createElement('button')
  open.type = 'button'
  open.textContent = 'Open formations'
  open.onclick = () => { video.pause(); pick('open', { value: model.piece, x: Math.max(0, video.currentTime + offset) }) }
  const row = document.createElement('div')
  row.className = 'film-stage-row'
  row.append(caption, open)
  // The stage in 3D beside the video, and everyone's spots drawn on the video itself once its corners are shown.
  const tools = document.createElement('div')
  tools.className = 'film-tools'
  const chip = (text, label) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (label) b.setAttribute('aria-label', label); tools.append(b); return b }
  const solid = chip('3D', 'Stage in 3D'), onVideo = chip('Spots on video'), lineUp = chip('Line up…', 'Line up the stage'), discard = chip('Clear', 'Clear the line-up')
  const holder = document.createElement('div')
  holder.className = 'film-stage'
  slot.replaceChildren(row, tools, holder)
  const map = floor(holder, model.stage)
  map.setAttribute('aria-label', 'Where everyone is, in step with the video. Audience below.')
  const dots = people.map(p => {
    const dot = svg(map, 'g', { 'data-dancer': p.id })
    svg(dot, 'circle', { r: .43, fill: `var(--group${p.color})`, stroke: 'var(--ink)', 'stroke-width': .04 })
    svg(dot, 'text', { y: .15, 'font-weight': 700, 'font-size': .42 }, p.id)
    svg(dot, 'title', {}, `${p.name || p.label} · #${p.id}`)
    dot.onclick = () => {
      followed = followed === p.id ? null : p.id
      iAm(model.piece, followed)
      last = ''
    }
    return dot
  })
  const tag = svg(map, 'g', { 'pointer-events': 'none' })
  const back = svg(tag, 'rect', { height: .95, y: -.62, rx: .22, fill: 'var(--purple)' })
  const label = svg(tag, 'text', { y: .04, fill: 'var(--card)', 'font-size': .56 })
  let last = '', frame = 0, current = people.map(() => null), moment = [0, 0], songAt = 0
  function draw() {
    if (!slot.isConnected || !holder.isConnected) return
    frame = requestAnimationFrame(draw)
    const t = video.currentTime + offset
    const key = `${t.toFixed(3)} ${followed} ${video.clientWidth}x${video.clientHeight} ${marks.state}`
    if (key === last) return
    last = key
    const [i, part] = momentAt(spans, t)
    moment = [i, part]
    songAt = Math.max(0, t)
    const from = forms[i].dancers, to = forms[i + 1]?.dancers
    current = people.map(p => from[p.id] ? between(from[p.id], to?.[p.id], part) : null)
    paintVideo()
    caption.textContent = t < 0 ? `Before the song · ${labels[0]}` : part ? `${labels[i]} → ${labels[i + 1]}` : labels[i]
    people.forEach((p, n) => {
      const a = from[p.id]
      if (!a) { dots[n].style.display = 'none'; return }
      dots[n].style.display = ''
      const [x, y] = between(a, to?.[p.id], part)
      dots[n].setAttribute('transform', `translate(${x} ${y})`)
      dots[n].classList.toggle('picked', p.id === followed)
      dots[n].style.opacity = followed && p.id !== followed ? .55 : ''
      if (p.id !== followed) return
      label.textContent = p.name || p.label
      const { half_width, wing, half_depth } = model.stage
      const width = Math.min(2 * (half_width + wing), label.getComputedTextLength() + .6)
      back.setAttribute('width', width)
      back.setAttribute('x', -width / 2)
      const bound = half_width + wing - width / 2
      tag.setAttribute('transform', `translate(${Math.max(-bound, Math.min(x, bound))} ${y + (y < -half_depth + 1.4 ? 1.25 : -1)})`)
    })
    tag.style.display = followed && people.some(p => p.id === followed && from[p.id]) ? '' : 'none'
  }

  // 3D: the same spots, from any seat. A tap follows whoever is nearest.
  let scene = null
  // 3D unless this device was switched to the flat stage, so a shared link shows it in 3D.
  solid.onclick = () => { threeD(!scene); try { localStorage.setItem('dance.film3d', scene ? '1' : '0') } catch {} }
  function threeD(on) {
    if (!on && scene) { scene.dispose(); scene = null; map.style.visibility = ''; holder.classList.remove('in-3d') }
    else if (on && !scene) {
      scene = stage3d(holder, { stage: model.stage, people,
        tap: (x, y, reach) => {
          let best = null, least = Math.max(reach, 1)
          current.forEach((at, n) => { const far = at && Math.hypot(at[0] - x, at[1] - y); if (at && far <= least) { least = far; best = people[n].id } })
          followed = best && best !== followed ? best : null
          iAm(model.piece, followed)
          last = ''
        },
        source: { spots: () => current, picked: id => id === followed, me: () => followed, label: n => people[n].id,
          playing: () => !video.paused, moment: () => moment, time: () => songAt } })
      if (!scene) { if (on !== 'quietly') caption.textContent = "3D isn't available on this device"; solid.hidden = on === 'quietly'; return }
      scene.choose('Balcony')
      map.style.visibility = 'hidden'
      holder.classList.add('in-3d')
    }
    solid.setAttribute('aria-pressed', String(!!scene))
  }
  let flat = false
  try { flat = localStorage.getItem('dance.film3d') === '0' } catch {}
  if (!flat) threeD('quietly')

  // On the video: everyone's spots on the picture once its stage corners are tapped (floorSpots), kept per video.
  for (const old of panel.querySelectorAll('.film-spots, .film-lineup')) old.remove()
  const marks = floorSpots(panel, video, { stage: model.stage, people, keep: `dance.lineup.${model.film}`, given: model.lineup,
    made: corners => { if (model.shares) { model.lineup = corners; pick('lineup', { value: model.film.replace(/^video-/, ''), corners }) } },
    cleared: () => { if (model.shares) { model.lineup = []; pick('lineup', { value: model.film.replace(/^video-/, ''), corners: [] }) } },
    spots: () => current, followed: () => followed, told: text => { caption.textContent = text }, changed: () => { last = ''; onVideo.setAttribute('aria-pressed', String(marks.on)); discard.hidden = !marks.lined } })
  discard.hidden = !marks.lined
  filmMarks = { film: model.film, marks }
  discard.onclick = () => {
    if (!confirm(model.shares && model.lineup?.length ? 'Clear the line-up for everyone? The spots go until it is lined up again.' : 'Clear the line-up? The spots go until it is lined up again.')) return
    marks.clear()
    caption.textContent = 'Line-up cleared'
  }
  const paintVideo = () => marks.paint()
  onVideo.onclick = () => marks.lined ? marks.show(!marks.on) : lineUp.click()
  lineUp.onclick = () => { video.pause(); marks.lineUp() }
  onVideo.setAttribute('aria-pressed', String(marks.on))
  draw()
  panel.addEventListener('close', () => { cancelAnimationFrame(frame); scene?.dispose(); marks.dispose() }, { once: true })
}

// Everyone's spots drawn over a picture of the floor, a video or a live camera, where their feet should be. The stage's
// four corners, tapped once on the picture, give the floor's homography; it's kept on the device under `keep`.
// `spots()` and `followed()` say what to draw, `told` passes on a note, and `changed` hears that what shows changed.
// `given` is a line-up kept for everyone (eight numbers), used when this device hasn't made its own, and `made` hears
// the corners of one made here.
// `cleared` hears that it was thrown away. Off stays off, and a line-up thrown away stays away on this device until a
// different one is kept for everyone.
export function floorSpots(host, media, { stage, people, keep, spots, followed, given = [], made = () => {}, cleared = () => {}, told = () => {}, changed = () => {} }) {
  let lineup = null, on = false, catching = null, off = false
  const store = (key, value) => { try { if (!keep) return; value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value) } catch {} }
  try { lineup = keep ? JSON.parse(localStorage.getItem(keep)) : null } catch {}
  try { off = !!keep && localStorage.getItem(`${keep}.off`) === '1' } catch {}
  const dropped = lineup?.dropped ?? null
  if (!lineup?.h) lineup = null
  on = !!lineup && !off
  const over = svg(host, 'svg', { class: 'film-spots', 'aria-hidden': 'true' })
  const banner = document.createElement('div')
  banner.className = 'film-lineup'
  banner.hidden = true
  host.append(banner)
  const { half_width: w, half_depth: d } = stage
  const CORNERS = [['back left', -w, -d], ['back right', w, -d], ['front right', w, d], ['front left', -w, d]]
  const fromGiven = () => {
    if (lineup || given?.length !== 8 || JSON.stringify(given) === JSON.stringify(dropped)) return
    const h = homography(CORNERS.map(([, x, y]) => [x, y]), [0, 2, 4, 6].map(i => [given[i], given[i + 1]]))
    if (h) { lineup = { h, shared: true }; on = !off }
  }
  fromGiven()
  // Where the picture is inside the media's box, which keeps its shape with bars at the sides or top.
  function picture() {
    const vw = media.videoWidth || 16, vh = media.videoHeight || 9, W = media.clientWidth, H = media.clientHeight
    const fill = getComputedStyle(media).objectFit === 'cover'
    const k = (fill ? Math.max : Math.min)(W / vw, H / vh), hr = host.getBoundingClientRect(), mr = media.getBoundingClientRect()
    return { left: mr.left - hr.left + host.scrollLeft - host.clientLeft + (W - vw * k) / 2, top: mr.top - hr.top + host.scrollTop - host.clientTop + (H - vh * k) / 2, width: vw * k, height: vh * k }
  }
  function paint() {
    const showing = (on && lineup) || catching
    over.style.display = showing ? '' : 'none'
    over.style.pointerEvents = catching ? 'auto' : 'none'
    if (!showing) return
    const box = picture()
    Object.assign(over.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` })
    over.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
    over.replaceChildren()
    const at = (u, v) => [u * box.width, v * box.height]
    if (catching) {
      catching.forEach(([u, v], k) => {
        const [x, y] = at(u, v)
        svg(over, 'circle', { cx: x, cy: y, r: 9, fill: 'none', stroke: '#fff', 'stroke-width': 3 })
        svg(over, 'text', { x, y: y - 14, fill: '#fff', 'font-size': 13, 'font-weight': 700, 'text-anchor': 'middle' }, k + 1)
      })
      return
    }
    const to = (x, y) => { const [u, v] = homographyAt(lineup.h, x, y); return at(u, v) }
    svg(over, 'polygon', { points: CORNERS.map(([, x, y]) => to(x, y).join(',')).join(' '), fill: 'none', stroke: '#fff', 'stroke-opacity': .35, 'stroke-width': 1.5, 'stroke-dasharray': '6 5' })
    const now = spots(), mine = followed()
    people.forEach((p, n) => {
      const spot = now[n]
      if (!spot) return
      const ring = Array.from({ length: 20 }, (_, k) => { const a = k / 20 * 2 * Math.PI; return to(spot[0] + Math.cos(a) * .45, spot[1] + Math.sin(a) * .45).join(',') }).join(' ')
      const me = p.id === mine
      svg(over, 'polygon', { points: ring, fill: `var(--group${p.color})`, 'fill-opacity': me ? .35 : .18, stroke: `var(--group${p.color})`, 'stroke-width': me ? 4 : 2.5 })
      const [x, y] = to(spot[0], spot[1] - .45)
      svg(over, 'text', { x, y: y - 6, fill: '#fff', stroke: '#000', 'stroke-width': 3, 'paint-order': 'stroke', 'font-size': me ? 15 : 12, 'font-weight': 800, 'text-anchor': 'middle' }, me ? (p.name || p.label) : p.id)
    })
  }
  function ask() {
    banner.hidden = false
    const k = catching.length
    banner.innerHTML = `<span>Tap the <b>${CORNERS[k][0]}</b> corner of the stage <small>(${k + 1} of 4, as the camera sees it)</small></span>` +
      '<button type="button" value="back">Back</button><button type="button" value="cancel">Cancel</button>'
    banner.onclick = e => {
      const b = e.target.closest('button')
      if (b?.value === 'cancel') { catching = null; banner.hidden = true; changed() }
      if (b?.value === 'back') { catching.pop(); ask(); changed() }
    }
  }
  over.addEventListener('click', e => {
    if (!catching) return
    const r = over.getBoundingClientRect()
    catching.push([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height])
    if (catching.length < 4) { ask(); changed(); return }
    const h = homography(CORNERS.map(([, x, y]) => [x, y]), catching)
    const tapped = catching
    catching = null
    banner.hidden = true
    if (!h) { told("Those corners don't make a stage; try again"); changed(); return }
    const corners = tapped.flat().map(n => Math.round(n * 10000) / 10000)
    lineup = { h }
    store(keep, JSON.stringify(lineup))
    store(`${keep}.off`, null)
    on = true
    made(corners)
    changed()
  })
  return {
    paint,
    lineUp() { catching = []; on = false; ask(); changed() },
    show(yes) { on = yes && !!lineup; store(`${keep}.off`, on ? null : '1'); changed() },
    // Throws it away: this device's, and the one kept for everyone is no longer shown here.
    clear() {
      const shared = !!lineup?.shared
      lineup = null
      on = false
      catching = null
      banner.hidden = true
      store(keep, given?.length === 8 ? JSON.stringify({ dropped: given }) : null)
      store(`${keep}.off`, null)
      cleared(shared)
      changed()
    },
    get on() { return on },
    get lined() { return !!lineup },
    // The one kept for everyone changed while this was open: shown unless this device has its own.
    share(next = []) {
      if (JSON.stringify(next) === JSON.stringify(given ?? [])) return
      given = next
      if (lineup?.shared) { lineup = null; on = false }
      fromGiven()
      changed()
    },
    get catching() { return !!catching },
    get state() { return `${on} ${catching?.length}` },
    dispose() { over.remove(); banner.remove() },
  }
}

// The homography taking four stage points to four points of the picture (0 to 1 across and down): eight equations
// solved by elimination, with the last entry fixed at 1. Null when the points are in a line.
export function homography(from, to) {
  const a = [], b = []
  from.forEach(([x, y], k) => {
    const [u, v] = to[k]
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u)
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v)
  })
  for (let c = 0; c < 8; c++) {
    let p = c
    for (let r = c + 1; r < 8; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    if (Math.abs(a[p][c]) < 1e-9) return null
    ;[a[c], a[p]] = [a[p], a[c]]; [b[c], b[p]] = [b[p], b[c]]
    for (let r = 0; r < 8; r++) {
      if (r === c) continue
      const f = a[r][c] / a[c][c]
      for (let k = c; k < 8; k++) a[r][k] -= f * a[c][k]
      b[r] -= f * b[c]
    }
  }
  return [...b.map((v, i) => v / a[i][i]), 1]
}
export function homographyAt(h, x, y) {
  const z = h[6] * x + h[7] * y + h[8]
  return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z]
}
