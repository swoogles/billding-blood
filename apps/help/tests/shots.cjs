// Both Helps side by side, for looking at: each screen at 390×760 and 1180×760, signed in, on the same record (made and sealed here),
// and the preview's card form. Writes <dir>/{current,preview}-<width>-<screen>.png and <dir>/index.html pairing them.
//   node apps/help/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/help/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/help-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs'), crypto = require('crypto')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]], ME = 'ana@example.com'
const seal = (label, text) => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', Buffer.from(h.HELP_DATA_KEY, 'base64'), iv)
  c.setAAD(Buffer.from(label))
  return Buffer.concat([iv, c.update(text), c.final(), c.getAuthTag()]).toString('hex')
}
const branches = [['Good', 'Calm', 'Hopeful', 'Grateful', 'Excited'], ['Uneasy', 'Worried', 'Unsure', 'Overwhelmed', 'Restless'], ['Down', 'Sad', 'Lonely', 'Hurt', 'Drained'], ['Angry', 'Frustrated', 'Irritated', 'Resentful', 'Furious']]
const state = {
  revision: crypto.randomUUID(),
  library: { branches: branches.map(([label, ...words]) => ({ label, words })), friends: [{ name: 'Ben', phone: '5550100199' }], cards: [{ text: 'Drink a glass of water', group: 1 }, { text: 'Step outside for five minutes' }] },
  documents: [],
  moments: [{ word: 'Wobblish', group: 'Uneasy', at: Date.parse('2026-12-28T16:30:00Z'), prompt: 'What would make the next hour 10% easier?', note: 'Too much coffee' }, { word: 'Calm', group: 'Good', at: Date.parse('2026-12-27T02:10:00Z') }],
}

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  h.sql(`DELETE FROM help.people WHERE owner = '${ME}'; INSERT INTO help.people (owner, revision, content) VALUES ('${ME}', '${state.revision}', '\\x${seal(`profile:${ME}`, JSON.stringify(state))}')`)
  await h.up()
  const site = `http://help.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = []
  try {
    for (const [width, height] of SIZES) {
      for (const [which, path] of [['current', '/'], ['preview', '/next/index.html']]) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, timezoneId: 'America/Denver' })
        const p = await ctx.newPage()
        await p.goto(`${site}/auth/signin?return=${encodeURIComponent(path)}`)
        await p.fill('form[action^="/dev-login"] input', ME)
        await p.click('form[action^="/dev-login"] button')
        const says = text => p.waitForFunction(([t, canvas]) => (canvas ? [...document.querySelectorAll('#access, #access *, #words *')].map(e => e.getAttribute('aria-label') ?? e.textContent).join(' ') : document.body.innerText).includes(t), [text, which === 'current'], { timeout: 10_000 })
        const go = label => which === 'current' ? p.locator('#actions button', { hasText: label }).click() : p.locator('nav.actions button', { hasText: label }).click()
        const shot = async what => { await p.waitForTimeout(900); const f = `${which}-${width}-${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); return f }
        const files = []
        await says('Call a friend')
        files.push(await shot('check-in'))
        if (which === 'current') await p.evaluate(() => document.querySelectorAll('#access button, #access [role=button]')[1].click())
        else await p.locator('.tiles button').nth(1).click()
        await says('Tap a word')
        files.push(await shot('words'))
        await go('History'); await says('Too much coffee'); files.push(await shot('history'))
        await go('Cards'); await says('Step outside'); files.push(await shot('cards'))
        await go('Settings'); await says('Friends to call'); files.push(await shot('settings'))
        if (which === 'preview') {
          await go('Cards'); await p.getByRole('button', { name: 'Write a card' }).click()
          files.push(await shot('new-card'))
        }
        pairs.push({ width, which, files })
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    await h.down()
  }
  const row = w => pairs.filter(p => p.width === w).map(p => p.files.map(f => `<figure><img src="${f}" width="${Math.min(w, 600)}"><figcaption>${f}</figcaption></figure>`).join('')).join('')
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>Help, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
