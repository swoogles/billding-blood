// New releases reaching pages that are open, and the page of apps with no signal: the canvas pages' worker (web/sw.js), in Lists, one
// not yet switched to its new page (tools/switched.mjs).
const { run, up, down, check, until, tree, tap, signOut, shot, ready, PORT } = require('./harness.cjs')
const fs = require('fs'), os = require('os'), path = require('path')
const HOME = `http://localhost:${PORT}/`, LISTS = `http://list.family.localhost:${PORT}/`

const web = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'))
process.on('exit', () => fs.rmSync(web, { recursive: true, force: true }))
fs.cpSync(path.join(__dirname, '../web/dist'), web, { recursive: true })
let n = 0
// Puts out a release whose every app says which it is.
async function release() {
  n++
  for (const app of ['home', 'list']) {
    const edit = (file, from, to) => {
      const at = path.join(web, app, file), was = fs.readFileSync(at, 'utf8')
      if (!from.test(was)) throw Error(`no ${from} in ${at}`)
      fs.writeFileSync(at, was.replace(from, to))
      fs.rmSync(`${at}.gz`, { force: true })
    }
    edit('index.html', /<html lang="en"( data-release="\d+")?/, `<html lang="en" data-release="${n}"`)
    edit('sw.js', /const VERSION = '[^']*'/, `const VERSION = 'test-${n}'`)
  }
  await down()
  await up({ WEB_DIR: web })
}
const now = p => p.evaluate(() => document.documentElement.dataset.release)
const is = (p, want) => async () => await now(p) === String(want)
const waiting = p => p.evaluate(() => document.getElementById('update').classList.contains('ready'))
// Out of sight for a minute, by the page's clock, and back.
const away = (p, ms = 60_000) => p.evaluate(ms => {
  const see = state => { Object.defineProperty(document, 'visibilityState', { value: state, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }
  const real = Date.now
  see('hidden')
  const skipped = (window.skipped ?? 0) + ms
  window.skipped = skipped
  Date.now = () => (window.realNow ??= real).call(Date) + skipped
  see('visible')
  delete document.visibilityState // or it would still say so while the page is closing
}, ms)
const has = (p, text) => async () => (await p.evaluate(() => document.body.innerText)).includes(text)

run(async person => {
  await release()
  const p = await person('list.family', 'admin@example.com')
  // A page opened as the offline copy takes over can miss it, until it's next opened.
  await ready(p)
  for (const [name, at, loaded] of [
    ['an app', LISTS, async () => (await tree(p)).includes('New list')],
    ['the page of apps', HOME, has(p, 'Who can use what')],
  ]) {
    await p.goto(at)
    await until(`${name} opens`, loaded)
    await ready(p)
    await until('and will work with no signal', () => p.evaluate(() => !!navigator.serviceWorker.controller))
    check('with nothing to update', !await waiting(p) && await is(p, n)())
    // The bar's Update is always there, and says so when there's nothing newer.
    await p.click('#update')
    await until('up to date', async () => (await p.innerText('#update')).includes('Up to date'))

    await release()
    await p.reload()
    await until(`${name}, opened after a release, moves to it by itself`, is(p, n))
    await until('still working', loaded)
    check('and stays there', !await waiting(p))

    // Someone using it isn't interrupted.
    await release()
    await p.keyboard.press('Shift')
    await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()))
    await until(`${name}, in use, offers it`, () => waiting(p))
    await shot(p, `update-${at === HOME ? 'home' : 'lists'}`)
    await new Promise(r => setTimeout(r, 1000))
    check('without a reload', await is(p, n - 1)())
    await away(p, 5_000)
    check('nor on a glance away', await is(p, n - 1)())
    await p.click('#update')
    await until('until they say so', is(p, n))

    // A tap on Update finds a release nobody has looked for yet, and takes it.
    await until('loaded', loaded)
    await p.keyboard.press('Shift')
    await release()
    check('not known yet', !await waiting(p))
    await p.click('#update')
    await until('Update looks, and moves to it', is(p, n))

    // Left open, and come back to.
    await until('loaded', loaded)
    await p.keyboard.press('Shift')
    await release()
    await away(p)
    await until(`${name}, come back to, moves to it by itself`, is(p, n))
    await until('working', loaded)

    // Something fails because the page is old.
    await p.keyboard.press('Shift')
    await release()
    await p.evaluate(() => { sessionStorage.removeItem('caught up at'); return fetch('/api/no-such-thing') })
    await until(`${name}, after a request fails, moves to it`, is(p, n))
    await until('works again', loaded)
  }

  // Two tabs: the one that wasn't told catches up when it's come back to.
  const q = await p.context().newPage()
  await q.goto(HOME)
  await until('a second tab', has(q, 'Who can use what'))
  await q.keyboard.press('Shift')
  await p.keyboard.press('Shift')
  await release()
  await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()))
  await until('one offers it', () => waiting(p))
  await p.click('#update')
  await until('and takes it', is(p, n))
  await until('the other offers it too', () => waiting(q))
  check('and is left alone', await is(q, n - 1)())
  await away(q)
  await until('until come back to', is(q, n))
  await q.close()

  // Someone in the middle of something keeps it: here, a form open.
  await p.goto(LISTS)
  await until('the lists', async () => (await tree(p)).includes('New list'))
  await tap(p, 'New list')
  await until('and a form open', () => p.isVisible('dialog[open]'))
  const mine = await now(p)
  await release()
  await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()))
  await until('it waits for them', () => waiting(p))
  await away(p)
  await new Promise(r => setTimeout(r, 1500))
  check('even on coming back', await is(p, mine)())
  p.once('dialog', d => d.accept())
  // The form lies over the bar.
  await p.evaluate(() => document.getElementById('update').click())
  await until('until they agree', is(p, n))

  // An app kept from before pages could take a release moves on too.
  await p.goto(HOME)
  await until('home', has(p, 'Who can use what'))
  await p.evaluate(() => caches.open('billding-old'))
  await release()
  await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()))
  await until('the old copy goes', async () => (await p.evaluate(() => caches.keys())).join() === `release-test-${n}`)

  // With no signal, and signing out.
  await p.reload()
  await until('home again', has(p, 'Who can use what'))
  await p.keyboard.press('Shift')
  await down()
  await p.reload()
  await until('the page of apps with the server gone', has(p, 'Family Feasts'))
  await up()
  await p.reload()
  await until('and back', has(p, 'Who can use what'))
  await Promise.all([p.waitForNavigation(), signOut(p)])
  await until('signed out', async () => p.url() === HOME && await has(p, 'Sign in for the rest')() && !await has(p, 'Family Feasts')())
  await shot(p, 'home-signed-out')

  // Somebody new is asked to sign in, once; going back shows what's open to anyone.
  const s = await (await p.context().browser().newContext()).newPage()
  await s.goto(HOME)
  await until('asked to sign in', async () => s.url().startsWith(`http://auth.localhost:${PORT}/login`))
  await s.click('text=Go back')
  await until('or not', async () => s.url() === HOME && await has(s, 'Sayings')())

  const f = await (await p.context().browser().newContext()).newPage()
  await f.route('**/api/apps', r => r.fulfill({ status: 503, body: '' }))
  await f.goto(HOME)
  await until('says when it has nothing to show', has(f, "Your apps didn't load."))
  await f.unroute('**/api/apps')
  await f.click('text=Try again')
  await until('and tries again', async () => f.url().startsWith(`http://auth.localhost:${PORT}/login`))
})
