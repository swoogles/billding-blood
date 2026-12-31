// Putting apps on a home screen: what each device is told, the one-tap way, and the offer on a phone.
const { run, check, until, shot, PORT } = require('./harness.cjs')
const LINES = `http://lines.localhost:${PORT}`
const DEVICES = {
  iphone: ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', 'Add to Home Screen'],
  'iphone-in-app': ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS]', 'Open this page in Safari'],
  'android-firefox': ['Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0', 'Add app to Home screen'],
  mac: ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', 'Add to Dock'],
}
// Lines is its new page (tools/switched.mjs), which has the same bar and the same ways to install.
const says = (p, words) => p.evaluate(w => document.body.innerText.includes(w), words)
const steps = p => p.evaluate(() => { const d = document.getElementById('install'); return d.open ? d.innerText : '' })

run(async person => {
  const p = await person('lines', 'admin@example.com'), b = p.context().browser()
  await p.goto(`http://localhost:${PORT}/`)
  await p.click('text=Put them on your phone')
  await shot(p, 'install-all')
  check('every app', await p.$$eval('main a.app', all => all.length) === 19, await p.$$eval('main a.app', all => all.length))
  await p.click('main a.app:has-text("Billding Software")')
  await until('the page of apps too', async () => p.url() === `http://localhost:${PORT}/` && (await steps(p)).includes('Install Billding'))
  await shot(p, 'install-home')
  const manifest = await (await p.context().request.get(`http://localhost:${PORT}/app.webmanifest`)).json()
  check('as an app of its own', manifest.name === 'Billding Software (Blood)' && manifest.start_url === '/' && manifest.display === 'standalone')
  for (const i of manifest.icons) check(i.src, (await p.context().request.get(`http://localhost:${PORT}${i.src}`)).ok())
  await p.goto(`http://auth.localhost:${PORT}/install`)
  await p.click('main a.app:has-text("Lists")')
  await until('opens it with how to', async () => p.url() === `http://list.family.localhost:${PORT}/` && (await steps(p)).includes('Install Lists'))

  for (const [name, [userAgent, says]] of Object.entries(DEVICES)) {
    const c = await b.newContext({ userAgent, viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 }), d = await c.newPage()
    await d.goto(`${LINES}/?play=hamlet&install=1`)
    await until(`${name} is told`, async () => (await steps(d)).includes(says))
    check('the rest of the address stays', d.url() === `${LINES}/?play=hamlet`, d.url())
    await shot(d, `install-${name}`)
    await c.close()
  }

  // A phone whose browser can ask by itself. The offer comes with the second visit.
  const c = await b.newContext({ hasTouch: true, isMobile: true, viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 })
  const visit = async () => { const d = await c.newPage(); await d.goto(`${LINES}/`); await until('open', async () => await says(d, 'Hamlet')); return d }
  const first = await visit()
  check('not at first', !await first.isVisible('#offer'))
  await first.close()
  const d = await visit()
  check('then offered', await d.isVisible('#offer'))
  await shot(d, 'install-offer')
  await d.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => { window.asked = true }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e) })
  await d.tap('#offer button')
  check('one tap', await d.evaluate(() => window.asked) && !await steps(d) && !await d.isVisible('#offer'))
  await d.close()
  const third = await visit()
  check('and not offered again', !await third.isVisible('#offer'))
  await third.tap('#apps button')
  await third.tap('#account >> text=Install this app')
  await until('but still in the menu', async () => (await steps(third)).includes('Install Learn your lines'))

  // Opened as an app, there's nothing to install.
  const i = await b.newContext(), app = await i.newPage()
  await app.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await app.goto(`${LINES}/?install=1`)
  await until('open as an app', async () => await says(app, 'Hamlet'))
  await app.click('#apps button')
  check('nothing offered', !await steps(app) && !await app.isVisible('#account >> text=Install this app'))
})
