// Account and All apps share the same bottom position on every screen.
// It's drawn from what was kept on the device, then again from what the server says.
import { shining } from './shine.js'

const account = document.getElementById('account')

const made = (tag, about, ...inside) => {
  const e = Object.assign(document.createElement(tag), about)
  e.append(...inside)
  return e
}

// Whether this browser tells an admin when someone asks to get in or a page breaks, and turning that on or off.
const registration = async () => window.PushManager ? await navigator.serviceWorker?.getRegistration() : null
const listening = async () => Notification.permission === 'granted' && !!await (await registration())?.pushManager.getSubscription()
async function setAlerts(on, key) {
  const push = (await registration()).pushManager
  // Before anything else that waits: a browser only asks right after a tap.
  const sub = on ? await push.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : await push.getSubscription()
  if (!sub) return
  const r = await fetch('/api/alerts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint, on }) })
  if (!r.ok) throw Error(await r.text())
  if (!on) await sub.unsubscribe()
}

// `drew(menu, way, fresh)` runs when it has been drawn, with where each app is, and whether that's from the server just now.
// It's given null when there's nothing to draw: they aren't kept here, and the server didn't say.
// How long ago `at` was, as people say it.
function ago(at) {
  const min = Math.round((Date.now() - at) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// `release`, where the page has one: when this device got the app's release and last looked for a newer one, as
// `{ got, looked }`, and `look()`, which looks now and says whether one is coming.
export function appBar(here, saved, leave, home, { display, release, actions = () => [], drew = () => {} } = {}) {
  let menu = null
  let looking = ''
  // Whether they're getting updates: when this release came, and a way to look for the next one now.
  function releaseLines() {
    if (!release) return []
    const { got, looked } = release.seen()
    const said = made('p', { className: 'release' }, [got ? `Updated ${ago(got)}` : '', looked ? `checked ${ago(looked)}` : ''].filter(Boolean).join(' · '))
    const look = made('button', { type: 'button', onclick: async () => {
      look.disabled = true
      looking = 'Looking…'
      look.textContent = looking
      looking = await release.look() ? 'Updating: it reopens in a moment' : 'Up to date'
      draw()
    } }, looking || 'Check for updates')
    if (looking === 'Updating: it reopens in a moment') look.disabled = true
    return [said, look]
  }

  function draw(fresh = false) {
    if (!menu) return
    // Through the app's sign-in, which lets someone signed in straight past. With no signal, the app itself.
    const way = a => menu.who && navigator.onLine ? `${a.url}auth/signin` : a.url
    const links = actions().map(({ label, run }) => made('button', { type: 'button', onclick: () => { account.hidePopover(); run() } }, label))
    if (here !== 'home') links.push(made('a', { href: way({url: menu.home}) }, 'All apps'))
    const mark = document.querySelector('#apps button')
    mark.dataset.asking = menu.asking || ''
    mark.setAttribute('aria-label', menu.asking ? `Account, ${menu.asking} asking to get in` : 'Account')
    const act = (text, path) => made('button', { type: 'button', onclick: () => { account.hidePopover(); leave(path) } }, text)
    // Where they are goes in when it's tapped. A screenshot can't be sent this way: they attach it there.
    const about = made('a', { target: '_blank', rel: 'noopener' }, 'Ask Claude about this screen')
    about.onclick = () => {
      account.hidePopover()
      about.href = menu.claude + encodeURIComponent(`In the ${here} app, at ${location.href} (${innerWidth}×${innerHeight}). My latest screenshot shows it. `)
    }
    about.href = menu.claude
    const tell = made('button', { type: 'button', hidden: true })
    if (menu.alerts) registration().then(async r => {
      if (!r) return
      const on = await listening()
      tell.textContent = on ? 'Stop notifying me' : 'Notify me of requests and breakages'
      tell.hidden = false
      tell.onclick = async () => {
        try { await setAlerts(!on, menu.alerts) } catch (err) {
          console.error(JSON.stringify({ stage: 'alerts', detail: String(err) }))
          alert(Notification.permission === 'denied' ? "Notifications are turned off for this app. Turn them on in your device's settings." : "That didn't work. Try again in a moment.")
        }
        draw()
      }
    }).catch(err => console.error(JSON.stringify({ stage: 'alerts', detail: String(err) })))
    const install = home.offered() ? [made('button', { type: 'button', onclick: () => { account.hidePopover(); home.install() } }, 'Install this app')] : []
    account.replaceChildren(...menu.who
      ? [made('p', {}, menu.who), ...links, ...(menu.admin ? [made('a', { href: menu.admin }, menu.asking ? `Who can use what (${menu.asking} asking)` : 'Who can use what'), made('a', { href: `${menu.admin}/invite` }, 'Invite people'), tell, about] : []), ...install, ...releaseLines(), act('Sign out', '/auth/logout')]
      : [act('Sign in', '/auth/signin'), ...links, ...install, ...releaseLines()])
    if (menu.who && display) account.firstChild.after(display.panel)
    drew(menu, way, fresh)
  }
  function read(text, fresh = false) {
    try { menu = JSON.parse(text) } catch (err) { console.error(JSON.stringify({ stage: 'bar', detail: String(err) })) }
    display?.read(menu?.who || '', fresh)
    draw(fresh)
  }
  async function ask() {
    // AbortSignal.timeout's timer keeps a page alive in Chrome until it fires, so pages that load in quick succession pile up. This sets
    // its own timer and clears it once the answer is read.
    const cut = new AbortController(), stop = setTimeout(() => cut.abort(new DOMException('signal timed out', 'TimeoutError')), 15_000)
    try {
      const r = await fetch('/api/apps', { signal: cut.signal })
      if (!r.ok) throw Error(`HTTP ${r.status}`)
      const text = await r.text()
      saved.set('apps', text)
      read(text, true)
      // Signed in, but not let into this app. Never twice in a row: coming straight back means asking can't help, and the
      // app says why itself.
      const sent = Number(sessionStorage.getItem('bar.asked') ?? 0)
      if (menu?.ask && Date.now() - sent > 30_000) {
        sessionStorage.setItem('bar.asked', String(Date.now()))
        location.replace(menu.ask)
      }
    } catch (err) {
      console.error(JSON.stringify({ stage: 'bar-apps', detail: String(err) }))
      if (!menu) drew(null)
    } finally {
      clearTimeout(stop)
    }
  }
  // Opened again, it says how long ago as of now.
  account.addEventListener('toggle', e => { if (e.newState === 'open') { if (looking !== 'Updating: it reopens in a moment') looking = ''; draw() } })
  home.onChange(() => draw())
  addEventListener('offline', () => draw())
  addEventListener('online', ask)
  // An admin sees new requests on coming back.
  document.addEventListener('visibilitychange', () => { if (menu?.admin && document.visibilityState === 'visible' && navigator.onLine) ask() })
  const last = saved.get('apps')
  if (last) read(last)
  if (navigator.onLine) ask()
  else if (!menu) drew(null)

  // Where `path` is in another app they may open, or null when there's no such app for them.
  function address(name, path) {
    const app = menu?.apps.find(a => a.name === name)
    if (!app) return null
    return menu.who && navigator.onLine ? `${app.url}auth/signin?return=${encodeURIComponent(path)}` : new URL(path, app.url).href
  }
  // The app called `name`, if they may open it.
  const app = name => menu?.apps.find(a => a.name === name) ?? null
  // The app they came here from, if it's another of these, with the page of apps as "All apps". On a first visit
  // there's no list of apps yet, so it's any page of this site, with no name.
  function cameFrom() {
    const from = URL.canParse(document.referrer) ? new URL(document.referrer).origin : ''
    // Signing in isn't coming from an app.
    if (!from || from === location.origin || new URL(from).hostname.startsWith('auth.')) return null
    if (!menu) {
      const site = host => host.endsWith('localhost') ? 'localhost' : host.split('.').slice(-2).join('.')
      return site(new URL(from).hostname) === site(location.hostname) ? {} : null
    }
    if (new URL(menu.home).origin === from) return { title: 'All apps' }
    return menu.apps.find(a => new URL(a.url).origin === from) ?? null
  }
  const fromAnotherApp = () => !!cameFrom()
  // Where Blood's highlights are, or "" before the server has said.
  const highlights = () => menu?.highlights ?? ''
  const shine = shining(saved, highlights)
  return { address, app, cameFrom, fromAnotherApp, highlights, shine }
}
