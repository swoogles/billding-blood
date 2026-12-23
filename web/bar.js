// The bar at the top of every app: the apps this person may open, one tap away, and their account.
// It's drawn from what was kept on the device, then again from what the server says.
const strip = document.querySelector('#apps div'), account = document.getElementById('account')

const made = (tag, about, ...inside) => {
  const e = Object.assign(document.createElement(tag), about)
  e.append(...inside)
  return e
}

// Whether this browser tells an admin when someone asks to get in, and turning that on or off.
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
export function appBar(here, saved, leave, home, { display, drew = () => {} } = {}) {
  let menu = null

  function draw(fresh = false) {
    if (!menu) return
    // Through the app's sign-in, which lets someone signed in straight past. With no signal, the app itself.
    const way = a => menu.who && navigator.onLine ? `${a.url}auth/signin` : a.url
    const mark = document.querySelector('#apps button')
    mark.dataset.asking = menu.asking || ''
    mark.setAttribute('aria-label', menu.asking ? `Account, ${menu.asking} asking to get in` : 'Account')
    // The page of apps has them all on it already.
    if (here !== 'home') strip.replaceChildren(...menu.apps.map(a => {
      const link = made('a', { href: a.name === here ? '/' : way(a) }, made('img', { src: `/icon-${a.name}.svg`, alt: '' }), a.title)
      if (a.name === here) link.setAttribute('aria-current', 'page')
      return link
    }))
    strip.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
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
      tell.textContent = on ? 'Stop telling me who asks' : 'Tell me when someone asks'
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
      ? [made('p', {}, menu.who), ...(here === 'home' ? [] : [made('a', { href: menu.home }, 'All apps')]), ...(menu.admin ? [made('a', { href: menu.admin }, menu.asking ? `Who can use what (${menu.asking} asking)` : 'Who can use what'), made('a', { href: `${menu.admin}/invite` }, 'Invite people'), tell, about] : []), ...install, act('Sign out', '/auth/logout')]
      : [act('Sign in', '/auth/signin'), ...install])
    if (menu.who && display) account.firstChild.after(display.panel)
    drew(menu, way, fresh)
  }
  function read(text, fresh = false) {
    try { menu = JSON.parse(text) } catch (err) { console.error(JSON.stringify({ stage: 'bar', detail: String(err) })) }
    display?.read(menu?.who || '', fresh)
    draw(fresh)
  }
  async function ask() {
    try {
      const r = await fetch('/api/apps', { signal: AbortSignal.timeout(15_000) })
      if (!r.ok) throw Error(`HTTP ${r.status}`)
      const text = await r.text()
      saved.set('apps', text)
      read(text, true)
      // Signed in, but not let into this app.
      if (menu?.ask) location.replace(menu.ask)
    } catch (err) {
      console.error(JSON.stringify({ stage: 'bar-apps', detail: String(err) }))
      if (!menu) drew(null)
    }
  }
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
  // Whether they came here from another of these apps.
  function fromAnotherApp() {
    const from = URL.canParse(document.referrer) ? new URL(document.referrer).origin : ''
    return from !== location.origin && !!menu?.apps.some(a => new URL(a.url).origin === from)
  }
  return { address, fromAnotherApp }
}
