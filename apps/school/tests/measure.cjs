// How soon School is readable, and what it downloads: five cold visits (a new browser
// profile each, signed in first by way of /api/me so nothing of the page is kept), then five warm ones (its service worker in charge).
// Chromium, through its own record of the network. Readable is the first frame showing today's lunch and that it's today.
//   node apps/school/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/school/tests/measure.cjs [runs]   (NET=4g)
process.env.WEB_DIR ??= 'out/school-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const RUNS = Number(process.argv[2] ?? 5), NET = process.env.NET === '4g'
const h = require('../../../e2e/harness.cjs')
const path = '/next/index.html', where = 'main'
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

async function signIn(ctx, site) {
  const p = await ctx.newPage()
  await p.goto(`${site}/auth/signin?return=${encodeURIComponent('/api/me')}`)
  await p.fill('form[action^="/dev-login"] input', 'admin@example.com')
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
      if (t.includes('Bean chili') && t.includes('Today')) window.__readable = performance.now()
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
  const today = "(now() AT TIME ZONE 'America/Denver')::date"
  h.sql(`DELETE FROM school.menus; INSERT INTO school.menus (month, source_url, pdf, daily_note, read_by) SELECT m, 'https://example.com/menu.pdf', '%PDF-1.4 test', 'Milk every day.', 'ana@example.com' FROM generate_series(date_trunc('month', ${today}), date_trunc('month', ${today} + 20), '1 month') m;
    INSERT INTO school.lunch_days (day, month, items, vegetarian, allergens) SELECT d, date_trunc('month', d), '{Bean chili,Cornbread}', true, '{milk,wheat}' FROM generate_series(${today}, ${today} + 20, '1 day') d WHERE extract(isodow FROM d) < 6`)
  await h.up()
  const site = `http://school.family.localhost:${h.PORT}`, browser = await pw.chromium.launch()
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
    console.log(JSON.stringify({ net: NET ? '4g' : 'loopback', chromium: browser.version(), cold: sum(cold), warm: sum(warm) }, null, 1))
  } finally {
    await browser.close()
    await h.down()
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
