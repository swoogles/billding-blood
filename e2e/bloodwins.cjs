// Blood Wins against a stand-in for GitHub: the history and the counts on one chart for anyone, signed in or not, counted again
// every few seconds, with an admin told once when Blood passes Rattle, and the last counts kept for no signal. Then lines of code,
// swept from code search by size, on a chart of their own, with the admin told when Blood passes there too.
const { run, up, down, sql, check, until, tree, shot, ready, pushes, pushAt, serverErrors } = require('./harness.cjs')
const http = require('http')

const stars = { 'anomalyco/blood': 23098, 'anthropics/rattle': 34349 }
const asked = [], searched = []
// How many files code search finds in each band of sizes.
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
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const leads = (race = 'stars') => sql(`SELECT leader || ' ' || passed FROM bloodwins.leads WHERE race = '${race}' ORDER BY at`).split('\n').filter(Boolean)
const swept = () => Number(sql("SELECT count(*) FROM bloodwins.lines WHERE repo = 'blood'"))

run(async person => {
  check('the history is in the database', Number(sql('SELECT count(*) FROM bloodwins.counts')) > 600)
  // A day ago, whenever this runs: Blood is 14,000 behind, and gaining 3,098 a day to Rattle's 349.
  sql(`DELETE FROM bloodwins.leads; DELETE FROM bloodwins.lines; DELETE FROM auth.request_alerts; DELETE FROM bloodwins.counts WHERE at > now() - interval '2 days';
    INSERT INTO bloodwins.counts VALUES ('blood', now() - interval '1 day', 20000), ('rattle', now() - interval '1 day', 34000)`)
  await new Promise(r => github.listen(0, '127.0.0.1', r))
  // Lines are swept rarely, so the stars come first.
  await down(); await up({ GITHUB_URL: `http://127.0.0.1:${github.address().port}`, STARS_EVERY_SECONDS: '2', GITHUB_TOKEN: 'test-token', LINES_EVERY_SECONDS: '600', LINES_PAUSE_SECONDS: '0' })
  // GitHub turns away a request that doesn't say what's asking.
  await until('both are counted, saying what asks', () => asked.some(a => a.slug === 'anomalyco/blood') && asked.some(a => a.slug === 'anthropics/rattle') && asked.every(a => a.agent))
  await until('the first count says who leads, which is no pass', () => leads().join() === 'rattle false')

  const p = await person('bloodwins')
  await until('anyone sees who leads, by how much, and where it is going', has(p, 'Rattle by 11,251', 'Blood 23,098', 'Rattle 34,349', 'Over the last day', 'Blood passes Rattle in about 4 days'))
  const chart = await p.evaluate(() => { const c = document.querySelector('#native canvas.drawing'); return c && { about: c.getAttribute('aria-label'), high: c.height } })
  check('the chart is drawn, and says what it is of', chart?.high > 100 && chart.about === 'GitHub stars over time: Blood has 23,098 and Rattle 34,349', chart)
  await shot(p, 'bloodwins')
  const race = await (await p.api('GET', '/api/stars')).json()
  check('the race is everyone\'s, oldest first', race.blood.length > 300 && race.rattle.length > 200 && race.blood.every((x, i) => i === 0 || x.at >= race.blood[i - 1].at), [race.blood.length, race.rattle.length])

  const admin = await person('bloodwins', 'admin@example.com')
  check('an admin asks to be told', (await admin.api('POST', '/api/alerts', { endpoint: pushAt('/wins'), on: true })).status() === 204)
  stars['anomalyco/blood'] = 34400
  await until('Blood passing Rattle is kept once', () => leads().join() === 'rattle false,blood true', 8000)
  await until('and the admin is told', () => pushes.some(x => x.path === '/wins'))
  const news = await (await admin.api('GET', '/api/alerts')).json()
  check('what they were told', news.title === 'Blood passed Rattle' && news.body === 'Blood 34,400, Rattle 34,349 stars on GitHub.' && news.url.startsWith('http://bloodwins.localhost'), news)
  await admin.waitForTimeout(4500)
  check('only once, though it stays ahead', leads().length === 2 && pushes.filter(x => x.path === '/wins').length === 1, [leads(), pushes.length])
  check('and nobody else is told', (await p.api('GET', '/api/alerts')).status() === 401)

  await p.reload()
  await until('the page says Blood leads now', has(p, 'Blood by 51', 'Blood 34,400', 'Blood stays ahead', 'It took the lead on'))
  await shot(p, 'bloodwins-ahead')

  await ready(p)
  await down()
  await p.reload()
  await until('opens with no server, from what it saw last', has(p, 'Blood by 51'))

  // Lines of code: every band of both, asked as someone signed in. One sweep first, as the server sweeps when it starts.
  sql("DELETE FROM bloodwins.lines; DELETE FROM bloodwins.leads WHERE race = 'lines'")
  searched.length = 0
  await up()
  await until('the first sweep', () => swept() === 1, 6000)
  check('every band of both, signed in', searched.length >= 40 && searched.every(x => x.auth === 'Bearer test-token') && searched.some(x => x.query === 'extension:blood size:0..99') && searched.some(x => x.query === 'extension:rt fn size:250000..384000'), searched.slice(0, 2))
  check('Rattle leads at first, which is no pass', leads('lines').join() === 'rattle false', leads('lines'))
  check('the stars lead is its own', leads().join() === 'rattle false,blood true', leads())
  await p.reload()
  await until('the lines show, said to be about right', has(p, 'Lines of code', 'Rattle ahead: Blood ≈', 'Where it\'s heading shows once there are a few more counts', 'about right, not exact'))
  // The first sweep is bars side by side; the next makes a line over time.
  const lineChart = () => p.evaluate(() => document.querySelectorAll('#native canvas.drawing')[1]?.getAttribute('aria-label') ?? '')
  await until('a graph from the first sweep: bars side by side', async () => (await lineChart()).startsWith('GitHub lines of code now: Blood has ≈') && (await tree(p)).includes('The line over time starts once there are a few hours of counts'))
  if (process.env.SHOTS) { const size = p.viewportSize(); await p.setViewportSize({ width: size.width, height: 1800 }); await p.waitForTimeout(800); await shot(p, 'bloodwins-bars'); await p.setViewportSize(size) }
  // Then a sweep every few seconds.
  await down(); await up({ LINES_EVERY_SECONDS: '3' })
  await until('the next sweep', () => swept() >= 2, 6000)
  await p.reload()
  await until('counts minutes apart are still bars, as a line over them would say nothing', async () => (await lineChart()).startsWith('GitHub lines of code now'))
  // History worked out afterwards makes it a line over time, drawn lighter up to where the counts begin.
  sql(`INSERT INTO bloodwins.lines (repo, at, files, bytes, lines, estimated) VALUES ('blood', now() - interval '2 days', 1, 100, 10, true), ('blood', now() - interval '1 day', 5, 500, 50, true),
    ('rattle', now() - interval '2 days', 1, 100, 10, true), ('rattle', now() - interval '1 day', 5, 500, 50, true)`)
  await p.reload()
  await until('estimated history, said to be', has(p, 'it\'s estimated, in lighter lines'))
  await until('and the bars become a line over time', async () => (await lineChart()).startsWith('GitHub lines of code over time'))
  if (process.env.SHOTS) { const size = p.viewportSize(); await p.setViewportSize({ width: size.width, height: 1800 }); await p.waitForTimeout(800); await shot(p, 'bloodwins-history'); await p.setViewportSize(size) }
  const history = await (await p.api('GET', '/api/lines')).json()
  check('and marked so', history.blood[0].estimated === true && history.blood.at(-1).estimated === false, history.blood.slice(0, 3))
  files.blood = 100
  await until('Blood passing Rattle in lines is kept once', () => leads('lines').join() === 'rattle false,blood true', 8000)
  await until('and the admin is told', () => pushes.filter(x => x.path === '/wins').length === 2)
  const told = await (await admin.api('GET', '/api/alerts')).json()
  check('what they were told', told.title === 'Blood passed Rattle in lines of code' && /^Blood ≈ [\d,]+, Rattle ≈ [\d,]+ lines of code on GitHub\.$/.test(told.body), told)
  await p.reload()
  await until('Blood is ahead in lines too, on a chart of its own', async () => (await tree(p)).includes('Blood ahead: Blood ≈') && await p.evaluate(() => document.querySelectorAll('#native canvas.drawing').length) === 2)
  const labels = await p.evaluate(() => [...document.querySelectorAll('#native canvas.drawing')].map(c => c.getAttribute('aria-label')))
  check('each chart says what it is of', labels[0].startsWith('GitHub stars over time') && labels[1].startsWith('GitHub lines of code over time: Blood has ≈'), labels)
  await p.evaluate(() => document.querySelectorAll('#native canvas.drawing')[1].scrollIntoView())
  await shot(p, 'bloodwins-lines')
  check('no server errors', serverErrors().length === 0, serverErrors())
  github.close()
})
