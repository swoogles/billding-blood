// How soon each Blood Wins is readable, and what it downloads, on the same server, data and machine: five cold visits (a new browser
// profile each; nobody signs in, as nothing here needs it), then five warm ones (its service worker in charge). Chromium, through its own
// record of the network. Readable is the first frame showing who leads and the chart of stars.
//   node apps/bloodwins/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/bloodwins/tests/measure.cjs current|preview [runs]   (NET=4g)
process.env.WEB_DIR ??= 'out/bloodwins-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const which = process.argv[2], RUNS = Number(process.argv[3] ?? 5), NET = process.env.NET === '4g'
if (!['current', 'preview'].includes(which)) { console.error('which build: current or preview'); process.exit(2) }
const h = require('../../../e2e/harness.cjs')
const { github } = require('./shots.cjs')
// The canvas page tells #words what it drew, and draws the chart into a canvas of its own; the preview's <main> is what's drawn.
const [path, where, chart] = which === 'current' ? ['/', '#words', '#native canvas.drawing'] : ['/next/index.html', 'main', '.plot path.line']
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

async function visit(ctx, url) {
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p)
  let bytes = 0, requests = 0, served = 0
  await cdp.send('Network.enable')
  if (NET) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 })
  cdp.on('Network.responseReceived', e => { requests++; if (e.response.fromServiceWorker) served++ })
  cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength })
  await p.addInitScript(([where, chart]) => {
    const look = () => {
      if ((document.querySelector(where)?.textContent ?? '').includes('Rattle by') && document.querySelector(chart)) window.__readable = performance.now()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, [where, chart])
  await p.goto(url)
  await p.waitForFunction(() => window.__readable, null, { timeout: 15_000 })
  await p.waitForLoadState('networkidle')
  return { p, ms: await p.evaluate(() => window.__readable), bytes, requests, served }
}

;(async () => {
  h.sql(`DELETE FROM bloodwins.leads; DELETE FROM bloodwins.lines; DELETE FROM bloodwins.counts WHERE at > now() - interval '2 days';
    INSERT INTO bloodwins.counts VALUES ('blood', now() - interval '1 day', 20000), ('rattle', now() - interval '1 day', 34000)`)
  const fake = await github()
  await h.up({ GITHUB_URL: `http://127.0.0.1:${fake.address().port}`, GITHUB_TOKEN: 'test-token', STARS_EVERY_SECONDS: '600', LINES_EVERY_SECONDS: '600', LINES_PAUSE_SECONDS: '0' })
  // A plain wait: the harness's until() would start its watchdog, which slow 4G visits outlast without a check.
  for (let i = 0; i < 80 && !(Number(h.sql('SELECT count(*) FROM bloodwins.lines')) >= 2 && h.sql('SELECT count(*) FROM bloodwins.leads') !== '0'); i++) await h.nap(100)
  const site = `http://bloodwins.localhost:${h.PORT}`, browser = await pw.chromium.launch()
  try {
    const cold = [], warm = []
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
      cold.push(await visit(ctx, site + path))
      await ctx.close()
    }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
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
    fake.close()
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
