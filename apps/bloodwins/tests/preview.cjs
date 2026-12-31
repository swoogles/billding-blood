// The blood-web Blood Wins (BLOOD_WEB_PLAN.md, Bloodwins), served by the real server beside the canvas page, on a database of its own,
// against a stand-in for GitHub: the same promises as e2e/bloodwins.cjs, read from the page itself, then the device keeping both races,
// the shared menu, signing out, and that it never touches the canvas page's files.
//   node apps/bloodwins/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/bloodwins/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, words, has, moved } = require('../../../e2e/next.cjs')('bloodwins')
const { run, up, down, sql, check, until, shot, ready, pushes, pushAt, serverErrors } = require('../../../e2e/harness.cjs')
const http = require('http')

const stars = { 'anomalyco/blood': 23098, 'anthropics/rattle': 34349 }
const asked = [], searched = []
const files = { blood: 10, rattle: 30 }
const github = http.createServer((q, r) => {
  const url = new URL(q.url, 'http://x')
  if (url.pathname === '/search/code') {
    const query = url.searchParams.get('q'), band = /size:(\d+)\.\.(\d+)$/.exec(query)
    searched.push({ query, auth: q.headers.authorization })
    const lang = query.startsWith('extension:blood ') ? 'blood' : query.startsWith('extension:rt fn ') ? 'rattle' : ''
    return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ total_count: lang && band ? files[lang] : 0, incomplete_results: false, items: [] }))
  }
  const slug = q.url.replace(/^\/repos\//, '')
  asked.push({ slug, agent: q.headers['user-agent'] })
  if (!(slug in stars)) return r.writeHead(404, { 'content-type': 'application/json' }).end('{"message":"Not Found"}')
  r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ full_name: slug, stargazers_count: stars[slug], forks_count: 3 }))
})
const leads = (race = 'stars') => sql(`SELECT leader || ' ' || passed FROM bloodwins.leads WHERE race = '${race}' ORDER BY at`).split('\n').filter(Boolean)
const swept = () => Number(sql("SELECT count(*) FROM bloodwins.lines WHERE repo = 'blood'"))
// What each chart tells a screen reader, and how tall it's drawn.
const charts = p => p.evaluate(() => [...document.querySelectorAll('figure [role=img]')].map(c => ({ about: c.getAttribute('aria-label'), high: c.getBoundingClientRect().height })))
const about = async (p, i) => (await charts(p))[i]?.about ?? ''

