// Putting an app on someone's home screen or dock: with one tap where the browser has a way to ask, else
// with the steps for the browser they're in. Offered once on a phone, and always in the account menu.
const KEY = 'install' // on this device, and not part of what signing out clears
const agent = navigator.userAgent
const ipad = /Macintosh/.test(agent) && navigator.maxTouchPoints > 1
const isInstalled = () => ['standalone', 'minimal-ui', 'fullscreen'].some(m => matchMedia(`(display-mode: ${m})`).matches) || !!navigator.standalone

// Chrome and Edge hand over their own install prompt, to show when asked.
let prompt = null, changed = () => {}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; changed() })
addEventListener('appinstalled', () => { prompt = null; dialog.close(); changed(true) })

const dialog = document.getElementById('install')
dialog.querySelector('button').onclick = () => dialog.close()

const SHARE = '<svg viewBox="0 0 24 24" role="img" aria-label="Share"><path d="M12 15V3m0 0L8 7m4-4 4 4M7 11H5v10h14V11h-2"/></svg>'
const PLUS = '<svg viewBox="0 0 24 24" role="img" aria-label="plus"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8m-4-4h8"/></svg>'

// What to do in this browser, as steps of HTML; `name` is one of ours.
export function stepsFor(agent, ipad, name) {
  if (/iPhone|iPod|iPad/.test(agent) || ipad) {
    // A page opened inside another app, such as from a message, can't be installed from there.
    if (!/Safari\//.test(agent) || /FBAN|FBAV|Instagram|GSA\//.test(agent)) return ['Open this page in <b>Safari</b>: look for a compass, or “Open in browser” in the menu.', 'Then choose <b>Install</b> again from Account at the bottom right.']
    return [
      `Tap <b>Share</b> ${SHARE} by the address. If you don't see it, tap <b>•••</b> first.`,
      `Scroll down and tap <b>Add to Home Screen</b> ${PLUS}. It may be under <b>More</b>.`,
      'If there\'s a switch for <b>Open as Web App</b>, leave it on. Tap <b>Add</b>.',
    ]
  }
  if (/Android/.test(agent)) return /Firefox/.test(agent)
    ? ['Tap <b>⋮</b> by the address.', 'Tap <b>Add app to Home screen</b> or <b>Install</b>, then <b>Add</b>.']
    : ['Tap <b>⋮</b> or <b>≡</b> in your browser.', 'Tap <b>Add to Home screen</b>, then <b>Install</b>.', `Is it there already? Look for ${name} among your apps.`]
  if (/Edg\/|Chrome\//.test(agent)) return ['Click the <b>install</b> icon at the right end of the address bar.', `No icon? ${name} may be installed already: look among your apps.`]
  if (/Macintosh/.test(agent) && /Safari\//.test(agent)) return ['In the menu bar, choose <b>File</b>, then <b>Add to Dock…</b>', 'Click <b>Add</b>.']
  return ['This browser can\'t install apps. Open this page in Chrome, Edge or Safari, and choose <b>Install</b> there.']
}

async function ask() {
  const p = prompt
  prompt = null // each works once; the browser gives another if they say no
  await p.prompt()
  const { outcome } = await p.userChoice
  if (outcome === 'accepted') dialog.close()
  changed()
}

export function homeScreen(name, icon) {
  const failed = err => console.error(JSON.stringify({ stage: 'install', detail: String(err) }))
  function guide() {
    dialog.querySelector('img').src = icon
    dialog.querySelector('h2').textContent = `Install ${name}`
    const steps = dialog.querySelector('ol'), go = dialog.querySelector('.primary')
    go.hidden = !prompt
    steps.hidden = !!prompt
    steps.innerHTML = stepsFor(agent, ipad, name).map(s => `<li>${s}</li>`).join('')
    go.onclick = () => ask().catch(failed)
    if (!dialog.open) dialog.showModal()
  }
  const install = () => prompt ? ask().catch(failed) : guide()

  // On a phone, offered from the second visit, until they answer.
  const offer = document.getElementById('offer')
  const known = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} } }
  const keep = more => localStorage.setItem(KEY, JSON.stringify({ ...known(), ...more }))
  const answered = () => { keep({ answered: true }); offer.hidden = true }
  if (!isInstalled() && matchMedia('(pointer: coarse)').matches) {
    if (!sessionStorage.getItem(KEY)) { sessionStorage.setItem(KEY, '1'); keep({ visits: (known().visits ?? 0) + 1 }) }
    offer.querySelector('span').textContent = `Keep ${name} on your home screen`
    const [yes, no] = offer.querySelectorAll('button')
    yes.onclick = () => { answered(); install() }
    no.onclick = answered
    offer.hidden = !!known().answered || known().visits < 2
  }

  // The page of apps sends people here to install this one.
  const query = new URLSearchParams(location.search)
  if (query.has('install')) {
    query.delete('install')
    history.replaceState(null, '', query.size ? `?${query}` : location.pathname)
    if (!isInstalled()) guide()
  }
  return {
    // For the account menu; none once it's installed and open as an app.
    offered: () => !isInstalled(),
    install,
    onChange(f) { changed = done => { if (done) offer.hidden = true; if (dialog.open) guide(); f() } },
  }
}
