// A blood-web page that can't draw (web/trouble.js), with School's as the example: it opens itself again once, then says so with a
// Reload button, and never goes round and round; offline, it says that; and the server hears of it. Its WASM is refused or held up
// here, with no worker to give it from what it keeps.
const { run, check, until, sql, nap, serverLog, LONG } = require('./harness.cjs')

// Without a worker: it would have the WASM kept from the visit before.
const workerless = () => Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => undefined })
const said = p => p.evaluate(() => document.getElementById('page-trouble')?.innerText ?? '')
const drawn = p => p.evaluate(() => !!document.querySelector('[data-bw-island][data-bw-hydrated="1"]'))
const kept = stage => sql(`SELECT count(*) FROM auth.breakages WHERE app = 'school' AND stage = '${stage}'`)

run(async person => {
  sql('DELETE FROM auth.breakages')
  // Signed in where there's no page, so no worker is ever there.
  const p = await person('school.family', 'admin@example.com', '/api/me')
  await p.addInitScript(workerless)
  await p.goto(`${p.site}/`)
  await until('the page draws', () => drawn(p))
  check('with nothing to say', await said(p) === '')

  // Its WASM refused: opened again once, then the words and a Reload button, and that's all.
  await p.context().route('**/*.wasm', r => r.abort())
  let opened = 0
  p.on('request', r => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) opened++ })
  await p.goto(`${p.site}/?from=a-link`)
  await until('it says it couldn\'t open', async () => (await said(p)).includes("This page couldn't open."), LONG)
  check('after opening itself again once', opened === 2, opened)
  await nap(3000)
  check('and no more', opened === 2 && (await said(p)).includes("couldn't open"), opened)
  check('with a Reload button', await p.getByRole('button', { name: 'Reload', exact: true }).isVisible())
  await p.getByRole('button', { name: 'Reload', exact: true }).click()
  await until('which tries once more, and says so again', async () => opened === 3 && (await said(p)).includes("couldn't open"), LONG)
  await nap(2000)
  check('without going round', opened === 3, opened)

  // The server heard, kept it for an admin, and wasn't told the page's address.
  await until('the server heard', () => kept('page-unopened') === '1')
  const detail = sql("SELECT detail FROM auth.breakages WHERE app = 'school' AND stage = 'page-unopened'")
  check('what went wrong, without the address', detail.length > 0 && !detail.includes('from=a-link'), detail)
  check('in its log too', serverLog().includes('browser:page-unopened'))

  // An error the page doesn't catch is reported, and a page that throws on and on says so a few times, not for ever.
  p.removeAllListeners('pageerror')
  await p.evaluate(() => { for (let i = 0; i < 20; i++) setTimeout(() => { throw Error(`trouble ${i}`) }) }).catch(() => {})
  await until('an uncaught error is reported', () => serverLog().includes('trouble 0'))
  await nap(1000)
  check('a few times at most', (serverLog().match(/browser:page-error/g) ?? []).length <= 5, (serverLog().match(/browser:page-error/g) ?? []).length)

  // Offline, with nothing kept: it says so, and doesn't open again.
  const off = await person('school.family', 'admin@example.com', '/api/me')
  await off.addInitScript(workerless)
  await off.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }))
  await off.context().route('**/*.wasm', r => r.abort())
  let offOpened = 0
  off.on('request', r => { if (r.isNavigationRequest() && r.frame() === off.mainFrame()) offOpened++ })
  await off.goto(`${off.site}/`)
  await until('offline, it says so', async () => (await said(off)).includes("You're offline"), LONG)
  await nap(2000)
  check('without opening again', offOpened === 1, offOpened)

  // Its WASM never coming: once loaded, the page waits, opens again, and then says so.
  const slow = await person('school.family', 'admin@example.com', '/api/me')
  await slow.addInitScript(workerless)
  await slow.context().route('**/*.wasm', () => {})
  await slow.clock.install()
  let slowOpened = 0
  slow.on('request', r => { if (r.isNavigationRequest() && r.frame() === slow.mainFrame()) slowOpened++ })
  await slow.goto(`${slow.site}/`, { waitUntil: 'load' })
  await nap(500)
  check('nothing yet', await said(slow) === '' && slowOpened === 1, slowOpened)
  await slow.clock.runFor(21_000)
  await until('then it opens again', () => slowOpened === 2, LONG)
  await slow.waitForLoadState('load')
  await nap(500)
  await slow.clock.runFor(21_000)
  await until('and then says it couldn\'t open', async () => (await said(slow)).includes("This page couldn't open."), LONG)
  check('once', slowOpened === 2, slowOpened)
  await until('the server heard it was blank', () => kept('page-blank') === '1')
})
