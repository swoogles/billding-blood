// Both CB Buses side by side, for looking at: the stops and a two-ride trip at 390×760 and 1180×760, at 8:00 on a winter morning,
// with the same trip. Writes <dir>/{current,preview}-<width>-<what>.png and <dir>/index.html pairing them.
//   node apps/bus/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/bus/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/bus-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]]
const TRIP = 'trip=18.1.506_1.18.585'

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  await h.up()
  const site = `http://bus.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = []
  try {
    for (const [width, height] of SIZES) {
      for (const [which, path, ready] of [['current', '/', '#words'], ['preview', '/next/index.html', 'main']]) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
        const p = await ctx.newPage()
        await p.clock.install({ time: new Date('2026-12-23T15:00:00Z') })
        const files = []
        for (const [what, query, words] of [['pick', '', 'Where from?'], ['trip', `?${TRIP}`, 'Your trip']]) {
          await p.goto(`${site}${path}${query}`)
          await p.waitForFunction(([where, words]) => (document.querySelector(where)?.textContent ?? '').includes(words), [ready, words], { timeout: 10_000 })
          await p.waitForTimeout(800)
          const f = `${which}-${width}-${what}.png`
          await p.screenshot({ path: `${dir}/${f}` })
          files.push(f)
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
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>CB Buses, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
