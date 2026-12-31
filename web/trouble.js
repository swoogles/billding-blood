// When a page goes wrong: it says so in the server's log, which tells an admin of a page that broke (server/trouble.blood). A blood-web
// page that can't draw opens itself again once, then says so with a way to try again, rather than staying blank. tools/blood_web.mjs
// loads this on every such page before anything else, so it hears of what goes wrong even when the rest never loads.
const REOPENED = 'opened itself again at'
const AGAIN = 60_000 // broken twice within this, opening again won't help
const WAIT = 20_000 // after loading, an island not drawn by then isn't coming
// What only breaks the island: blood-web's own errors, and a trap in its WASM.
const FATAL = /WASM trap|blood-web:|BWOP|WASM fetch failed/

// Not too many, and each once: a page that throws on every frame says so a few times, not for ever.
const sent = new Set()
let left = 5

/** Logs it, and tells the server: the stage, what went wrong without any address's query, and the screen's size, nothing on the page. */
export function report(stage, err) {
  const detail = described(err).replace(/(\/\/[^\s?#)'"]*)[?#][^\s)'"]*/g, '$1').slice(0, 600)
  console.error(JSON.stringify({ stage, detail }))
  if (sent.has(stage + detail) || left <= 0) return
  sent.add(stage + detail)
  left--
  const size = `${innerWidth}x${innerHeight} at ${devicePixelRatio}`
  fetch('/api/trouble', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stage, detail, size }) }).catch(() => {}) // no signal: it's in the console
}

// Safari's stack leaves out the message, and a WASM trap's cause is what trapped.
function described(err) {
  if (!(err instanceof Error)) return String(err)
  const stack = err.stack ?? '', said = `${err.name}: ${err.message}`
  return (stack.includes(err.message) ? stack : `${said}\n${stack}`) + (err.cause ? `\ncaused by ${described(err.cause)}` : '')
}

const islands = () => [...document.querySelectorAll('[data-bw-island]')]
const drawn = () => islands().every(i => i.getAttribute('data-bw-hydrated') === '1')
// Something typed that opening again would lose.
const typing = () => [...document.querySelectorAll('input:not([type=hidden]), textarea')].some(e => e.value && e.getClientRects().length)

// A page being left cuts its loading short, as web/bar.js sends a stranger to ask: that isn't broken.
let given = false, leaving = false
addEventListener('pagehide', () => { leaving = true })
addEventListener('pageshow', () => { leaving = false })
/** Nothing more can be drawn: opens the page again, once in a while at most, or says so. Offline, with nothing drawn, it says that. */
export function broken(stage, err) {
  if (given || leaving) return
  given = true
  report(stage, err)
  if (!navigator.onLine && !drawn()) return say("You're offline, and this page isn't kept on this device yet. Connect, then reload.")
  const last = Number(sessionStorage.getItem(REOPENED) ?? 0)
  if (Date.now() - last > AGAIN && !typing()) {
    sessionStorage.setItem(REOPENED, String(Date.now()))
    location.reload()
    return
  }
  say(drawn() ? 'This page stopped working.' : "This page couldn't open.")
}

function say(what) {
  const box = document.createElement('div'), words = document.createElement('p'), again = document.createElement('button')
  box.id = 'page-trouble'
  box.setAttribute('role', 'alert')
  box.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem 1rem;padding:1rem'
  words.style.margin = '0'
  words.textContent = what
  again.type = 'button'
  again.textContent = 'Reload'
  again.onclick = () => location.reload()
  box.append(words, again)
  const first = islands()[0]
  if (first) first.before(box)
  else document.body.prepend(box)
}

/** Watches over this page's islands: what goes wrong is reported, and one that breaks or never draws is opened again. */
export function watchOver(wait = WAIT) {
  const fatal = err => FATAL.test(String(err?.message ?? err))
  addEventListener('error', e => {
    if (!(e instanceof ErrorEvent)) return
    const err = e.error ?? e.message
    if (fatal(err)) broken('page-broken', err)
    else report('page-error', err)
  })
  addEventListener('unhandledrejection', e => {
    if (fatal(e.reason)) broken('page-broken', e.reason)
    else report('page-error', e.reason)
  })
  // blood-boot catches what stops an island opening, and only logs it.
  const log = console.error.bind(console)
  console.error = (...said) => {
    log(...said)
    // By a moment later, a page that was only being left is gone.
    if (typeof said[0] === 'string' && said[0].startsWith('blood-boot:')) setTimeout(() => broken('page-unopened', said.map(described).join(' ')), 1000)
  }
  const look = () => setTimeout(() => { if (!drawn()) broken('page-blank', `not drawn ${wait / 1000}s after loading`) }, wait)
  if (document.readyState === 'complete') look()
  else addEventListener('load', look, { once: true })
}

if (islands().length) watchOver()
