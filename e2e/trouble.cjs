// A page doesn't stay empty: emptied or squeezed, it draws itself again, and when it can't draw at all it opens itself again.
const { run, sql, nap, check, until, tree, shot, pushes, pushAt, serverErrors, PORT } = require('./harness.cjs')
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
  sql('DELETE FROM auth.breakages; DELETE FROM auth.access_requests; DELETE FROM auth.request_alerts')
  const api = p.context().request, send = (who, stage) => who.post(p.site + '/api/trouble', { data: { stage, detail: 'x', size: '1x1' } })
  check('told at /mine', (await api.post(p.site + '/api/alerts', { data: { endpoint: pushAt('/mine'), on: true } })).status() === 204)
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
  // An admin is told once a day of each thing, however often it happens, and not of what a stranger sends or only the log is for.
  const kept = () => sql('SELECT stage FROM auth.breakages ORDER BY stage')
  await until('kept', () => kept() === 'page-blank\npage-broken')
  check('some more than once', Number(sql('SELECT max(times) FROM auth.breakages')) > 1)
  check('told of each once', pushes.length === 2 && pushes.every(x => x.path === '/mine' && x.genuine), pushes)
  const news = async () => (await (await api.get(p.site + '/api/alerts')).json()).title
  check('says what broke', await news() === 'A page stopped working in Family Feasts', await news())
  const stranger = await p.context().browser().newContext()
  await send(stranger.request, 'timer-sound')
  await send(api, 'something-else')
  check('nothing more kept', kept() === 'page-blank\npage-broken', kept())
  check('nor told to a stranger', (await stranger.request.get(p.site + '/api/alerts')).status() === 401)
  sql(`UPDATE auth.breakages SET told_at = now() - interval '25 hours', times = 2 WHERE stage = 'page-blank'`)
  await send(api, 'page-blank')
  check('told again the next day', pushes.length === 3, pushes)
  await p.goto(`http://auth.localhost:${PORT}/admin`)
  const page = await p.innerText('body')
  check('and the admin page has it', page.includes('A page went blank in Family Feasts') && page.includes('3 times, last just now'), page)
  await shot(p, 'what-broke')
  sql(`INSERT INTO auth.access_requests (email, app) VALUES ('new@example.com', 'list')`)
  check('then of someone asking', await news() === 'Someone is asking to get in')
})
