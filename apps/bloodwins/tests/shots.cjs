// Both Blood Wins side by side, for looking at: the race at 390×760 and 1180×760, signed out, on the same data, against a stand-in
// for GitHub, with a history of lines too. Each at its top, and the preview scrolled to the lines. Writes <dir>/{current,preview}-<width>[-lines].png
// and <dir>/index.html pairing them.
//   node apps/bloodwins/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/bloodwins/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/bloodwins-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs'), http = require('http')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]]

/** A stand-in for GitHub, so nothing here asks the real one: these stars, and this many files of each in every band. */
function github(stars = { 'anomalyco/blood': 23098, 'anthropics/rattle': 34349 }, files = { blood: 10, rattle: 30 }) {
  const server = http.createServer((q, r) => {
    const url = new URL(q.url, 'http://x')
    if (url.pathname === '/search/code') {
      const query = url.searchParams.get('q'), lang = query.startsWith('extension:blood ') ? 'blood' : query.startsWith('extension:rt fn ') ? 'rattle' : ''
      return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ total_count: lang ? files[lang] : 0, incomplete_results: false, items: [] }))
    }
    const slug = q.url.replace(/^\/repos\//, '')
    if (!(slug in stars)) return r.writeHead(404).end('{}')
    r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ full_name: slug, stargazers_count: stars[slug] }))
  })
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)))
}
module.exports = { github }

if (require.main === module) (async () => {
  fs.mkdirSync(dir, { recursive: true })
  h.sql(`DELETE FROM bloodwins.leads; DELETE FROM bloodwins.lines; DELETE FROM bloodwins.counts WHERE at > now() - interval '2 days';
    INSERT INTO bloodwins.counts VALUES ('blood', now() - interval '1 day', 20000), ('rattle', now() - interval '1 day', 34000);
    INSERT INTO bloodwins.lines (repo, at, files, bytes, lines, estimated) VALUES ('blood', now() - interval '2 days', 1, 100, 60000, true), ('blood', now() - interval '1 day', 5, 500, 120000, true),
      ('rattle', now() - interval '2 days', 1, 100, 300000, true), ('rattle', now() - interval '1 day', 5, 500, 450000, true)`)
  const fake = await github()
  await h.up({ GITHUB_URL: `http://127.0.0.1:${fake.address().port}`, GITHUB_TOKEN: 'test-token', STARS_EVERY_SECONDS: '600', LINES_EVERY_SECONDS: '600', LINES_PAUSE_SECONDS: '0' })
  await h.until('counted', () => Number(h.sql("SELECT count(*) FROM bloodwins.lines WHERE NOT estimated")) >= 2 && h.sql('SELECT count(*) FROM bloodwins.leads') !== '0', 8000)
  const site = `http://bloodwins.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = []
  try {
    for (const [width, height] of SIZES) {
      for (const [which, path, ready] of [['current', '/', '#words'], ['preview', '/next/index.html', 'main']]) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
        const p = await ctx.newPage()
        await p.goto(site + path)
        await p.waitForFunction(where => (document.querySelector(where)?.textContent ?? '').includes('Rattle by'), ready, { timeout: 10_000 })
        await p.waitForTimeout(800)
        const shot = async what => { const f = `${which}-${width}${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); return f }
        const files = [await shot('')]
        // The canvas page doesn't take Playwright's wheel, so its lines are in e2e/bloodwins.cjs's own SHOTS.
        if (which === 'preview') {
          await p.mouse.move(width / 2, height / 2)
          await p.mouse.wheel(0, 2400)
          await p.waitForTimeout(1200)
          files.push(await shot('-lines'))
        }
        pairs.push({ width, which, files })
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    await h.down()
    fake.close()
  }
  const row = w => pairs.filter(p => p.width === w).map(p => p.files.map(f => `<figure><img src="${f}" width="${Math.min(w, 600)}"><figcaption>${f}</figcaption></figure>`).join('')).join('')
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>Blood Wins, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
