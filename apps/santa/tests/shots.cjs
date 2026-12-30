// Both Santas side by side, for looking at: someone's own exchanges and running one, at 390×760 and 1180×760, signed in, on the
// same made-up data, plus the preview's wish list form. Writes <dir>/{current,preview}-<width>-<what>.png and <dir>/index.html pairing them.
//   node apps/santa/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/santa/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/santa-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]]
const ANA = 'ana@example.com', BEN = 'ben@shots.example.com', CAM = 'cam@shots.example.com'
const X = '00000000-0000-4000-8000-000000005a01', NOW = '00000000-0000-4000-8000-000000005a02'

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  const year = Number(h.sql(`SELECT extract(year FROM now() AT TIME ZONE 'America/Denver')`)) + 1
  const pair = (g, r) => `('${NOW}', '${g}', '${g.split('@')[0]}', '${r}', '${r.split('@')[0]}')`
  h.sql(`DELETE FROM secret_santa.exchanges WHERE id = '${X}';
    INSERT INTO secret_santa.exchanges (id, name, organizer, budget) VALUES ('${X}', 'Cousins', '${ANA}', '$50');
    INSERT INTO secret_santa.members (exchange_id, email, name, household) VALUES ('${X}', '${ANA}', 'ana', 'a'), ('${X}', '${BEN}', 'ben', 'b'), ('${X}', '${CAM}', 'cam', 'c');
    INSERT INTO secret_santa.draws (id, exchange_id, year, letter, budget, drawn_by) VALUES ('${NOW}', '${X}', ${year}, 'hr', '$50', '${ANA}');
    INSERT INTO secret_santa.assignments (draw_id, giver_email, giver_name, receiver_email, receiver_name) VALUES ${pair(ANA, BEN)}, ${pair(BEN, CAM)}, ${pair(CAM, ANA)};
    INSERT INTO secret_santa.wishes (draw_id, email, wishes) VALUES ('${NOW}', '${BEN}', 'Wool socks, size 9\nA paperback mystery\nhttps://www.example.com/socks'), ('${NOW}', '${ANA}', 'A good pen')`)
  await h.up()
  const site = `http://santa.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = []
  try {
    for (const [width, height] of SIZES) {
      for (const [which, base, ready] of [['current', '/', '#words'], ['preview', '/next/index.html', 'main']]) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
        const p = await ctx.newPage()
        const files = []
        const shot = async what => { const f = `${which}-${width}-${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); files.push(f) }
        const open = async (path, words) => {
          await p.goto(`${site}${path}`)
          await p.waitForFunction(([where, words]) => (document.querySelector(where)?.textContent ?? '').includes(words), [ready, words], { timeout: 10_000 })
          await p.waitForTimeout(600)
        }
        await p.goto(`${site}/auth/signin?return=${encodeURIComponent(base)}`)
        await p.fill('form[action^="/dev-login"] input', ANA)
        await p.click('form[action^="/dev-login"] button')
        await p.waitForURL(u => u.pathname === base)
        await open(base, "Santa for ben")
        await shot('home')
        if (which === 'preview') {
          await p.getByRole('button', { name: 'Edit my wish list' }).click()
          await p.waitForTimeout(200)
          await shot('write')
        }
        await open(`${base}?organize=${X}`, 'Never pair')
        await shot('organize')
        pairs.push({ width, which, files })
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    await h.down()
    h.sql(`DELETE FROM secret_santa.exchanges WHERE id = '${X}'`)
  }
  const row = w => pairs.filter(p => p.width === w).map(p => p.files.map(f => `<figure><img src="${f}" width="${Math.min(w, 600)}"><figcaption>${f}</figcaption></figure>`).join('')).join('')
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>Santa, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
