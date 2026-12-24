// A page doesn't stay empty: emptied or squeezed, it draws itself again, and when it can't draw at all it opens itself again.
const { run, sql, nap, check, until, tree, serverErrors } = require('./harness.cjs')
const text = s => `Step ${s} says stir${s === 2 ? ' for 5 minutes' : ''}`
run(async person => {
  sql(`INSERT INTO feasts.recipes (id,title,servings,ingredients,steps,tags,created_by,updated_by) VALUES ('soup','Plain soup',2,'[{"id":"a","name":"water"}]','${JSON.stringify([1, 2, 3].map(n => ({ id: `s${n}`, text: text(n), uses: [] })))}','{}','a@example.com','a@example.com') ON CONFLICT DO NOTHING`)
  const p = await person('feasts.family', 'admin@example.com')
  await p.setViewportSize({ width: 1180, height: 820 })
  await p.addInitScript(() => {
    globalThis.asked = 0
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => { globalThis.asked++; return null } } })
  })
  const at = n => until(`step ${n} is there`, async () => (await tree(p)).includes(text(n)))
  // The buttons are there for a screen reader even when nothing is drawn, so look at the canvases too.
  const drawn = () => p.evaluate(() => {
    const c = document.getElementById('labels'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++
    return n > 2000 && document.querySelectorAll('#access *').length > 2
  })
  const said = stage => until(`the log says ${stage}`, () => serverErrors().some(l => l.includes(`browser:${stage}`) && l.includes('feasts, 1180x820')))
  await p.goto(p.site + '/?show=cook&recipe=soup')
  await until('cook mode', async () => (await tree(p)).includes('water'))
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('ArrowRight')
  await at(2)

  // Safari's WebGPU blanked the words wherever a strip lay on the page, and no other browser does, so none is asked for it.
  check('drawn without WebGPU', await p.evaluate(() => globalThis.asked) === 0)
  await p.keyboard.press('ArrowRight')
  await at(3)
  await until('the timer it left is offered', async () => (await tree(p)).includes('Start 5 min'))
  check('words under the strip', await drawn())
  await p.keyboard.press('ArrowLeft')
  await at(2)

  // Nothing fails here, and the page still has to come back.
  if (!process.env.BROWSER) {
    const cdp = await p.context().newCDPSession(p), size = () => p.evaluate(() => [visualViewport.scale, document.getElementById('surface').clientHeight])
    const [, before] = await size()
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
    await until('zoomed in', async () => (await size())[0] === 2)
    await until('at the same size', async () => (await size())[1] === before)
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
    await until('and out', async () => (await size())[0] === 1)
  }
  const quiet = () => serverErrors().filter(l => l.includes('browser:page-blank')).length
  check('a page that is fine is left alone', quiet() === 0, serverErrors())
  await nap(700) // until the step has slid in, as sliding draws it again anyway
  await p.evaluate(() => { globalThis.stayed = true; const c = document.getElementById('labels'); c.getContext('2d').clearRect(0, 0, 9999, 9999) })
  await until('an emptied page is drawn again', drawn, 4000)
  await said('page-blank')
  await nap(700) // until it has seen that it's well again
  await p.evaluate(() => { document.body.style.height = '90px' })
  await until('a squeezed one opens out', () => p.evaluate(() => document.getElementById('surface').clientHeight > 600), 4000)
  check('without opening again', await p.evaluate(() => globalThis.stayed && document.getElementById('error').hidden))

  const breakIt = () => p.evaluate(() => { globalThis.stayed = true; CanvasRenderingContext2D.prototype.fillText = () => { throw Error('no ink') } })
  await breakIt()
  await p.keyboard.press('ArrowRight')
  await said('page-broken')
  await until('opened again', () => p.evaluate(() => !globalThis.stayed))
  await until('drawn again', drawn)
  check('still cooking', (await tree(p)).includes('stir'), await tree(p))

  await breakIt()
  await p.keyboard.press('ArrowLeft')
  await until('the second time, it says so', () => p.isVisible('#error >> text=Open it again'))
  await p.click('#error >> text=Open it again')
  await until('and opens when pressed', drawn)
})
