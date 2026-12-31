// The living highway in a browser: it runs, each kind of trouble, a flooded ramp, rain and sound, riding along, the biggest sizes, the benchmark and no signal.
// BENCH=1 waits for the whole benchmark, which takes about a minute.
const { run, check, until, tap, shot, down, nap, serverErrors } = require('./harness.cjs')

run(async person => {
  const p = await person('traffic')
  await p.context().grantPermissions(process.env.BROWSER ? [] : ['clipboard-read', 'clipboard-write'])
  const flow = () => p.textContent('#flow'), said = () => p.textContent('#hint')
  const standing = async () => Number((await flow()).match(/([\d,]+) standing/)?.[1].replace(',', '') ?? NaN)
  const tool = name => p.click(`[data-tool=${name}]`)
  // Taps down the middle of the picture until something answers.
  const touch = async (what, ready, xs = [200]) => {
    for (let y = 300; y < 560; y += 12) for (const x of xs) {
      await p.mouse.click(x, y)
      await nap(180)
      if (await ready()) return check(what, true)
    }
    check(what, false, await said())
  }
  await until('gets going', async () => /^10,000 cars · [1-9]\d* km\/h/.test(await flow()), 6000)
  await until('says how fast it draws', async () => /[1-9]\d* fps/.test(await p.textContent('#speed-note')))
  await shot(p, 'highway')

  await touch('braking a car', async () => (await said()).includes('braking'))
  await until('and it stops', async () => await standing() > 0, 9000)
  await tool('stall')
  await touch('breaking one down', async () => (await said()).includes('Broken down'))
  await tool('close')
  await touch('closing a lane', async () => (await said()).includes('Lane closed'))
  await shot(p, 'highway-closed')
  await p.click('#clear')

  await p.click('#junction')
  check('goes to an interchange', /nterchange/.test(await said()), await said())
  await nap(2500)
  await tool('flood')
  await touch('flooding a ramp', async () => (await said()).includes('Everyone wants'), [60, 130, 200, 270, 340])
  await nap(4000)
  await shot(p, 'highway-flood')
  await p.click('#clear')
  await p.click('#rain')
  check('it rains', await p.getAttribute('#rain', 'aria-pressed') === 'true' && (await said()).includes('slows down'))
  await nap(2000)
  await shot(p, 'highway-rain')
  await p.click('#rain')
  await p.click('#sound')
  check('and can be heard', await p.getAttribute('#sound', 'aria-pressed') === 'true')
  await p.click('#sound')

  await p.click('#play')
  await nap(300)
  const still = await flow()
  await nap(900)
  check('paused, nothing moves', still === await flow())
  await p.click('#play')

  await tool('ride')
  await touch('riding along', () => p.isVisible('#riding'))
  await until('and knowing where they are going', async () => /^(To the (highway|ring road) at interchange \d+ · [\d.]+ k?m|On the ramp to)/.test(await p.textContent('#bound')))
  await p.click('#seat')
  check('in the seat', await p.textContent('#seat') === 'From behind')
  await nap(600)
  await shot(p, 'highway-seat')
  await p.click('#slam')
  await p.click('#out')
  check('out again', await p.isHidden('#riding'))
  await p.click('#whole')
  await nap(1500)
  await shot(p, 'highway-all')

  await p.click('#more')
  await p.selectOption('#density', 'heavy')
  await p.click('#more')
  // Jams start by themselves in heavy traffic too, but only after a couple of minutes.
  await tool('brake')
  await touch('braking in heavy traffic', async () => (await said()).includes('braking'))
  await until('and that jams', async () => await standing() > 5, 20000)
  await p.click('#find')
  check('and that can be found', (await said()).includes('standstill'), await said())
  await p.click('#more')
  for (const n of [100000, 1000000, 1000]) {
    await p.selectOption('#cars', String(n))
    await until(`${n} cars`, async () => new RegExp(`^${n.toLocaleString('en-US')} cars · [1-9]`).test(await flow()), 15000)
  }
  // Too small for a whole cloverleaf, but the ramps that fit are there.
  await p.selectOption('#cars', '3000')
  await until('3,000 cars', async () => /^3,000 cars · [1-9]/.test(await flow()), 15000)
  await p.click('#more')
  await p.click('#junction')
  check('a small highway has an interchange too', /nterchange/.test(await said()), await said())
  await p.click('#more')

  for (const [width, height] of [[320, 568], [740, 360], [1280, 800], [400, 860]]) {
    await p.setViewportSize({ width, height })
    await nap(300)
    const fits = await p.evaluate(() => [...document.querySelectorAll('#highway section button, #more, #weather button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= document.getElementById('dock').getBoundingClientRect().top && b.scrollWidth <= b.clientWidth + 1 }))
    check(`fits ${width} by ${height}`, fits)
    await shot(p, `highway-${width}`)
  }

  await p.click('#bench')
  check('says it is timing', await p.isVisible('#timing'))
  if (process.env.BENCH) {
    await until('the benchmark finishes', () => p.isVisible('#report'), 120000)
    const text = await p.textContent('#report pre')
    console.log(text)
    check('with every size', (text.match(/cars on/g) ?? []).length === 5 && !text.includes('early'))
    await p.click('#report-copy')
    await until('and copies', async () => /Copied|Select/.test(await p.textContent('#report-copy')))
    await p.click('#report-close')
  } else {
    await p.click('#timing button')
    await until('and stops when told', () => p.isHidden('#timing'), 9000)
  }

  await p.click('#more')
  await p.click('text=Small roads and junctions')
  // They are the blood-web page at /next/ (apps/traffic), which has its own suite.
  await until('the small roads are still there', async () => p.url().endsWith('/next/index.html?scene=ring-16') && await p.locator('.drawing').isVisible())
  await p.getByRole('button', { name: 'Scenes', exact: true }).click()
  await p.getByRole('link', { name: 'Living highway, in 3D' }).click()
  await until('and lead back', async () => /km\/h/.test(await flow()), 9000)
  check('nothing on the console', p.log.length === 0, p.log)
  await p.waitForLoadState('networkidle')
  await until('kept for later', () => p.evaluate(async () => !!(await navigator.serviceWorker?.ready)?.active))
  await p.reload()
  await until('again', async () => /km\/h/.test(await flow()), 9000)
  await down()
  await p.reload()
  await until('runs with no signal', async () => /km\/h/.test(await flow()), 9000)
  check('no server errors', serverErrors().length === 0, serverErrors())
}, 240000)
