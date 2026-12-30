// Both Lists side by side, for looking at: all the lists, a shop from A to Z with its cart, the same shop on a trip, and a to-do list,
// at 390×760 and 1180×760, signed in, on the same made-up data, plus the preview's edit form. Writes <dir>/{current,preview}-<width>-<what>.png
// and <dir>/index.html pairing them.
//   node apps/list/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/list/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/list-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]]
const ME = 'admin@example.com', SHOP = 'shotsmarket', TODO = 'shotstodo'

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  const items = (list, rows) => rows.map(([name, section, checked, note = '']) => `('${list}-${name.replace(/\W/g, '')}', '${list}', '${name}', '${name.toLowerCase()}', '${section}', '${ME}', ${checked}, '${note}')`).join(',')
  h.sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${SHOP}','Market','shopping'), ('${TODO}','Saturday','todo');
    INSERT INTO list.items (id,list_id,name,key,section,added_by,checked,note) VALUES
      ${items(SHOP, [['Apples', 'Produce', false], ['Kale', 'Produce', false, 'the curly kind'], ['Bagels', 'Bakery', false], ['Milk', 'Dairy & Eggs', true], ['Eggs', 'Dairy & Eggs', false], ['Coffee', 'Beverages', false], ['Soap', 'Household', true]])},
      ${items(TODO, [['Rake the leaves', 'Other', false], ['Call the plumber', 'Other', false], ['Return library books', 'Other', true]])}`)
  await h.up()
  const site = `http://list.family.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = []
  try {
    for (const [width, height] of SIZES) {
      for (const [which, base, ready] of [['current', '/', 'body'], ['preview', '/next/index.html', 'body']]) {
        h.sql(`DELETE FROM list.heads_ups; DELETE FROM list.check_events; DELETE FROM list.trips WHERE list_id='${SHOP}'`)
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
        const p = await ctx.newPage()
        const files = []
        const shot = async what => { const f = `${which}-${width}-${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); files.push(f) }
        const open = async (path, words) => {
          await p.goto(`${site}${path}`)
          // The canvas page says what it drew in its #access layer, by labels as well as words.
          await p.waitForFunction(([where, words]) => { const e = document.querySelector(where); return !!e && (e.textContent + [...e.querySelectorAll('[aria-label]')].map(a => a.getAttribute('aria-label')).join(' ')).includes(words) }, [ready, words], { timeout: 10_000 })
          await p.waitForTimeout(900)
        }
        await p.goto(`${site}/auth/signin?return=${encodeURIComponent(base)}`)
        await p.fill('form[action^="/dev-login"] input', ME)
        await p.click('form[action^="/dev-login"] button')
        await p.waitForURL(u => u.pathname === base)
        await open(base, 'Market')
        await shot('index')
        const at = `${base}?list=${SHOP}`
        await open(at, 'Kale')
        await shot('shop')
        if (which === 'preview') {
          await p.getByRole('button', { name: 'Edit Kale' }).click()
          await p.waitForTimeout(300)
          await shot('edit')
        }
        await ctx.request.post(`${site}/api/lists/${SHOP}/trip`, { data: { id: `trip-${which}-${width}` } })
        await open(at, 'Change section')
        await shot('trip')
        await open(`${base}?list=${TODO}`, 'Rake')
        await shot('todo')
        pairs.push({ width, which, files })
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    await h.down()
    h.sql(`DELETE FROM list.heads_ups; DELETE FROM list.check_events; DELETE FROM list.trips WHERE list_id='${SHOP}';
      DELETE FROM list.items WHERE list_id IN ('${SHOP}','${TODO}'); DELETE FROM list.lists WHERE id IN ('${SHOP}','${TODO}')`)
  }
  const row = w => pairs.filter(p => p.width === w).map(p => p.files.map(f => `<figure><img src="${f}" width="${Math.min(w, 600)}"><figcaption>${f}</figcaption></figure>`).join('')).join('')
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>Lists, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
