// An app with a new version at /next/ (BLOOD_WEB_PLAN.md) has a way there from its canvas page, and the new one a way back, each
// keeping what's after the ?. An app with no new version shows neither. Run after ./build.sh, which puts the new versions in web/dist.
const { run, check, until, shot } = require('./harness.cjs')

const link = p => p.evaluate(() => { const a = document.getElementById('version'); return a && !a.hidden ? a.textContent.trim() : '' })

run(async person => {
  // One not yet switched (tools/switched.mjs), whose canvas page is still at /.
  const help = await person('dance', 'admin@example.com')
  await until('the canvas Dance offers the new version', async () => await link(help) === 'New version')
  await shot(help, 'versions-canvas')
  // Where a page is goes along, as an open plan does in Hali.
  await help.evaluate(() => history.replaceState(null, '', '/?at=here'))
  await Promise.all([help.waitForURL(/\/next\/index\.html\?at=here$/), help.click('#version')])
  check('which opens, keeping the address\'s query', true)
  await until('and offers the current one back', async () => await link(help) === 'Current version')
  await shot(help, 'versions-next')
  await Promise.all([help.waitForURL(u => new URL(u).pathname === '/'), help.click('#version')])
  await until('which goes back', async () => await link(help) === 'New version')

  const physics = await person('physics', '')
  await until('the page is up', () => physics.evaluate(() => !!document.getElementById('apps')))
  await new Promise(r => setTimeout(r, 1000))
  check('an app with no new version shows no link', await link(physics) === '')
})
