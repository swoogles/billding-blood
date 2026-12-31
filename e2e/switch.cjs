// Making an app's new page its main app, and taking that back (tools/switched.mjs), on one device that had the canvas page and had
// tried the new one: Help, whose worker shows its notifications, and one that isn't on the list yet and whose new page shares the
// canvas page's keys rather than carrying them over (Bus, then the next). Switched, / is the new page and opens with no signal,
// the old addresses land there, and the canvas page is at /old/; switched back, / is the canvas page again, with no signal too.
// Needs ./build.sh; it switches a copy of web/dist, as ./build.sh would with both on the list.
const fs = require('fs'), path = require('path')
const { run, up, down, check, until, shot } = require('./harness.cjs')

const ROOT = path.join(__dirname, '..'), FROM = path.join(ROOT, process.env.WEB_DIR ?? 'web/dist')
const SWITCHED = path.join(ROOT, `out/switch-${process.pid}/dist`)
const ON = require('../tools/switched.mjs').SWITCHED
const APPS = [{ app: 'help', host: 'help' }, [{ app: 'bus', host: 'bus' }, { app: 'openspaces', host: 'openspaces' }, { app: 'discuss', host: 'discuss' }].find(a => !ON.includes(a.app))]
if (APPS.some(a => !a || ON.includes(a.app))) throw Error(`switch.cjs needs apps that aren't switched yet: ${ON.join(', ')} are`)

// Which page is showing, once it has drawn: the canvas page, whose module fills in what a screen reader reads (as harness.cjs's tree), or the new page's island.
const which = p => p.evaluate(() => document.querySelector('#words *, #access *, #actions *') ? 'canvas' : document.querySelector('[data-bw-island] *') ? 'new' : '')
const shows = (p, page) => async () => await which(p) === page
const at = p => { const u = new URL(p.url()); return u.pathname + u.search }
const version = p => p.evaluate(() => document.getElementById('version')?.textContent.trim() ?? '')
const scopes = p => p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname).sort().join(' '))
const releases = p => p.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('release-')).length)
const stored = p => p.evaluate(() => Object.keys(localStorage).sort())

run(async person => {
  const { switchApp } = await import('../tools/switched.mjs')
  fs.rmSync(path.dirname(SWITCHED), { recursive: true, force: true })
  fs.cpSync(FROM, SWITCHED, { recursive: true })
  process.chdir(ROOT)
  for (const { app } of APPS) switchApp(SWITCHED, app)
  process.on('exit', () => fs.rmSync(path.dirname(SWITCHED), { recursive: true, force: true }))

  // Before: each device has the canvas page at /, and has tried the new one at /next/.
  const devices = []
  for (const { app, host } of APPS) {
    const p = await person(host, 'admin@example.com')
    await until(`${app}: the canvas page at /`, shows(p, 'canvas'), 6000)
    await until(`${app}: its worker`, async () => await scopes(p) === '/' && await releases(p) > 0, 6000)
    await p.goto(`${p.site}/next/index.html`)
    await until(`${app}: the new page at /next/`, async () => await shows(p, 'new')() && await version(p) === 'Current version', 6000)
    await until(`${app}: with its own worker`, async () => await scopes(p) === '/ /next/', 6000)
    await p.goto(`${p.site}/`)
    await until(`${app}: and the canvas page again`, shows(p, 'canvas'))
    devices.push({ app, p, kept: await stored(p) })
  }

  // Switched, coming back to the app: an open canvas page would find the new worker by itself and reload, racing the test's own visit.
  for (const { p } of devices) await p.goto('about:blank')
  await down()
  await up({ WEB_DIR: SWITCHED })
  for (const { app, p, kept } of devices) {
    await p.goto(`${p.site}/`)
    await until(`${app} switched: / is the new page, once its worker has taken over`, async () => at(p) === '/' && await which(p) === 'new' &&
      await p.evaluate(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js')) && await releases(p) === 0, 10_000)
    await shot(p, `switch-${app}-new`)
    const after = await stored(p)
    check(`${app}: what the canvas page kept in localStorage is still there`, kept.every(k => after.includes(k)), { kept, after })
    check(`${app}: no way to another version`, await version(p) === '')
    await p.evaluate(() => history.pushState(null, '', '/next/index.html?y=2'))
    check(`${app}: an address the island makes by the old name is /`, at(p) === '/?y=2', at(p))
    await p.evaluate(() => history.replaceState(null, '', '/'))

    // An old bookmark, on a device with the /next/ page's worker: its replacement sends the page to /, keeping the query. It stays
    // only to show notifications someone turned on there.
    await p.goto(`${p.site}/next/index.html?x=2`)
    await until(`${app}: /next/index.html?x=2 lands on /?x=2`, async () => at(p) === '/?x=2' && await which(p) === 'new', 10_000)
    await until(`${app}: and the /next/ worker keeps nothing, but shows notifications`, () => p.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration('/next/'), worker = r?.active && await (await fetch(r.active.scriptURL)).text()
      return new URL(r.scope).pathname === '/next/' && !worker.includes('caches') && worker.includes("addEventListener('push'")
    }), 6000)
    await p.goto(`${p.site}/next/?x=1`)
    await until(`${app}: /next/?x=1 lands on /?x=1`, async () => at(p) === '/?x=1' && await which(p) === 'new')

    // No signal.
    await down()
    await p.goto(`${p.site}/`)
    await until(`${app}: with no signal, / is still the new page`, shows(p, 'new'), 6000)
    await up()

    await p.goto(`${p.site}/old/`)
    await until(`${app}: /old/ is the canvas page`, shows(p, 'canvas'), 6000)
    await shot(p, `switch-${app}-old`)
    check(`${app}: offering no other version`, await version(p) === '')
  }
  const help = devices[0].p
  await help.goto(`${help.site}/`)
  await until('help: the worker at / is the one that shows its notifications', () => help.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration()
    return new URL(r.scope).pathname === '/' && (await (await fetch(r.active.scriptURL)).text()).includes("addEventListener('push'")
  }))
  // A device that never had either page lands there too, the server's way.
  const fresh = await person(APPS[1].host, '', '/next/?x=1')
  await until('a new device: /next/?x=1 lands on /?x=1', async () => at(fresh) === '/?x=1' && await which(fresh) === 'new')

  // Switched back: the canvas page takes over again at once, on the same devices, coming back to the app.
  for (const { p } of devices) await p.goto('about:blank')
  await down()
  await up({ WEB_DIR: FROM })
  for (const { app, p } of devices) {
    await p.goto(`${p.site}/`)
    await until(`${app} switched back: / is the canvas page again`, async () => await which(p) === 'canvas' && await releases(p) > 0, 10_000)
    await shot(p, `switch-${app}-back`)
    await down()
    await p.goto(`${p.site}/`)
    await until(`${app}: with no signal too`, shows(p, 'canvas'), 6000)
    await up()
    await p.goto(`${p.site}/next/index.html`)
    await until(`${app}: and the new page is at /next/ again`, async () => await shows(p, 'new')() && await version(p) === 'Current version', 6000)
  }
}, 150_000)
