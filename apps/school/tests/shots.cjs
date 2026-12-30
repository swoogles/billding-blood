// Both Schools side by side, for looking at: the lunches at 390×760, 1180×760 and 1728×960, signed in, on the same data,
// with today's allergens open and the form for a menu. Writes <dir>/{current,preview}-<width>[-what].png and <dir>/index.html pairing them.
//   node apps/school/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/school/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/school-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760], [1728, 960]]

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  const today = "(now() AT TIME ZONE 'America/Denver')::date"
  h.sql(`DELETE FROM school.menus; INSERT INTO school.menus (month, source_url, pdf, daily_note, read_by) SELECT m, 'https://example.com/menu.pdf', '%PDF-1.4 test', 'Fruit, white milk and chocolate skim milk offered daily.', 'ana@example.com' FROM generate_series(date_trunc('month', ${today}), date_trunc('month', ${today} + 9), '1 month') m;
    INSERT INTO school.lunch_days (day, month, no_school, items, vegetarian, allergens, note) SELECT d, date_trunc('month', d), d = ${today} + 2, CASE WHEN d = ${today} + 2 THEN '{}'::text[] WHEN d = ${today} THEN '{Bean chili,Cornbread,Salad}'::text[] ELSE '{Chicken Enchilada Casserole,Salad}'::text[] END,
      d = ${today}, CASE WHEN d = ${today} + 2 THEN '{}'::text[] ELSE '{dairy,wheat}'::text[] END, CASE WHEN d = ${today} + 2 THEN 'Teacher work day' END
    FROM generate_series(${today}, ${today} + 9, '1 day') d WHERE extract(isodow FROM d) < 6`)
  await h.up()
  const site = `http://school.family.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = []
  try {
    for (const [width, height] of SIZES) {
      for (const [which, path, ready, allergens, add] of [
        ['current', '/', '#words', '#access [aria-label*="Allergens"], #access *:not(:has(*))', 'Add a menu'],
        ['preview', '/next/index.html', 'main', 'button:text-is("Allergens")', 'Add a menu'],
      ]) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
        const p = await ctx.newPage()
        await p.goto(`${site}/auth/signin?return=${encodeURIComponent(path)}`)
        await p.fill('form[action^="/dev-login"] input', 'admin@example.com')
        await p.click('form[action^="/dev-login"] button')
        await p.waitForFunction(where => (document.querySelector(where)?.textContent ?? '').includes('Bean chili'), ready, { timeout: 10_000 })
        await p.waitForTimeout(600)
        const shot = async what => { const f = `${which}-${width}${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); return f }
        const files = [await shot('')]
        if (which === 'preview') {
          await p.locator(allergens).first().click()
          await p.waitForTimeout(200)
          files.push(await shot('-allergens'))
          await p.getByRole('button', { name: add }).click()
          await p.waitForTimeout(200)
          files.push(await shot('-add'))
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
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>School, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
