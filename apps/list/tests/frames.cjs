// Both Lists checking something off, frame by frame, for looking at how they move: a screenshot about every 50 ms from the tap, into
// the fold when the cart is put away, then into the open cart. 390×760, on the same made-up data. Writes
// <dir>/{current,preview}-{fold,cart}/<n>-<ms>.png and <dir>/index.html with each sequence in a row.
//   node apps/list/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/list/tests/frames.cjs <dir>     (BROWSER=webkit)
process.env.WEB_DIR ??= 'out/list-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const ME = 'admin@example.com', SHOP = 'framesmarket'

;(async () => {
  const rows = []
  const reset = () => h.sql(`DELETE FROM list.check_events; DELETE FROM list.items WHERE list_id='${SHOP}'; DELETE FROM list.lists WHERE id='${SHOP}';
    INSERT INTO list.lists (id,name,kind) VALUES ('${SHOP}','Market','shopping');
    INSERT INTO list.items (id,list_id,name,key,section,added_by,checked) VALUES
      ${[['Apples', 'Produce'], ['Bagels', 'Bakery'], ['Coffee', 'Beverages'], ['Eggs', 'Dairy & Eggs'], ['Kale', 'Produce'], ['Milk', 'Dairy & Eggs', true]]
        .map(([n, s, c = false]) => `('${SHOP}-${n}','${SHOP}','${n}','${n.toLowerCase()}','${s}','${ME}',${c})`).join(',')}`)
  await h.up()
  const site = `http://list.family.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  try {
    for (const [which, base] of [['current', '/'], ['preview', '/next/index.html']]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 1 })
      const p = await ctx.newPage()
      await p.goto(`${site}/auth/signin?return=${encodeURIComponent(base)}`)
      await p.fill('form[action^="/dev-login"] input', ME)
      await p.click('form[action^="/dev-login"] button')
      await p.waitForURL(u => u.pathname === base)
      const press = async name => which === 'current' ? h.tap(p, name) : p.getByText(name, { exact: true }).first().click()
      for (const what of ['fold', 'cart']) {
        reset()
        await p.goto(`${site}${base}?list=${SHOP}`)
        await p.waitForTimeout(2500)
        if (what === 'cart') { await press(which === 'current' ? 'In cart' : 'In cart (1)'); await p.waitForTimeout(1200) }
        const into = `${dir}/${which}-${what}`
        fs.rmSync(into, { recursive: true, force: true })
        fs.mkdirSync(into, { recursive: true })
        const files = []
        const start = Date.now()
        await press('Apples')
        for (let i = 0; Date.now() - start < 1500; i++) {
          const f = `${String(i).padStart(2, '0')}-${Date.now() - start}ms.png`
          await p.screenshot({ path: `${into}/${f}` })
          files.push(`${which}-${what}/${f}`)
          const next = (i + 1) * 50 - (Date.now() - start)
          if (next > 0) await p.waitForTimeout(next)
        }
        rows.push({ title: `${which}, into the ${what}`, files })
      }
      await ctx.close()
    }
  } finally {
    await browser.close()
    await h.down()
    h.sql(`DELETE FROM list.check_events; DELETE FROM list.items WHERE list_id='${SHOP}'; DELETE FROM list.lists WHERE id='${SHOP}'`)
  }
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>Lists, checking off</title><style>body{font:14px system-ui}section{display:flex;gap:6px;overflow-x:auto}figure{margin:0}img{width:195px;border:1px solid #ccc}</style>` +
    rows.map(r => `<h2>${r.title}</h2><section>${r.files.map(f => `<figure><img src="${f}"><figcaption>${f.split('/')[1].replace('.png', '')}</figcaption></figure>`).join('')}</section>`).join(''))
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
