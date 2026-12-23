// The bar at the top of every app: the apps this person may open, one tap away, and their account.
// It's drawn from what was kept on the device, then again from what the server says.
const strip = document.querySelector('#apps div'), account = document.getElementById('account')

const made = (tag, about, ...inside) => {
  const e = Object.assign(document.createElement(tag), about)
  e.append(...inside)
  return e
}

export function appBar(here, saved, leave) {
  let menu = null

  function draw() {
    if (!menu) return
    // Through the app's sign-in, which lets someone signed in straight past. With no signal, the app itself.
    const way = a => menu.who && navigator.onLine ? `${a.url}auth/signin` : a.url
    strip.replaceChildren(...menu.apps.map(a => {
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
    account.replaceChildren(...menu.who
      ? [made('p', {}, menu.who), made('a', { href: menu.home }, 'All apps'), ...(menu.admin ? [made('a', { href: menu.admin }, 'Who can use what'), about] : []), act('Sign out', '/auth/logout')]
      : [act('Sign in', '/auth/signin')])
  }
  function read(text) {
    try { menu = JSON.parse(text) } catch (err) { console.error(JSON.stringify({ stage: 'bar', detail: String(err) })) }
    draw()
  }
  async function ask() {
    try {
      const r = await fetch('/api/apps', { signal: AbortSignal.timeout(15_000) })
      if (!r.ok) throw Error(`HTTP ${r.status}`)
      const text = await r.text()
      saved.set('apps', text)
      read(text)
    } catch (err) { console.error(JSON.stringify({ stage: 'bar-apps', detail: String(err) })) }
  }
  addEventListener('offline', draw)
  addEventListener('online', ask)
  const last = saved.get('apps')
  if (last) read(last)
  if (navigator.onLine) ask()

  // Whether they came here from another of these apps.
  return () => {
    const from = URL.canParse(document.referrer) ? new URL(document.referrer).origin : ''
    return from !== location.origin && !!menu?.apps.some(a => new URL(a.url).origin === from)
  }
}
