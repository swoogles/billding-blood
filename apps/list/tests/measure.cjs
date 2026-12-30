// How soon each Lists is readable, and what it downloads, on the same server, data and machine: five cold visits (a new browser
// profile each, signed in first by way of /api/me so nothing of the page is kept), then five warm ones (its service worker in charge).
// Chromium, through its own record of the network. Readable is the first frame showing the first and fifth items of a list of twelve.
//   node apps/list/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/list/tests/measure.cjs current|preview [runs]   (NET=4g)
process.env.WEB_DIR ??= 'out/list-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const which = process.argv[2], RUNS = Number(process.argv[3] ?? 5), NET = process.env.NET === '4g'
if (!['current', 'preview'].includes(which)) { console.error('which build: current or preview'); process.exit(2) }
const h = require('../../../e2e/harness.cjs')
// The canvas page names what it drew in its #access layer; the preview's <main> is what's drawn.
const LIST = 'measured'
const [path, where] = which === 'current' ? [`/?list=${LIST}`, '#access'] : [`/next/index.html?list=${LIST}`, 'main']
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
      const e = document.querySelector(where), t = e ? e.textContent + [...e.querySelectorAll('[aria-label]')].map(a => a.getAttribute('aria-label')).join(' ') : ''
      if (t.includes('Apples') && t.includes('Eggs')) window.__readable = performance.now()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, where)
  await p.goto(url)
  await p.waitForFunction(() => window.__readable, null, { timeout: 15_000 })
  // Both pages keep a stream of news open, so the network is never idle: what comes in the next moment is counted.
  await p.waitForTimeout(1500)
  return { p, ms: await p.evaluate(() => window.__readable), bytes, requests, served }
}

;(async () => {
  const names = ['Apples', 'Bagels', 'Coffee', 'Dates', 'Eggs', 'Flour', 'Grapes', 'Honey', 'Kale', 'Lemons', 'Milk', 'Zucchini']
  h.sql(`DELETE FROM list.items WHERE list_id='${LIST}'; DELETE FROM list.lists WHERE id='${LIST}'; INSERT INTO list.lists (id,name,kind) VALUES ('${LIST}','Market','shopping');
    INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES ${names.map(n => `('m-${n}','${LIST}','${n}','${n.toLowerCase()}','Other','admin@example.com')`).join(',')}`)
  await h.up()
  const site = `http://list.family.localhost:${h.PORT}`, browser = await pw.chromium.launch()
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
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
