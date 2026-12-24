// When the page can't draw: it says so in the server's log, and opens itself again where it was. Drawing without the
// graphics chip is slower and doesn't break, so after any trouble this tab does.
const PLAIN = 'draws without the graphics chip', REOPENED = 'opened itself again at'
const AGAIN = 60_000 // broken twice within this, opening again won't help

export const plain = () => !!sessionStorage.getItem(PLAIN)

export function report(stage, err) {
  const detail = String(err?.stack ?? err).slice(0, 600)
  console.error(JSON.stringify({ stage, detail }))
  const size = `${innerWidth}x${innerHeight} at ${devicePixelRatio}`
  fetch('/api/trouble', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stage, detail, size }) }).catch(() => {}) // no signal: it's in the console
}

// The graphics chip was taken away, and the page has gone on without it.
export function lost(stage, err) {
  sessionStorage.setItem(PLAIN, '1')
  report(stage, err)
}

// Nothing more can be drawn. `mayLose()` says when opening again would lose something.
export function broken(err, mayLose) {
  lost('page-broken', err)
  const last = Number(sessionStorage.getItem(REOPENED) ?? 0)
  if (Date.now() - last > AGAIN && !mayLose()) {
    sessionStorage.setItem(REOPENED, Date.now())
    location.reload()
    return
  }
  say('This page stopped working.')
}

// It never opened: a file didn't come, or they've already gone somewhere else.
export function unopened(err) {
  // By then, a page that was only being left is gone.
  setTimeout(() => { report('page-unopened', err); say("This page couldn't open.") }, 1000)
}

function say(what) {
  const box = document.getElementById('error'), again = document.createElement('button')
  again.type = 'button'
  again.textContent = 'Open it again'
  again.onclick = () => location.reload()
  box.replaceChildren(what, again)
  box.hidden = false
}

// Looks every few seconds at whether the page can really be seen, as it can go blank with nothing failing: squeezed out of
// sight, or its canvas emptied by the device. `frame()` is what was last drawn, `repair()` lays it out and draws it again.
export function watchOver({ frame, repair, mayLose }) {
  const surface = document.getElementById('surface'), small = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  let bad = 0
  function unseen() {
    const view = visualViewport ?? { offsetLeft: 0, offsetTop: 0, width: innerWidth, height: innerHeight }, box = surface.getBoundingClientRect()
    const across = Math.min(box.right, view.offsetLeft + view.width) - Math.max(box.left, view.offsetLeft)
    const down = Math.min(box.bottom, view.offsetTop + view.height) - Math.max(box.top, view.offsetTop)
    const typing = document.activeElement?.matches('input, textarea, select')
    if (!typing && Math.max(0, across) * Math.max(0, down) < 0.1 * view.width * view.height) return 'out of sight'
    const words = document.getElementById('labels')
    if (!frame()?.runs.length || !words?.width || !words.height) return ''
    const w = small.canvas.width = Math.ceil(words.width / 8), h = small.canvas.height = Math.ceil(words.height / 8)
    small.drawImage(words, 0, 0, w, h)
    const dots = small.getImageData(0, 0, w, h).data
    for (let i = 3; i < dots.length; i += 4) if (dots[i]) return ''
    return 'nothing drawn'
  }
  function look() {
    if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return
    const why = unseen()
    if (!why) { bad = 0; return }
    bad++
    const box = surface.getBoundingClientRect(), v = visualViewport
    const saw = `${why}, look ${bad}: surface ${[box.left, box.top, box.width, box.height].map(Math.round)}, body ${document.body.style.height}, view ${v && [v.offsetLeft, v.offsetTop, v.width, v.height].map(Math.round)} at ${v?.scale}, ${frame()?.runs.length} labels`
    if (bad === 1) { report('page-blank', saw); repair(); setTimeout(look, 300) }
    else if (bad === 2) broken(saw, mayLose)
  }
  setInterval(look, 2_000)
}
