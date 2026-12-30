// How soon each CB Buses is readable, and what it downloads, on the same server and machine: five cold visits (a new browser profile
// each), then five warm ones (its service worker in charge), all to the same two-ride trip. Chromium, through its own record of the
// network. Readable is the first frame showing the trip and its first ride's times. (No fake clock: it would fake performance.now too.)
//   node apps/bus/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/bus/tests/measure.cjs current|preview [runs]   (NET=4g)
process.env.WEB_DIR ??= 'out/bus-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const which = process.argv[2], RUNS = Number(process.argv[3] ?? 5), NET = process.env.NET === '4g'
if (!['current', 'preview'].includes(which)) { console.error('which build: current or preview'); process.exit(2) }
const h = require('../../../e2e/harness.cjs')
// The canvas page tells #words what it drew, and its wheels name their times; the preview's <main> is what's drawn.
const [path, where] = which === 'current' ? ['/', 'body'] : ['/next/index.html', 'main']
const TRIP = '?trip=18.1.506_1.18.585'
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

async function visit(ctx, url) {
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p)
  let bytes = 0, requests = 0, served = 0
  await cdp.send('Network.enable')
  if (NET) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 })
  cdp.on('Network.responseReceived', e => { requests++; if (e.response.fromServiceWorker) served++ })
  cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength })
  await p.addInitScript(where => {
    const look = () => {
      const el = document.querySelector(where)
      const t = (el?.textContent ?? '') + [...document.querySelectorAll('#native .ride-pair')].map(b => b.textContent).join(' ')
      if (t.includes('Your trip') && t.includes('8:26 AM') && t.includes('9:32 AM')) window.__readable = performance.now()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, which === 'current' ? '#words' : where)
  await p.goto(url)
  await p.waitForFunction(() => window.__readable, null, { timeout: 15_000 })
  await p.waitForLoadState('networkidle')
  return { p, ms: await p.evaluate(() => window.__readable), bytes, requests, served }
}

;(async () => {
  await h.up()
  const site = `http://bus.localhost:${h.PORT}`, browser = await pw.chromium.launch()
  try {
    const cold = [], warm = []
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
      cold.push(await visit(ctx, site + path + TRIP))
      await ctx.close()
    }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
    const first = await visit(ctx, site + path + TRIP)
    await first.p.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 15_000 })
    await first.p.close()
    for (let i = 0; i < RUNS; i++) {
      const v = await visit(ctx, site + path + TRIP)
      warm.push(v)
      await v.p.close()
    }
    const sum = vs => ({ ms: Math.round(median(vs.map(v => v.ms))), bytes: median(vs.map(v => v.bytes)), requests: median(vs.map(v => v.requests)), fromWorker: median(vs.map(v => v.served)), runs: vs.map(v => Math.round(v.ms)) })
    console.log(JSON.stringify({ build: which, net: NET ? '4g' : 'loopback', chromium: browser.version(), cold: sum(cold), warm: sum(warm) }, null, 1))
  } finally {
    await browser.close()
    await h.down()
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