run(async person => {
  check('the history is in the database', Number(sql('SELECT count(*) FROM bloodwins.counts')) > 600)
  // A day ago, whenever this runs: Blood is 14,000 behind, and gaining 3,098 a day to Rattle's 349.
  sql(`DELETE FROM bloodwins.leads; DELETE FROM bloodwins.lines; DELETE FROM auth.request_alerts; DELETE FROM bloodwins.counts WHERE at > now() - interval '2 days';
    INSERT INTO bloodwins.counts VALUES ('blood', now() - interval '1 day', 20000), ('rattle', now() - interval '1 day', 34000)`)
  await new Promise(r => github.listen(0, '127.0.0.1', r))
  await down(); await up({ GITHUB_URL: `http://127.0.0.1:${github.address().port}`, STARS_EVERY_SECONDS: '2', GITHUB_TOKEN: 'test-token', LINES_EVERY_SECONDS: '600', LINES_PAUSE_SECONDS: '0' })
  await until('both are counted', () => asked.some(a => a.slug === 'anomalyco/blood') && asked.some(a => a.slug === 'anthropics/rattle'))
  await until('the first count says who leads, which is no pass', () => leads().join() === 'rattle false')

  // Nobody signed in: the race is everyone's.
  const p = await person('bloodwins', '', HOME)
  const fetched = []
  p.on('request', q => fetched.push(new URL(q.url()).pathname))
  await until('anyone sees who leads, by how much, and where it is going', has(p, 'Rattle by 11,251', 'Blood 23,098 · Rattle 34,349 stars', 'Over the last day', 'Blood passes Rattle in about 4 days'))
  check('who leads is the one heading', await p.getByRole('heading', { level: 1 }).textContent() === 'Rattle by 11,251')
  const chart = (await charts(p))[0]
  check('the chart is drawn, and says what it is of', chart?.high > 100 && chart.about === 'GitHub stars over time: Blood has 23,098 and Rattle 34,349', chart)
  check('its lines are there, a dashed one ahead of each', await p.locator('.plot path.blood.line').count() === 1 && await p.locator('.plot path.rattle.line').count() === 1 && await p.locator('.plot path.ahead').count() === 2)
  check('and how to read it', (await words(p)).includes('Blood in red, Rattle in gray, from'))
  const source = p.getByRole('link', { name: 'Blood on GitHub' })
  check('each repo is a link away, in a new tab', await source.getAttribute('href') === 'https://github.com/anomalyco/blood' && await source.getAttribute('target') === '_blank' &&
    await p.getByRole('link', { name: 'Rattle on GitHub' }).getAttribute('href') === 'https://github.com/anthropics/rattle')
  await shot(p, 'bloodwins-preview')
  const race = await (await p.api('GET', '/api/stars')).json()
  check("the race is everyone's, oldest first", race.blood.length > 300 && race.rattle.length > 200 && race.blood.every((x, i) => i === 0 || x.at >= race.blood[i - 1].at), [race.blood.length, race.rattle.length])
  await moved(p)

  // The menu every app shares: signing in is offered, and the way to every app.
  await p.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => p.isVisible('#account >> text=All apps'))
  await p.keyboard.press('Escape')

  // The server tells an admin once when Blood passes; the page says so when it next looks.
  const admin = await person('bloodwins', 'admin@example.com', HOME)
  check('an admin asks to be told', (await admin.api('POST', '/api/alerts', { endpoint: pushAt('/wins'), on: true })).status() === 204)
  stars['anomalyco/blood'] = 34400
  await until('Blood passing Rattle is kept once', () => leads().join() === 'rattle false,blood true', 8000)
  await until('and the admin is told', () => pushes.some(x => x.path === '/wins'))
  await p.reload()
  await until('the page says Blood leads now', has(p, 'Blood by 51', 'Blood 34,400', 'Blood stays ahead', 'It took the lead on'))
  await until('where it passed is marked', async () => await p.locator('.plot path.pass').count() >= 1)
  await shot(p, 'bloodwins-preview-ahead')

  // Kept on the device: with the server gone, it opens with the counts it last saw, and says so.
  await ready(p)
  await p.reload()
  await until('again, through the worker', has(p, 'Blood by 51'))
  // The worker answers this page, not just its first visit: a reload with the server gone must come from it.
  await until('the worker kept the race', () => p.evaluate(async () => !!navigator.serviceWorker.controller && !!(await (await caches.open('bloodwins-next-data')).match('/api/stars'))))
  check('the canvas page and this one keep their own caches', (await p.evaluate(() => caches.keys())).every(k => k.startsWith('bloodwins-next-') || k.startsWith('release-')))
  await down()
  await p.reload()
  await until('opens with no server, from what it saw last', has(p, 'Blood by 51', 'No connection'))
  await shot(p, 'bloodwins-preview-offline')

  // Lines of code: one sweep first, as the server sweeps when it starts.
  sql("DELETE FROM bloodwins.lines; DELETE FROM bloodwins.leads WHERE race = 'lines'")
  searched.length = 0
  await up()
  await until('the first sweep', () => swept() === 1, 6000)
  check('Rattle leads at first, which is no pass', leads('lines').join() === 'rattle false', leads('lines'))
  await p.reload()
  await until('back, and fresh', async () => (await has(p, 'Blood by 51')()) && !(await words(p)).includes('No connection'))
  await until('the lines show, said to be about right', has(p, 'Lines of code', 'Rattle ahead: Blood ≈', "Where it's heading shows once there are a few more counts", 'about right, not exact'))
  check('under a heading of their own', await p.getByRole('heading', { level: 2, name: 'Lines of code' }).isVisible())
  await until('a graph from the first sweep: bars side by side', async () => (await about(p, 1)).startsWith('GitHub lines of code now: Blood has ≈') && (await words(p)).includes('The line over time starts once there are a few hours of counts'))
  check('two bars', await p.locator('.plot path.bar').count() === 2)
  await shot(p, 'bloodwins-preview-bars')
  await down(); await up({ LINES_EVERY_SECONDS: '3' })
  await until('the next sweep', () => swept() >= 2, 6000)
  await p.reload()
  await until('counts minutes apart are still bars, as a line over them would say nothing', async () => (await about(p, 1)).startsWith('GitHub lines of code now'))
  // History worked out afterwards makes it a line over time, drawn lighter up to where the counts begin.
  sql(`INSERT INTO bloodwins.lines (repo, at, files, bytes, lines, estimated) VALUES ('blood', now() - interval '2 days', 1, 100, 10, true), ('blood', now() - interval '1 day', 5, 500, 50, true),
    ('rattle', now() - interval '2 days', 1, 100, 10, true), ('rattle', now() - interval '1 day', 5, 500, 50, true)`)
  await p.reload()
  await until('estimated history, said to be', has(p, "it's estimated, in lighter lines"))
  await until('and the bars become a line over time', async () => (await about(p, 1)).startsWith('GitHub lines of code over time'))
  check('drawn lighter where estimated', await p.locator('.plot path.estimated').count() === 2)
  await shot(p, 'bloodwins-preview-history')
  files.blood = 100
  await until('Blood passing Rattle in lines is kept once', () => leads('lines').join() === 'rattle false,blood true', 8000)
  await p.reload()
  await until('Blood is ahead in lines too, on a chart of its own', async () => (await words(p)).includes('Blood ahead: Blood ≈') && (await charts(p)).length === 2)
  const labels = (await charts(p)).map(c => c.about)
  check('each chart says what it is of', labels[0].startsWith('GitHub stars over time') && labels[1].startsWith('GitHub lines of code over time: Blood has ≈'), labels)
  await until('the worker kept the lines too', () => p.evaluate(async () => !!(await (await caches.open('bloodwins-next-data')).match('/api/lines'))))
  await down()
  await p.reload()
  await until('offline, both races', has(p, 'Blood by 51', 'Blood ahead: Blood ≈', 'No connection'))
  await p.locator('figure').nth(1).scrollIntoViewIfNeeded()
  await shot(p, 'bloodwins-preview-lines')
  await up()
  check('nothing of the canvas page was fetched', !fetched.some(f => /(client|surface)\.wasm$|\/page\.js$/.test(f)), fetched.filter(f => /wasm|page\.js/.test(f)))

  // Coming across from the canvas page, which is gone (BLOOD_WEB_TASKS.md, C3): on a device where this page has kept nothing yet, what
  // the canvas page kept (the races as the server gave them) shows here with no signal from the first visit, and its copies go; the
  // menu's own keys stay.
  const canvas = await person('bloodwins', '', HOME)
  await ready(canvas)
  await canvas.evaluate(() => caches.delete('bloodwins-next-data'))
  check('nothing kept here yet', !(await canvas.evaluate(() => caches.has('bloodwins-next-data'))))
  await canvas.evaluate(async () => {
    for (const [key, path] of [['race', '/api/stars'], ['lines', '/api/lines']]) localStorage.setItem(`bloodwins.kept.${key}`, await (await fetch(path)).text())
  })
  const canvasKeys = () => canvas.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('bloodwins.kept.')).sort())
  const before = await canvasKeys(), keptRace = await canvas.evaluate(() => localStorage.getItem('bloodwins.kept.race'))
  await down()
  await canvas.goto(`${canvas.site}${HOME}`)
  await until('opened here with no server, both races are the canvas page\'s', has(canvas, 'Blood by 51', 'Blood ahead: Blood ≈', 'No connection'))
  const after = await canvasKeys()
  check("the canvas page's copies are gone, and only those", after.join() === before.filter(k => k !== 'bloodwins.kept.race' && k !== 'bloodwins.kept.lines').join(), { before, after })
  check('the worker has them as its own', await canvas.evaluate(async () => (await (await caches.open('bloodwins-next-data')).match('/api/stars'))?.text()) === keptRace)
  await canvas.reload()
  await until('and again', has(canvas, 'Blood by 51', 'Blood ahead: Blood ≈', 'No connection'))
  await shot(canvas, 'bloodwins-preview-carried')

  // Blood Wins queues nothing, so the waiting changes are checked on the helper itself: each goes into the worker's queue once, under
  // its canvas id, even carried twice at once or after the queue took it but the canvas key stayed.
  const queue = () => canvas.evaluate(() => new Promise(ok => {
    const r = indexedDB.open('bloodwins-next-outbox', 1)
    r.onsuccess = () => { const all = r.result.transaction('queue').objectStore('queue').getAll(); all.onsuccess = () => { r.result.close(); ok(all.result) } }
  }))
  const waiting = await canvas.evaluate(async () => {
    const write = (id, n) => ({ id, key: 'k', method: 'POST', path: '/api/example', body: `{"n":${n}}`, at: '2026-12-30T10:00:00.000Z' })
    localStorage.setItem('bloodwins.outbox', JSON.stringify([write('a-1', 1), write('a-2', 2)]))
    const { carry } = await import('/next/start.js')
    await Promise.all([carry({ app: 'bloodwins', cache: 'bloodwins-next', queued: true }), carry({ app: 'bloodwins', cache: 'bloodwins-next', queued: true })])
    const gone = localStorage.getItem('bloodwins.outbox') === null
    localStorage.setItem('bloodwins.outbox', JSON.stringify([write('a-2', 2), write('a-3', 3)]))
    await carry({ app: 'bloodwins', cache: 'bloodwins-next', queued: true })
    return { gone, left: localStorage.getItem('bloodwins.outbox') }
  })
  const carried = await queue()
  check('the waiting changes are in the queue once each, in order, as they were', carried.map(w => `${w.op} ${w.method} ${w.path} ${w.body} ${w.at}`).join('|') ===
    'a-1 POST /api/example {"n":1} 2026-12-30T10:00:00.000Z|a-2 POST /api/example {"n":2} 2026-12-30T10:00:00.000Z|a-3 POST /api/example {"n":3} 2026-12-30T10:00:00.000Z', carried)
  check("and the canvas outbox is gone each time", waiting.gone && waiting.left === null, waiting)
  await canvas.evaluate(() => new Promise(ok => { const r = indexedDB.deleteDatabase('bloodwins-next-outbox'); r.onsuccess = r.onerror = r.onblocked = ok }))
  await up()

  // Signing out forgets what the worker kept, as on every blood-web page.
  await ready(admin)
  await admin.reload()
  await until('the admin\'s page kept the race', () => admin.evaluate(async () => !!(await (await caches.open('bloodwins-next-data')).match('/api/stars'))))
  // The race is everyone's, so the page signing out lands on keeps it again: what was kept before is marked, to see it go.
  await admin.evaluate(async () => (await caches.open('bloodwins-next-data')).put('/before', new Response('signed in')))
  await admin.getByRole('button', { name: 'Account' }).click()
  // Signing out takes the page back here by itself: a goto of our own would race it.
  const landed = admin.waitForEvent('load')
  await admin.click('#account >> text=Sign out')
  await landed
  check('signed out', (await admin.request.get(`${admin.site}/api/me`)).status() !== 200)
  await until('nothing kept from before signing out', () => admin.evaluate(async () => !(await caches.match('/before'))))
  await until('and still anyone may look', has(admin, 'Blood by 51'))
  check('no server errors', serverErrors().length === 0, serverErrors())
  github.close()
})
