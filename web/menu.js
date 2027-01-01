// The menu every app shares, on canvas pages and blood-web pages alike: Account, with signing in and out, all the apps,
// installing, and for an admin who can use what (bar.js draws it from /api/apps). It needs web/parts/account.html,
// menu.html and install.html on the page, and /menu.css. A canvas page passes its own `saved`, `leave` and `display`.
import { appBar } from './bar.js'
import { homeScreen } from './home.js'
import { kept } from './outbox.js'

// Pages are as tall as --app-height, falling back to 100dvh. Installed on Android, Chrome can make 100dvh taller than the window
// (crbug.com/463721080) and say the bottom inset is 0, hiding the bar behind the system's buttons. The window's own height is right.
const fit = () => document.documentElement.style.setProperty('--app-height', `${innerHeight}px`)
fit()
addEventListener('resize', fit)

// `forget` clears anything else the page keeps, before signing out.
// `release` says when this device got the app's release and last looked for a newer one, and looks now (web/blood-web/start.js).
// An app can offer its own actions in Account. Ask again on each draw, including when the menu opens.
export function menu(app, name, { saved = kept(app), forget = async () => {}, beforeLogout, leave = path => goTo(path, saved, forget, beforeLogout), display, release, actions } = {}) {
  return appBar(app, saved, leave, homeScreen(name, '/icon.svg'), { display, release, actions })
}

// Signing out leaves nothing kept here; signing in comes back to where they are now.
async function goTo(path, saved, forget, beforeLogout) {
  if (path === '/auth/logout') {
    if (beforeLogout && !await beforeLogout()) return
    saved.clear()
    try { await forget() } catch (err) { console.error(JSON.stringify({ stage: 'forget', detail: String(err) })) }
  }
  location.assign(path === '/auth/signin' ? `${path}?return=${encodeURIComponent(location.pathname + location.search)}` : path)
}
