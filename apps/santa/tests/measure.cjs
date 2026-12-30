// How soon each Santa is readable, and what it downloads, on the same server, data and machine: five cold visits (a new browser
// profile each, signed in first by way of /api/me so nothing of the page is kept), then five warm ones (its service worker in charge).
// Chromium, through its own record of the network. Readable is the first frame showing whom they give to and their exchange.
//   node apps/santa/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/santa/tests/measure.cjs current|preview [runs]   (NET=4g)
process.env.WEB_DIR ??= 'out/santa-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const which = process.argv[2], RUNS = Number(process.argv[3] ?? 5), NET = process.env.NET === '4g'
if (!['current', 'preview'].includes(which)) { console.error('which build: current or preview'); process.exit(2) }
const h = require('../../../e2e/harness.cjs')
// The canvas page tells #words what it drew; the preview's <main> is what's drawn.
const [path, where] = which === 'current' ? ['/', '#words'] : ['/next/index.html', 'main']
const ANA = 'ana@example.com', BEN = 'ben@measure.example.com', CAM = 'cam@measure.example.com'
const X = '00000000-0000-4000-8000-000000005b01', NOW = '00000000-0000-4000-8000-000000005b02'
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

async function signIn(ctx, site) {
  const p = await ctx.newPage()
  await p.goto(`${site}/auth/signin?return=${encodeURIComponent('/api/me')}`)
  await p.fill('form[action^="/dev-login"] input', ANA)
  await p.click('form[action^="/dev-login"] button')
  await p.waitForURL(u => u.pathname === '/api/me')
  await p.close()
}

async function visit(ctx, url) {
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p)
  let bytes = 0, requests = 0, served = 0
  await cdp.send('Network.enable')
  if (NET) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 })
  cdp.on('Network.responseReceived', e => { requests++; if (e.response.fromServiceWorker) served++ })
  cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength })
  await p.addInitScript(where => {
    const look = () => {
      const t = document.querySelector(where)?.textContent ?? ''
      if (t.includes("You're Santa for ben.") && t.includes('Cousins')) window.__readable = performance.now()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, where)
  await p.goto(url)
  await p.waitForFunction(() => window.__readable, null, { timeout: 15_000 })
  await p.waitForLoadState('networkidle')
  return { p, ms: await p.evaluate(() => window.__readable), bytes, requests, served }
}

;(async () => {
  const year = Number(h.sql(`SELECT extract(year FROM now() AT TIME ZONE 'America/Denver')`)) + 1
  const pair = (g, r) => `('${NOW}', '${g}', '${g.split('@')[0]}', '${r}', '${r.split('@')[0]}')`
  h.sql(`DELETE FROM secret_santa.exchanges WHERE id = '${X}';
    INSERT INTO secret_santa.exchanges (id, name, organizer, budget) VALUES ('${X}', 'Cousins', '${ANA}', '$50');
    INSERT INTO secret_santa.members (exchange_id, email, name, household) VALUES ('${X}', '${ANA}', 'ana', 'a'), ('${X}', '${BEN}', 'ben', 'b'), ('${X}', '${CAM}', 'cam', 'c');
    INSERT INTO secret_santa.draws (id, exchange_id, year, letter, budget, drawn_by) VALUES ('${NOW}', '${X}', ${year}, 'hr', '$50', '${ANA}');
    INSERT INTO secret_santa.assignments (draw_id, giver_email, giver_name, receiver_email, receiver_name) VALUES ${pair(ANA, BEN)}, ${pair(BEN, CAM)}, ${pair(CAM, ANA)};
    INSERT INTO secret_santa.wishes (draw_id, email, wishes) VALUES ('${NOW}', '${BEN}', 'Wool socks, size 9')`)
  await h.up()
  const site = `http://santa.localhost:${h.PORT}`, browser = await pw.chromium.launch()
  try {
    const cold = [], warm = []
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
      await signIn(ctx, site)
      cold.push(await visit(ctx, site + path))
      await ctx.close()
    }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
    await signIn(ctx, site)
    const first = await visit(ctx, site + path)
    await first.p.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 15_000 })
    await first.p.close()
    for (let i = 0; i < RUNS; i++) {
      const v = await visit(ctx, site + path)
      warm.push(v)
      await v.p.close()
    }
    const sum = vs => ({ ms: Math.round(median(vs.map(v => v.ms))), bytes: median(vs.map(v => v.bytes)), requests: median(vs.map(v => v.requests)), fromWorker: median(vs.map(v => v.served)), runs: vs.map(v => Math.round(v.ms)) })
    console.log(JSON.stringify({ build: which, net: NET ? '4g' : 'loopback', chromium: browser.version(), cold: sum(cold), warm: sum(warm) }, null, 1))
  } finally {
    await browser.close()
    await h.down()
    h.sql(`DELETE FROM secret_santa.exchanges WHERE id = '${X}'`)
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
