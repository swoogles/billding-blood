// Sayings, for looking at: home, every saying and settings, at 390×760 and 1180×760, signed in, on a made-up family, plus the
// form. Writes <dir>/<width>-<what>.png and <dir>/index.html laying them out by width.
//   node apps/sayings/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/sayings/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/sayings-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]], ANA = 'ana@shots.example.com', BASE = '/next/index.html'

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  h.sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'group:family', 'test') ON CONFLICT DO NOTHING`)
  await h.up()
  const site = `http://sayings.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const signIn = async (p, back) => {
    await p.goto(`${site}/auth/signin?return=${encodeURIComponent(back)}`)
    await p.fill('form[action^="/dev-login"] input', ANA)
    await p.click('form[action^="/dev-login"] button')
    await p.waitForURL(u => u.pathname === back)
  }
  const shots = []
  try {
    {
      const ctx = await browser.newContext(), p = await ctx.newPage()
      await signIn(p, BASE)
      const view = await (await ctx.request.post(`${site}/api/families`, { data: { name: 'Lunas', kids: [{ name: 'Sol', birthDate: '2024-01-05' }, { name: 'Pia', birthDate: '2025-06-24' }] } })).json()
      const add = (id, text, kidId) => ctx.request.post(`${site}/api/families/${view.family}/entries`, { data: { id, text, authorName: 'Mama', kidId } })
      await add('00000000-0000-4000-8000-00000000aa01', 'The moon is following us.\nStill.', view.kids[0].id)
      await add('00000000-0000-4000-8000-00000000aa02', 'Clouds are sky pillows.', view.kids[1].id)
      await ctx.close()
    }
    for (const [width, height] of SIZES) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
      const p = await ctx.newPage()
      const files = []
      const shot = async what => { const f = `${width}-${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); files.push(f) }
      const open = async (path, words) => {
        await p.goto(`${site}${path}`)
        await p.waitForFunction(words => (document.querySelector('main')?.textContent ?? '').includes(words), words, { timeout: 10_000 })
        await p.waitForTimeout(600)
      }
      await signIn(p, BASE)
      await open(BASE, 'From the archive')
      await shot('home')
      await open(`${BASE}?show=all`, 'Clouds')
      await shot('all')
      await open(`${BASE}?show=settings`, 'People')
      await shot('settings')
      await open(BASE, 'From the archive')
      await p.getByRole('button', { name: 'Write one down' }).click()
      await p.waitForTimeout(300)
      await shot('write')
      shots.push({ width, files })
      await ctx.close()
    }
  } finally {
    await browser.close()
    await h.down()
    h.sql(`DELETE FROM sayings.families WHERE name = 'Lunas'; DELETE FROM auth.grants WHERE email = '${ANA}'`)
  }
  const row = w => shots.filter(s => s.width === w).map(s => s.files.map(f => `<figure><img src="${f}" width="${Math.min(w, 600)}"><figcaption>${f}</figcaption></figure>`).join('')).join('')
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>Sayings</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
