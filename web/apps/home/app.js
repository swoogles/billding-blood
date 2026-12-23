// The page of apps, at the bare address: what this person may open, and for an admin, who else may.
import { appBar } from '/bar.js'
import { homeScreen } from '/home.js'
import { installed } from '/install.js'
import { kept } from '/outbox.js'

const saved = kept('home'), main = document.querySelector('main')
const made = (tag, about, ...inside) => {
  const e = Object.assign(document.createElement(tag), about)
  e.append(...inside)
  return e
}
const card = (href, title, about, icon) => made('a', { href, className: icon ? 'card app' : 'card' },
  ...(icon ? [made('img', { src: icon, alt: '' })] : []), made('span', {}, made('b', {}, title), made('small', {}, about)))

// Someone who was signed in anywhere here goes straight through, so it's worth trying once in a tab.
const TRIED = 'tried to sign in'
function leave(path) {
  sessionStorage.setItem(TRIED, '1')
  if (path === '/auth/logout') {
    if (!navigator.onLine) { alert("You're offline. Connect to sign out."); return }
    saved.clear()
  }
  location.assign(path)
}

let staying = false
function draw(menu, way, fresh) {
  if (fresh && !menu?.who && !sessionStorage.getItem(TRIED)) {
    sessionStorage.setItem(TRIED, '1')
    location.replace('/auth/signin')
    return
  }
  // Not on the way to signing in: Safari can lose a service worker that's begun while a page is leaving.
  if (!staying) installed(() => false)
  staying = true
  if (!menu) {
    main.replaceChildren(made('h1', {}, 'Apps'), made('p', {}, navigator.onLine ? "Your apps didn't load." : "You're offline."),
      made('button', { type: 'button', onclick: () => location.reload() }, 'Try again'))
    return
  }
  main.replaceChildren(
    made('h1', {}, menu.who ? 'Your apps' : 'Apps'),
    ...menu.apps.map(a => card(way(a), a.long, a.about, `/icon-${a.name}.svg`)),
    ...(menu.who ? [card('/install', 'Put them on your phone or computer', 'Each with its own icon, working with no signal')]
      : [made('button', { type: 'button', className: 'primary', onclick: () => leave('/auth/signin') }, 'Sign in for the rest')]),
    ...(menu.admin ? [made('h2', {}, 'Admin'),
      card(menu.admin, 'Who can use what', menu.asking ? `${menu.asking} asking to get in` : "Who gets into each app, and who's asking"),
      card(`${menu.admin}/invite`, 'Invite people', "By email, before they've signed in")] : []))
}

appBar('home', saved, leave, homeScreen('Billding', '/icon.svg'), { drew: draw })
