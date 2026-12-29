// Blood Wins against a stand-in for GitHub: the history and the counts on one chart for anyone, signed in or not, counted again
// every few seconds, with an admin told once when Blood passes Rattle, and the last counts kept for no signal.
const { run, up, down, sql, check, until, tree, shot, ready, pushes, pushAt, serverErrors } = require('./harness.cjs')
const http = require('http')

const stars = { 'anomalyco/blood': 23098, 'anthropics/rattle': 34349 }
const asked = []
const github = http.createServer((q, r) => {
  const slug = q.url.replace(/^\/repos\//, '')
  asked.push({ slug, agent: q.headers['user-agent'] })
  if (!(slug in stars)) return r.writeHead(404, { 'content-type': 'application/json' }).end('{"message":"Not Found"}')
  r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ full_name: slug, stargazers_count: stars[slug], forks_count: 3 }))
})
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const leads = () => sql("SELECT leader || ' ' || passed FROM bloodwins.leads ORDER BY at").split('\n').filter(Boolean)

run(async person => {
  check('the history is in the database', Number(sql('SELECT count(*) FROM bloodwins.counts')) > 600)
  // A day ago, whenever this runs: Blood is 14,000 behind, and gaining 3,098 a day to Rattle's 349.
  sql(`DELETE FROM bloodwins.leads; DELETE FROM auth.request_alerts; DELETE FROM bloodwins.counts WHERE at > now() - interval '2 days';
    INSERT INTO bloodwins.counts VALUES ('blood', now() - interval '1 day', 20000), ('rattle', now() - interval '1 day', 34000)`)
  await new Promise(r => github.listen(0, '127.0.0.1', r))
  await down(); await up({ GITHUB_URL: `http://127.0.0.1:${github.address().port}`, STARS_EVERY_SECONDS: '2' })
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
  check('no server errors', serverErrors().length === 0, serverErrors())
  github.close()
})
