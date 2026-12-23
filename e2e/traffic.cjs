// Embouteillage in a browser: a ring going round, stopping it, the dials, picking a scene, and no signal.
const { run, check, until, tree, tap, shot, ready, down, nap, serverErrors } = require('./harness.cjs')

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
// How many dots of the drawing are near a color, a few to a car.
const dots = (p, rgb) => p.evaluate(([r, g, b]) => {
  const c = document.querySelector('canvas.drawing'), all = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let n = 0
  for (let i = 0; i < all.length; i += 4) if (Math.abs(all[i] - r) + Math.abs(all[i + 1] - g) + Math.abs(all[i + 2] - b) < 24) n++
  return n
}, rgb)
const GREEN = [0x35, 0xc4, 0x6a], RED = [0xe8, 0x48, 0x3c]
const picture = p => p.evaluate(() => document.querySelector('canvas.drawing').toDataURL())
const turn = (p, name, to) => p.getByRole('slider', { name }).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input')) }, to)
const said = (p, name) => p.getByRole('slider', { name }).getAttribute('aria-valuetext')

run(async person => {
  const p = await person('traffic')
  await until('opens without signing in', has(p, 'Ring road, 16 cars', 'Pause', 'Brake a car'))
  await until('and goes', async () => { const a = await picture(p); await nap(50); return a !== await picture(p) })
  check('says what it is', /ring road/.test(await p.getAttribute('canvas.drawing', 'aria-label')))
  check('nobody to change lanes with', !(await tree(p)).includes('Force a change'))
  await until('counts laps', async () => /[1-9]\d* laps?/.test(await tree(p)), 5000)
  await shot(p, 'traffic-ring')

  await tap(p, 'Brake a car')
  await until('cars behind brake', async () => await dots(p, RED) > 100)
  await tap(p, 'Pause')
  await until('stops', has(p, 'Go'))
  const still = await picture(p)
  await nap(200)
  check('and stays put', still === await picture(p))
  await shot(p, 'traffic-wave')
  await tap(p, 'Reset')
  await until('starts again, going', has(p, '0 laps', 'Pause'))

  // Everything is in sight at once, whatever the phone.
  for (const [width, height] of [[375, 667], [400, 860], [1200, 800]]) {
    await p.setViewportSize({ width, height })
    await until(`fits ${width} by ${height}`, () => p.evaluate(() => {
      const road = document.querySelector('canvas.drawing').getBoundingClientRect(), last = [...document.querySelectorAll('.dials label')].at(-1).getBoundingClientRect(), bar = document.getElementById('dock').getBoundingClientRect()
      return road.height >= 240 && last.top >= road.bottom && last.bottom <= bar.top && road.width === innerWidth
    }))
    await shot(p, `traffic-${width}`)
  }
  await p.setViewportSize({ width: 400, height: 860 })

  await turn(p, 'Cars', 60)
  await until('more cars join', async () => await said(p, 'Cars') === '24')
  await turn(p, 'Speed limit', 80)
  await until('faster', async () => await said(p, 'Speed limit') === '80 km/h')

  await tap(p, 'Scenes')
  await p.click('#form >> text=2 lanes, standing waves')
  await until('another scene', has(p, '2 lanes, standing waves', 'Force a change'))
  check('in the address', p.url().includes('scene=lanes-waves'))
  check('with its own number of cars', await said(p, 'Cars') === '34')
  check('driving as before', await said(p, 'Speed limit') === '80 km/h')
  await turn(p, 'Whims', 100)
  await until('whims by the hour', async () => await said(p, 'Whims') === '120/hour')
  await turn(p, 'Cars', 20)
  await until('cars leave', async () => Number(await said(p, 'Cars')) < 20)
  await until('someone signals', async () => await dots(p, [0xff, 0xc2, 0x33]) > 10, 6000)
  await shot(p, 'traffic-lanes')

  await tap(p, 'Scenes')
  await p.click('#form >> text=Street, stopped car')
  await until('a street', has(p, 'Street, stopped car', 'got through'))
  check('says so', /street/.test(await p.getAttribute('canvas.drawing', 'aria-label')))
  check('no lanes to change to', !(await tree(p)).includes('Force a change'))
  check('as often as the scene has it', await said(p, 'A car every') === '3.0 s')
  await turn(p, 'A car every', 1.2)
  await until('more often', async () => await said(p, 'A car every') === '1.2 s')
  await until('they brake', async () => await dots(p, RED) > 100)
  await shot(p, 'traffic-street')

  await tap(p, 'Scenes')
  await p.click('#form >> text=2 lanes, standing waves')
  await until('back to two lanes', has(p, 'Force a change'))
  check('with its own cars again', await said(p, 'Cars') === '34')

  await ready(p)
  await p.waitForLoadState('networkidle')
  check('nothing on the console', p.log.length === 0, p.log)
  await down()
  await p.reload()
  await until('opens with no server, at the same scene', has(p, '2 lanes, standing waves'))
  await until('and goes', async () => { const a = await picture(p); await nap(50); return a !== await picture(p) })
  check('no server errors', serverErrors().length === 0, serverErrors())
})
