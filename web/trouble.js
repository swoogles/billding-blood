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
