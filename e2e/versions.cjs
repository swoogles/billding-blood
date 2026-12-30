// An app with a new version at /next/ (BLOOD_WEB_PLAN.md) has a way there from its canvas page, and the new one a way back, each
// keeping what's after the ?. An app with no new version shows neither. Run after ./build.sh, which puts the new versions in web/dist.
const { run, check, until, shot } = require('./harness.cjs')

const link = p => p.evaluate(() => { const a = document.getElementById('version'); return a && !a.hidden ? a.textContent.trim() : '' })

run(async person => {
  const school = await person('school.family', 'admin@example.com')
  await until('the canvas School offers the new version', async () => await link(school) === 'New version')
  await shot(school, 'versions-canvas')
  // Where a page is goes along, as an open plan does in Hali.
  await school.evaluate(() => history.replaceState(null, '', '/?at=here'))
  await Promise.all([school.waitForURL(/\/next\/index\.html\?at=here$/), school.click('#version')])
  check('which opens, keeping the address\'s query', true)
  await until('and offers the current one back', async () => await link(school) === 'Current version')
  await shot(school, 'versions-next')
  await Promise.all([school.waitForURL(u => new URL(u).pathname === '/'), school.click('#version')])
  await until('which goes back', async () => await link(school) === 'New version')

  const traffic = await person('traffic', '', '/?scene=ring')
  await until('the page is up', () => traffic.evaluate(() => !!document.getElementById('apps')))
  await new Promise(r => setTimeout(r, 1000))
  check('an app with no new version shows no link', await link(traffic) === '')
})
