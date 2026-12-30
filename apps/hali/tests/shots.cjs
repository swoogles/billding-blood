// Both Halis side by side, for looking at: what's coming up at 390×760 and 1180×760, signed in as an admin, on the same calendars
// and cards, from stand-ins for the calendars and Claude. Then the preview's scroll through and calendars, and what each page says
// with the server gone. Writes <dir>/{current,preview}-<width>[-what].png and <dir>/index.html pairing them.
//   node apps/hali/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/hali/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/hali-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs'), http = require('http')
const films = require('../../../e2e/hali-films.cjs')
const SIZES = [[390, 760], [1180, 760]]

const day = n => { const d = new Date(Date.now() + n * 86_400_000); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` }
const event = (uid, n, title, about) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:${day(n)}\r\nDTEND;VALUE=DATE:${day(n + 1)}\r\nSUMMARY:${title}\r\nDESCRIPTION:${about}\r\nEND:VEVENT\r\n`

/** Stand-ins for a calendar (at /mine.ics) and for Claude, so nothing here asks the real ones: three plans, each with its card. */
function standIns() {
  const server = http.createServer((q, r) => {
    if (q.url === '/mine.ics') return r.writeHead(200, { 'content-type': 'text/calendar' }).end(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Mine\r\n${event('a', 3, 'Skating', 'Bring cocoa #hali')}${event('c', 9, 'Concert', '#hali front row')}${event('m', 16, 'Dinner out', '#hali')}END:VCALENDAR\r\n`)
    let body = ''
    q.on('data', d => { body += d }).on('end', () => {
      const sent = JSON.parse(body), c = sent.messages[0].content, words = typeof c === 'string' ? c : c.find(x => x.type === 'text').text
      if (sent.system.includes('notice the fun plans')) return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text: '{"picks":[]}' }], stop_reason: 'end_turn', usage: {} }))
      const title = /Plan: (.*)/.exec(words)?.[1] ?? ''
      const card = title === 'Skating' ? { emoji: '⛸️', headline: 'Ice, cocoa and you', line: 'Mittens on: the pond is waiting.', colors: ['#1b2a4a', '#9fd3ff', '#f4fbff'], stage: films.coast }
        : title === 'Concert' ? { emoji: '🎸', headline: 'Front row, loud', line: 'Earplugs optional, singing along required.', colors: ['#0b0820', '#ff4fa3', '#f4f0ff'], stage: films.concert }
        : { emoji: '🕯️', headline: 'A table for two', line: 'Candles, pasta and a clink of glasses.', colors: ['#1a0f1f', '#ffb35c', '#fff1dc'], stage: films.dinner }
      r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(card) }], stop_reason: 'end_turn', usage: {} }))
    })
  })
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)))
}

/** A new context signed in as an admin who has seen the opening film, so each page opens on its list. */
async function signedIn(browser, site, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => localStorage.setItem('hali.kept.future-fun', 'seen'))
  const p = await ctx.newPage()
  await p.goto(`${site}/auth/signin?return=${encodeURIComponent('/api/me')}`)
  await p.fill('form[action^="/dev-login"] input', 'admin@example.com')
  await p.click('form[action^="/dev-login"] button')
  await p.waitForURL(u => u.pathname === '/api/me')
  return { ctx, p }
}

/** What a page says: the canvas page tells #access what it drew; the preview's is the page itself. */
const said = p => p.evaluate(() => document.getElementById('access') ? [...document.querySelectorAll('#words *, #trouble, #access, #access [aria-label]')].map(e => e.getAttribute('aria-label') ?? e.textContent).join('\n') : document.body.innerText)

module.exports = { standIns, signedIn, said }

if (require.main === module) (async () => {
  const dir = process.argv[2]
  if (!dir) { console.error('where: a folder'); process.exit(2) }
  fs.mkdirSync(dir, { recursive: true })
  const h = require('../../../e2e/harness.cjs')
  const fake = await standIns(), at = `http://127.0.0.1:${fake.address().port}`
  await h.up({ HALI_CALENDARS: `${at}/mine.ics`, ANTHROPIC_API_KEY: 'stub-key', ANTHROPIC_URL: `${at}/v1/messages` })
  const site = `http://hali.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = [], offline = {}
  try {
    // Every card made first, so both pages show the same.
    const first = await signedIn(browser, site, { width: 390, height: 760 })
    await first.p.goto(`${site}/next/index.html`)
    for (let i = 0; i < 100 && !(await (await first.ctx.request.get(`${site}/api/hali/plans`)).json()).plans.every(x => x.card); i++) await first.p.waitForTimeout(200)
    await first.ctx.close()
    for (const [width, height] of SIZES) {
      for (const [which, path] of [['current', '/'], ['preview', '/next/index.html']]) {
        const { ctx, p } = await signedIn(browser, site, { width, height })
        await p.goto(site + path)
        for (let i = 0; i < 75 && !(await said(p)).includes('Ice, cocoa and you'); i++) await p.waitForTimeout(200)
        await p.waitForTimeout(800)
        const shot = async what => { const f = `${which}-${width}${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); return f }
        const files = [await shot('')]
        if (which === 'preview' && width === 390) {
          await p.getByRole('button', { name: 'Calendars', exact: true }).click()
          await p.waitForFunction(() => document.body.innerText.includes('in the server\'s settings'))
          files.push(await shot('-calendars'))
          await p.getByRole('button', { name: 'Coming up', exact: true }).click()
          await p.getByRole('button', { name: 'Change', exact: true }).first().click()
          files.push(await shot('-change'))
          await p.getByRole('button', { name: 'Cancel', exact: true }).click()
          await p.getByRole('button', { name: 'Scroll through', exact: true }).click()
          await p.evaluate(() => { document.querySelector('.hali-reel .scroller').scrollTop = 0.5 * 2.2 * innerHeight })
          await p.waitForTimeout(600)
          files.push(await shot('-reel'))
        }
        pairs.push({ width, which, files })
        if (width === 390) {
          // With the server gone: what each page has to show.
          await p.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 15_000 })
          await p.goto(site + path)
          await p.waitForTimeout(1500)
          await h.down()
          await p.reload()
          await p.waitForTimeout(3000)
          offline[which] = (await said(p)).replace(/\s*\n\s*/g, ' | ').slice(0, 300)
          pairs.push({ width, which, files: [await shot('-offline')] })
          await h.up()
        }
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    await h.down()
    fake.close()
  }
  console.log(JSON.stringify({ offline }, null, 1))
  const row = w => pairs.filter(p => p.width === w).map(p => p.files.map(f => `<figure><img src="${f}" width="${Math.min(w, 600)}"><figcaption>${f}</figcaption></figure>`).join('')).join('')
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>Hali, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
