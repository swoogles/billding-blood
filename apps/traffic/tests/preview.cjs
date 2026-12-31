// The blood-web Embouteillage small roads (BLOOD_WEB_PLAN.md, Traffic), the only scenes page, beside the 3D highway at /: a ring going
// round, braking, stopping, the dials, scenes in the address with their own cars, lanes to change between, roads that cross, then no
// signal, less motion, an old canvas address of a scene coming here, and the highway, neither offering another version.
//   node apps/traffic/build.mjs && PLAYWRIGHT=… node apps/traffic/tests/preview.cjs     (BROWSER=webkit)
const { HOME, has, press } = require('../../../e2e/next.cjs')('traffic')
const { run, check, until, down, up, nap, shot, serverErrors } = require('../../../e2e/harness.cjs')

const cars = p => p.evaluate(() => [...document.querySelectorAll('.layer:last-child rect')].map(r => r.getAttribute('transform')).join('|'))
const count = (p, ink) => p.locator(`rect.${ink}`).count()
const slider = (p, name) => p.getByRole('slider', { name })
const turn = (p, name, to) => slider(p, name).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, String(to))

run(async person => {
  const p = await person('traffic', '', `${HOME}?scene=ring-16`)
  await until('opens without signing in', has(p, 'Ring road, 16 cars', 'Pause', 'Brake a car'))
  check('says what it is', /ring road/.test(await p.locator('.drawing').getAttribute('aria-label')))
  check('a car for each, with its windscreen', await count(p, 'glass') === 16)
  await until('and goes', async () => { const a = await cars(p); await nap(120); return a !== await cars(p) })
  check('nobody to change lanes with', !await p.getByRole('button', { name: 'Force a change' }).count())
  await until('counts laps', async () => /[1-9]\d* laps?/.test(await p.locator('.readings').textContent()), 8000)
  await shot(p, 'traffic-next-ring')

  await press(p, 'Brake a car')
  await until('cars behind brake', async () => await count(p, 'braking') > 0)
  await press(p, 'Pause')
  await until('stops', has(p, 'Go'))
  const still = await cars(p)
  await nap(300)
  check('and stays put', still === await cars(p))
  await press(p, 'Reset')
  await until('starts again, going', async () => (await has(p, 'Pause')()) && /^0 laps/.test(await p.locator('.readings').textContent()))

  // The dials, which a scene keeps.
  await turn(p, 'Speed limit', 70)
  await until('the speed limit turns', async () => await slider(p, 'Speed limit').getAttribute('aria-valuetext') === '70 km/h')
  // The dial is cars to a kilometre of lane, and says how many that makes.
  await turn(p, 'Cars', 60)
  await until('and the number of cars', async () => { const n = await count(p, 'glass'); return n > 16 && await slider(p, 'Cars').getAttribute('aria-valuetext') === String(n) })

  // Scenes: in the address, kept by Back, and the highway one tap away.
  await press(p, 'Scenes')
  await until('the scenes', has(p, 'Living highway, in 3D', '2 lanes, standing waves'))
  check('the highway is at /', await p.getByRole('link', { name: 'Living highway, in 3D' }).getAttribute('href') === '/')
  await p.getByRole('link', { name: '2 lanes, standing waves' }).click()
  await until('another scene', has(p, '2 lanes, standing waves', 'Force a change', 'Eagerness', 'Politeness', 'Whims'))
  check('in the address', p.url().endsWith(`${HOME}?scene=lanes-waves`))
  check('keeping the speed limit', await slider(p, 'Speed limit').getAttribute('aria-valuetext') === '70 km/h')
  check('with its own number of cars', await slider(p, 'Cars').getAttribute('aria-valuetext') === '34')
  await press(p, 'Force a change')
  await until('someone signals and changes lanes', async () => await count(p, 'signal') > 0, 8000)
  await p.goBack()
  await until('Back is the ring again', has(p, 'Ring road, 16 cars'))
  await p.goto(`${p.site}${HOME}?scene=street`)
  await until('a street counts who got through', async () => (await has(p, 'Street, steady traffic', 'A car every')()) && /got through/.test(await p.locator('.readings').textContent()), 8000)
  await p.goto(`${p.site}${HOME}?scene=four-way`)
  await until('roads that cross give way, and go', async () => (await has(p, 'Four-way stop')()) && /got through/.test(await p.locator('.readings').textContent()) && !await p.getByRole('button', { name: 'Force a change' }).count())
  await until('and its cars move', async () => { const a = await cars(p); await nap(120); return a !== await cars(p) })

  // Everything is on the device: with the server gone it still opens, at any scene.
  await until('the worker is in charge', () => p.evaluate(() => !!navigator.serviceWorker.controller))
  await down()
  await p.goto(`${p.site}${HOME}?scene=ring-22`)
  await until('opens with no signal', async () => (await has(p, 'Ring road, 22 cars')()) && await count(p, 'glass') === 22)
  await up()

  // Someone who'd rather things kept still starts it themselves.
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.reload()
  await until('less motion: it waits', has(p, 'Ring road, 22 cars', 'Go'))
  const waiting = await cars(p)
  await nap(300)
  check('and nothing moves', waiting === await cars(p))
  await p.emulateMedia({ reducedMotion: 'no-preference' })

  check('offers no other version', !await p.locator('#version').count())
  // The canvas page drew the scenes at /?scene=…: an old link to one comes here.
  await p.goto(`${p.site}/?scene=lanes-waves`)
  await until('an old address of a scene comes here', async () => p.url().endsWith(`${HOME}?scene=lanes-waves`) && await has(p, '2 lanes, standing waves')())
  await p.goto(`${p.site}/`)
  await until('the highway, with its bar', () => p.evaluate(() => !!document.querySelector('#highway') && document.getElementById('account').childElementCount > 0))
  await shot(p, 'traffic-highway')
  check('offers no new version', !await p.locator('#version').count())
  check('and its small roads are here', await p.locator('a', { hasText: 'Small roads and junctions' }).getAttribute('href') === `${HOME}?scene=ring-16`)
  check('no server errors', serverErrors().length === 0, serverErrors())
})
