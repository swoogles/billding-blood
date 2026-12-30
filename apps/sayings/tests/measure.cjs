// How soon each Sayings is readable, and what it downloads, on the same server, data and machine: five cold visits (a new browser
// profile each, signed in first by way of /api/me so nothing of the page is kept), then five warm ones (its service worker in charge).
// Chromium, through its own record of the network. Readable is the first frame showing the family's title and its first saying.
//   node apps/sayings/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/sayings/tests/measure.cjs current|preview [runs]   (NET=4g)
process.env.WEB_DIR ??= 'out/sayings-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const which = process.argv[2], RUNS = Number(process.argv[3] ?? 5), NET = process.env.NET === '4g'
if (!['current', 'preview'].includes(which)) { console.error('which build: current or preview'); process.exit(2) }
const h = require('../../../e2e/harness.cjs')
// The canvas page tells #words what it drew; the preview's <main> is what's drawn.
const [path, where] = which === 'current' ? ['/', '#words'] : ['/next/index.html', 'main']
const ANA = 'ana@measure.example.com'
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
      if (t.includes("Sol & Pia's sayings") && t.includes('written by Mama')) window.__readable = performance.now()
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
  h.sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'group:family', 'test') ON CONFLICT DO NOTHING`)
  await h.up()
  const site = `http://sayings.localhost:${h.PORT}`, browser = await pw.chromium.launch()
  try {
    {
      const ctx = await browser.newContext()
      await signIn(ctx, site)
      const view = await (await ctx.request.post(`${site}/api/families`, { data: { name: 'Lunas', kids: [{ name: 'Sol', birthDate: '2024-01-05' }, { name: 'Pia' }] } })).json()
      for (const [i, text] of ['The moon is following us.', 'Clouds are sky pillows.'].entries()) await ctx.request.post(`${site}/api/families/${view.family}/entries`, { data: { id: `00000000-0000-4000-8000-00000000bb0${i}`, text, authorName: 'Mama' } })
      await ctx.close()
    }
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
    h.sql(`DELETE FROM sayings.families WHERE name = 'Lunas'; DELETE FROM auth.grants WHERE email = '${ANA}'`)
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
