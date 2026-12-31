// The blood-web Highlights pilot in a browser: the promises in behavior.cjs, then what only a page of real elements can be asked
// (its accessibility tree, the keyboard, copying code), what goes wrong with the data, every highlight on each kind of screen, and
// no signal. Build it first (node apps/highlights/build.mjs).
//   PLAYWRIGHT=out/browser-tests/node_modules/playwright node apps/highlights/tests/pilot.cjs
//   BROWSER=webkit runs it as Safari would, and SHOTS=<folder> keeps screenshots.
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs'), path = require('path')
const { serve } = require('../serve.cjs')
const { KEEP, behaves, swipe } = require('./behavior.cjs')

const SITE = path.join(__dirname, '../../../out/highlights-preview/site'), WAIT = 3000 * Number(process.env.SLOW ?? 1)
let bad = 0, past = 'nothing'
const nap = ms => new Promise(r => setTimeout(r, ms))
function check(what, ok, got) {
  if (ok) past = what; else bad++
  console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : JSON.stringify(got)?.slice(0, 400))
}
class Stopped extends Error {}
async function until(what, f, ms = WAIT) {
  const began = Date.now()
  let v
  while (Date.now() - began < ms) {
    try { v = await f(); if (v) { check(`${what} (${Date.now() - began}ms)`, true); return v } } catch (e) { v = String(e).slice(0, 200) }
    await nap(40)
  }
  check(what, false, v)
  throw new Stopped(`waited ${ms}ms`)
}

