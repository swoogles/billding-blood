// How soon each Highlights build is readable, and what it downloads: five cold visits (a new browser profile each), then five
// warm ones (the service worker in charge), opening the same highlight. Chromium, through its own record of the network.
//   PLAYWRIGHT=out/browser-tests/node_modules/playwright node apps/highlights/tests/measure.cjs current
//   PLAYWRIGHT=out/browser-tests/node_modules/playwright node apps/highlights/tests/measure.cjs pilot
// Readable is the first frame whose words include the highlight's title and its file, which are drawn with its code:
// the current page tells #words what it drew; the pilot's <main> is what's drawn.
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs'), path = require('path')
// NET=4g holds each page to 9 Mb/s down, 3 up and 40 ms each way; otherwise it's this machine's loopback.
const which = process.argv[2], RUNS = Number(process.argv[3] ?? 5), NET = process.env.NET === '4g'
if (!['current', 'pilot'].includes(which)) { console.error('which build: current or pilot'); process.exit(2) }

async function site() {
  if (which === 'pilot') {
    const { serve } = require('../serve.cjs')
    const s = await serve(path.join(__dirname, '../../../out/highlights-preview/site'))
    return { url: s.url, where: 'main', done: () => s.close() }
  }
  const h = require('../../../e2e/harness.cjs')
  await h.up()
  return { url: `http://highlights.localhost:${h.PORT}`, where: '#words', done: () => h.down() }
}

const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

async function visit(ctx, url, where, h) {
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p)
  let bytes = 0, requests = 0, served = 0
  await cdp.send('Network.enable')
  if (NET) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 })
  cdp.on('Network.responseReceived', e => { requests++; if (e.response.fromServiceWorker) served++ })
  cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength })
  await p.addInitScript(([where, title, file]) => {
    const look = () => {
      const t = document.querySelector(where)?.textContent ?? ''
      if (t.includes(title) && t.includes(file)) window.__readable = performance.now()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, [where, h.title, h.file])
  await p.goto(`${url}/?show=${h.id}`)
  await p.waitForFunction(() => window.__readable, null, { timeout: 15_000 })
  await p.waitForLoadState('networkidle')
  const ms = await p.evaluate(() => window.__readable)
  return { p, ms, bytes, requests, served }
}

;(async () => {
  const s = await site()
  const browser = await pw.chromium.launch()
  try {
    const all = await (await fetch(`${s.url}/highlights.json`)).json(), h = all[Math.floor(all.length / 2)]
    const cold = [], warm = []
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
      const v = await visit(ctx, s.url, s.where, h)
      cold.push(v)
      await ctx.close()
    }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
    const first = await visit(ctx, s.url, s.where, h)
    await first.p.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 15_000 })
    await first.p.close()
    for (let i = 0; i < RUNS; i++) {
      const v = await visit(ctx, s.url, s.where, h)
      warm.push(v)
      await v.p.close()
    }
    const sum = vs => ({ ms: Math.round(median(vs.map(v => v.ms))), bytes: median(vs.map(v => v.bytes)), requests: median(vs.map(v => v.requests)), fromWorker: median(vs.map(v => v.served)), runs: vs.map(v => Math.round(v.ms)) })
    console.log(JSON.stringify({ build: which, net: NET ? '4g' : 'loopback', highlight: h.id, chromium: browser.version(), cold: sum(cold), warm: sum(warm) }, null, 1))
  } finally {
    await browser.close()
    await s.done()
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
