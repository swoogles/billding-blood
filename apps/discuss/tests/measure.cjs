// How soon each DistributedDiscussion is readable, and what it downloads, on the same server, data and machine: five cold visits (a new browser
// profile each, signed in first by way of /api/me so nothing of the page is kept), then five warm ones (its service worker in charge).
// Chromium, through its own record of the network. Readable is the first frame showing a discussion's topic and its turns.
//   node apps/discuss/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/discuss/tests/measure.cjs current|preview [runs]   (NET=4g)
process.env.WEB_DIR ??= 'out/discuss-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')
const which = process.argv[2], RUNS = Number(process.argv[3] ?? 5), NET = process.env.NET === '4g'
if (!['current', 'preview'].includes(which)) { console.error('which build: current or preview'); process.exit(2) }
const h = require('../../../e2e/harness.cjs')
// The canvas page tells #words what it drew; the preview's <main> is what's drawn.
const [path, where] = which === 'current' ? ['/', '#words'] : ['/next/index.html', 'main']
const id = k => `00000000-0000-4000-8000-0000000d16${k}`
const TALK = id('01'), ANA = 'ana@example.com', A = id('11'), B = id('12'), ONE = id('21'), TWO = id('22')
const forget = `DELETE FROM distributed_discussion.segments WHERE discussion_id = '${TALK}'; DELETE FROM distributed_discussion.discussion_participants WHERE discussion_id = '${TALK}';
  DELETE FROM distributed_discussion.discussions WHERE id = '${TALK}'`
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
      if (t.includes('Tea or coffee') && t.includes('Turns')) window.__readable = performance.now()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }, where)
  await p.goto(url)
  await p.waitForFunction(() => window.__readable, null, { timeout: 15_000 })
  // Not networkidle: the preview listens for changes, which keeps a request open.
  await p.waitForLoadState('load')
  await p.waitForTimeout(1500)
  return { p, ms: await p.evaluate(() => window.__readable), bytes, requests, served }
}

;(async () => {
  h.sql(`${forget};
    INSERT INTO distributed_discussion.participants (id, email, display_name) VALUES ('${A}', '${ANA}', 'Ana Luna'), ('${B}', 'bo@measure.example.com', 'Bo')
      ON CONFLICT (email) DO UPDATE SET display_name = excluded.display_name;
    INSERT INTO distributed_discussion.discussions (id, topic, creator_id) SELECT '${TALK}', 'Tea or coffee', id FROM distributed_discussion.participants WHERE email = '${ANA}';
    INSERT INTO distributed_discussion.discussion_participants (discussion_id, participant_id) SELECT '${TALK}', id FROM distributed_discussion.participants WHERE email IN ('${ANA}', 'bo@measure.example.com');
    INSERT INTO distributed_discussion.segments (id, discussion_id, participant_id, duration_seconds, storage_key, state) SELECT '${ONE}', '${TALK}', id, 24.5, '${TALK}/${ONE}.webm', 'ready' FROM distributed_discussion.participants WHERE email = '${ANA}';
    INSERT INTO distributed_discussion.segments (id, discussion_id, participant_id, duration_seconds, storage_key, state) SELECT '${TWO}', '${TALK}', id, 18, '${TALK}/${TWO}.webm', 'waiting' FROM distributed_discussion.participants WHERE email = 'bo@measure.example.com'`)
  await h.up()
  const site = `http://discuss.localhost:${h.PORT}`, browser = await pw.chromium.launch()
  try {
    const cold = [], warm = []
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
      await signIn(ctx, site)
      cold.push(await visit(ctx, `${site}${path}?talk=${TALK}`))
      await ctx.close()
    }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 760 } })
    await signIn(ctx, site)
    const first = await visit(ctx, `${site}${path}?talk=${TALK}`)
    await first.p.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 15_000 })
    await first.p.close()
    for (let i = 0; i < RUNS; i++) {
      const v = await visit(ctx, `${site}${path}?talk=${TALK}`)
      warm.push(v)
      await v.p.close()
    }
    const sum = vs => ({ ms: Math.round(median(vs.map(v => v.ms))), bytes: median(vs.map(v => v.bytes)), requests: median(vs.map(v => v.requests)), fromWorker: median(vs.map(v => v.served)), runs: vs.map(v => Math.round(v.ms)) })
    console.log(JSON.stringify({ build: which, net: NET ? '4g' : 'loopback', chromium: browser.version(), cold: sum(cold), warm: sum(warm) }, null, 1))
  } finally {
    await browser.close()
    await h.down()
    h.sql(forget)
  }
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