;(async () => {
  let site = await serve(SITE)
  const browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 })
  const p = await ctx.newPage(), log = [], asked = []
  p.on('console', m => m.type() === 'error' && log.push(m.text()))
  p.on('pageerror', e => log.push(`PAGEERROR ${e} after "${past}"`))
  p.on('requestfailed', r => process.env.FAILED && log.push(`FAILED ${r.url()} ${r.failure()?.errorText} after "${past}"`))
  p.on('request', r => asked.push(r.url()))
  await p.addInitScript(KEEP)
  // What a screen reader is told, as Playwright writes it, without the escapes its YAML adds to quotes.
  const tree = async () => (await p.locator('body').ariaSnapshot()).replace(/\\"/g, '"')
  const d = {
    page: p,
    surface: 'main',
    open: query => p.goto(`${site.url}/${query}`),
    says: async (...words) => { const t = await tree(); return words.every(w => t.includes(w)) },
    choose: async name => {
      for (const exact of [true, false]) {
        const it = p.getByRole('button', { name, exact }).or(p.getByRole('link', { name, exact }))
        if (await it.count()) return it.first().click()
      }
      throw Error(`nothing called ${name}`)
    },
    press: key => p.keyboard.press(key),
  }
  try {
    const all = JSON.parse(fs.readFileSync(`${SITE}/highlights.json`, 'utf8')), n = all.length
    await behaves(d, all, { check, until })

    // The screen as a screen reader has it: one heading, the words, the code, and where to go.
    await d.open(`?show=${all[0].id}`)
    await until('the newest is drawn', () => d.says(all[0].title))
    const one = await tree()
    check('its title is the one heading', (one.match(/- heading /g) ?? []).length === 1 && one.includes(`heading "${all[0].title}" [level=1]`), one)
    check('its code is a figure named by its file', one.includes(`figure "${all[0].file}"`), one)
    check('the steps and the actions are navigation', one.includes('navigation "Highlights"') && one.includes('navigation "Page actions"') && one.includes('navigation "Account"'), one)
    // The keyboard goes through what can be pressed in the order it's seen. A highlight longer than the screen can be scrolled
    // from the keyboard too: the browser makes a scrolling <main> a stop of its own.
    await p.locator('body').focus()
    const order = []
    // Safari goes to every button and link on Option-Tab; Tab alone is only for fields unless the Mac is set otherwise.
    const tab = process.env.BROWSER === 'webkit' ? 'Alt+Tab' : 'Tab'
    for (let i = 0; i < 8; i++) { await p.keyboard.press(tab); order.push(await p.evaluate(() => document.activeElement?.tagName === 'MAIN' ? 'its words' : document.activeElement?.textContent.trim())) }
    const scrolls = await p.evaluate(() => document.querySelector('main').scrollHeight > document.querySelector('main').clientHeight)
    const expected = [...(scrolls && !process.env.BROWSER ? ['its words'] : []), 'Back', 'Next', 'See the source', 'Share', 'All of them', 'Account']
    check('Tab goes through its words, Back, Next, See the source, Share, All of them, Account', JSON.stringify(order.slice(0, expected.length)) === JSON.stringify(expected), order)
    // The menu every app shares: Account opens it, with signing in and the way to the other apps.
    await p.getByRole('button', { name: 'Account' }).click()
    await until('Account opens the shared menu', async () => await p.locator('#account').evaluate(e => e.matches(':popover-open')) && await d.says('Sign in', 'All apps'))
    check('its All apps goes to the page of apps', await p.locator('#account a', { hasText: 'All apps' }).getAttribute('href') === 'https://billdingsoftware.com/')
    await p.keyboard.press('Escape')
    await until('and Escape closes it, staying on this one', async () => !(await p.locator('#account').evaluate(e => e.matches(':popover-open'))) && await d.says(all[0].title))
    await p.getByRole('button', { name: 'Next' }).focus()
    await p.keyboard.press('Enter')
    await until('Enter on Next is the next', () => d.says(all[1].title))
    check('and Next keeps the focus', await p.evaluate(() => document.activeElement?.textContent.trim()) === 'Next')
    // Code can be chosen, and copies as it's written.
    const code = await p.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('pre')); getSelection().removeAllRanges(); getSelection().addRange(r); return getSelection().toString() })
    check('code copies as it was written', code.replace(/\n$/, '') === all[1].code, [code, all[1].code])
    await p.evaluate(() => getSelection().removeAllRanges())
    await p.locator('pre .line').first().scrollIntoViewIfNeeded()
    const line = await p.locator('pre .line').first().boundingBox()
    // Along its first row: a long line wraps, and between rows is neither.
    const row = line.y + 8
    await p.mouse.move(line.x + 2, row); await p.mouse.down(); await p.mouse.move(line.x + line.width - 2, row, { steps: 8 }); await p.mouse.up()
    await nap(200)
    const chosen = await p.evaluate(() => getSelection().toString())
    check('dragging a mouse across it chooses words', chosen.length > 10, chosen)
    check('and stays on this one', await d.says(all[1].title), p.url())
    await swipe(p, 'main', -20)
    check('a short swipe does nothing', await d.says(all[1].title))
    // Swiping in the list does nothing either.
    await d.open(`?show=${all[1].id}&screen=all`)
    await until('the list', () => d.says(all[n - 1].title))
    await swipe(p, 'main', -160)
    await nap(150)
    check('a swipe on the list stays on the list', new URL(p.url()).searchParams.get('screen') === 'all', p.url())
    check('the one it was on is marked in the list', (await p.locator('[aria-current]').textContent()).includes(all[1].title))

    // Share with no share sheet copies the link.
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.url }).catch(() => {})
    await d.open(`?show=${all[4].id}`)
    await until('another', () => d.says(all[4].title))
    await p.evaluate(() => { delete Navigator.prototype.share; navigator.share = undefined })
    await d.choose('Share')
    await until('with no share sheet, Share copies the link and says so', async () => await p.locator('#said').textContent() === 'Link copied')
    if (!process.env.BROWSER) check('the link copied', new URL(await p.evaluate(() => navigator.clipboard.readText())).search === `?show=${all[4].id}`)

    // What goes wrong with the data, on a page of its own with no worker keeping the real highlights.
    {
      const fresh = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 760 } })
      const q = await fresh.newPage(), says = async (...words) => { const t = (await q.locator('body').ariaSnapshot()).replace(/\\"/g, '"'); return words.every(w => t.includes(w)) }
      q.on('request', r => asked.push(r.url()))
      const answer = async (what, body, status = 200) => {
        await q.route('**/highlights.json', r => body === null ? r.abort() : r.fulfill({ status, contentType: 'application/json', body }))
        await q.goto(`${site.url}/`)
        await until(what.shift(), () => says(...what))
        await q.unroute('**/highlights.json')
      }
      await answer(['none written yet says so', 'Nothing written up yet.'], '[]')
      await answer(['nonsense says so', "These highlights couldn't be read.", 'Try again'], '{"not": "a list"')
      await answer(['a server that fails says so', 'the server said 500', 'Try again'], 'no', 500)
      await answer(['no connection says so', 'Check the connection', 'Try again'], null)
      await q.getByRole('button', { name: 'Try again' }).click()
      await until('and Try again loads them', () => says(all[0].title))
      await fresh.close()
    }
    check('nothing else is loaded: no client.wasm, nothing from another site', asked.every(u => u.startsWith(site.url) || u.startsWith('https://github.com/')) && !asked.some(u => u.includes('client.wasm') || u.includes('surface.wasm')), asked.filter(u => !u.startsWith(site.url)))

    // Long code, and the page zoomed: nothing runs off the side.
    for (const [width, what] of [[390, 'a phone'], [195, 'a phone zoomed to 200%']]) {
      await p.setViewportSize({ width, height: 760 })
      let wide = [], cut = []
      for (const h of all) {
        await d.open(`?show=${h.id}`)
        await until(`${h.id} on ${what}`, () => d.says(h.title), WAIT)
        if (await p.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1 })) wide.push(h.id)
        if (await p.evaluate(() => document.querySelector('main header').getBoundingClientRect().top < document.querySelector('main').getBoundingClientRect().top)) cut.push(h.id)
      }
      check(`on ${what} no highlight is wider than the screen`, wide.length === 0, wide)
      check(`on ${what} every highlight opens at its top`, cut.length === 0, cut)
    }
    check('nothing moves for someone who asks for less motion', await p.evaluate(() => document.getAnimations().length === 0))

    // Every one, on each kind of screen, to look at.
    if (process.env.SHOTS) {
      fs.mkdirSync(process.env.SHOTS, { recursive: true })
      await d.open(`?show=${all[0].id}&screen=all`)
      await until('the list to look at', () => d.says(all[n - 1].title))
      await p.setViewportSize({ width: 400, height: 860 })
      // Both browsers run at once into one folder, so WebKit's are named apart (e2e/harness.cjs).
      const webkit = process.env.BROWSER === 'webkit' ? '@webkit' : ''
      await p.screenshot({ path: `${process.env.SHOTS}/highlights-all${webkit}.png` })
      for (const [name, width, height] of [['phone', 390, 760], ['tablet', 1180, 760], ['laptop', 1728, 960]]) {
        await p.setViewportSize({ width, height })
        for (const h of all) {
          await d.open(`?show=${h.id}`)
          await until(`${h.id} on a ${name}`, () => d.says(h.title, h.file))
          await p.screenshot({ path: `${process.env.SHOTS}/highlights-${name}-${h.id}${webkit}.png` })
        }
      }
    }

    // No signal: with the server gone, a link to one opens, and every one can be gone through.
    await p.setViewportSize({ width: 390, height: 760 })
    await until('kept on the device', () => p.evaluate(async () => !!navigator.serviceWorker.controller || !!(await navigator.serviceWorker.getRegistration())?.active))
    await d.open('')
    await until('the worker is in charge', () => p.evaluate(() => !!navigator.serviceWorker.controller))
    // Done loading before the server goes, so nothing is cut off halfway.
    await until('and the page has all it asked for', () => d.says(all[0].title, all[0].file))
    await site.close()
    await d.open(`?show=${all[5].id}`)
    await until('with no server, a link to one opens', () => d.says(all[5].title, all[5].file))
    for (let i = 1; i <= n; i++) await d.choose('Next')
    await until('and Next goes through every one and round', () => d.says(all[5].title))
    await d.open(`?show=${all[2].id}&screen=all`)
    await until('and the list opens', () => d.says(all[n - 1].title))
    // With the server gone, the shared menu says it couldn't ask what to show, as every canvas page does.
    const said = log.filter(l => !l.includes('"stage":"bar-apps"') && !l.includes('Failed to load resource'))
    check('nothing else on the console', said.length === 0, said)
  } catch (e) {
    bad++
    console.log(`stopped after "${past}":`, e instanceof Stopped ? e.message : e)
    console.log('  it says:', (await tree().catch(() => '')).slice(0, 600))
    console.log('  its console:', log.slice(-4).join(' | '))
  }
  await browser.close()
  await site.close()
  console.log(bad ? `${bad} FAILED` : 'all good')
  process.exit(bad ? 1 : 0)
})()
