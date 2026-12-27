// CB Buses in a browser: planning a trip, the timetable, going back, saving, a link to it, where someone is, and no signal.
const { run, down, check, until, tree, tap, shot, ready, serverErrors } = require('./harness.cjs')

const has = (p, ...words) => async () => {
  const t = await tree(p) + await p.locator('.ride').evaluateAll(cards => cards.map(card =>
    [card.getAttribute('aria-label'), card.querySelector('aside').innerText.replace(/\s+/g,' '),
      ...Array.from(card.querySelectorAll('button:not([hidden])'), b => b.getAttribute('aria-label'))].join('\n')).join('\n'))
  return words.every(w => t.includes(w))
}

// There's no button to clear a trip: swiping each ride away does it.
const clear = async q => {
  while (await q.locator('#native .ride').count()) {
    const n = await q.locator('#native .ride').count()
    await q.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)))
    const { x, y, width } = await q.locator('.ride-head').first().boundingBox()
    await q.mouse.move(x+width/2, y+40)
    await q.mouse.down()
    await q.mouse.move(x+width/2-140, y+40, {steps:6})
    await q.mouse.up()
    await until('a swipe takes a ride away', async () => await q.locator('#native .ride').count() < n)
  }
}

run(async person => {
  const p = await person('bus')
  const undo = () => p.locator('#undo button').first().click()
  // 8:00 in the morning there, wherever this runs.
  const clock = async (q, iso) => { await q.clock.install({ time: new Date(iso) }); await q.reload() }
  await clock(p, '2026-12-23T15:00:00Z')
  await until('opens without signing in', has(p, 'Where from?', 'Mountaineer Square', 'Along the valley'))
  await shot(p, 'bus-pick')
  await p.fill('#add input', 'walmart')
  await until('finds a landmark', async () => { const t = await tree(p); return t.includes('Spencer & Highway 135') && !t.includes('Almont') })
  await p.fill('#add input', '')
  await until('and all again', has(p, 'Almont'))

  await p.context().grantPermissions(['geolocation'])
  await p.context().setGeolocation({ latitude: 38.5554, longitude: -106.9247, accuracy: 10 })
  await p.locator('#actions button', {hasText:'Nearest to me'}).click()
  await until('starts where they are', has(p, 'Where to?', 'From Rec Center', 'Rec Center is nearest'))
  check('the start is at the bottom, with Cancel beside it', (await p.locator('#actions button').allInnerTexts()).join('|') === 'From Rec Center|Cancel')
  await p.locator('#actions button', {hasText:'Cancel'}).click()
  await until('Cancel lets go of the start', has(p, 'Where from?', 'Nearest to me'))
  await p.locator('#actions button', {hasText:'Nearest to me'}).click()
  await until('and it can start there again', has(p, 'Where to?', 'From Rec Center'))
  await tap(p, 'Mountaineer Square')
  await until('the next bus', has(p, 'Rec Center → Mountaineer Square', '8:26 AM → 9:32 AM', 'In 26 min'))
  await shot(p, 'bus-trip')
  const change = p.getByRole('button',{name:/Change ride/}).first()
  const wheel = p.getByRole('spinbutton').first()
  check('starts with just one paired time control', await change.count() === 1 && !await wheel.count())
  const timesBox = await change.boundingBox()
  const stopBox = await p.locator('.ride-stops b').first().boundingBox()
  check('the time control sits to the right of the stops', timesBox.x >= stopBox.x + stopBox.width)
  await change.click()
  check('the time pair gives way to the wheel', !await change.count())
  await wheel.evaluate(el => el.scrollBy(0, 44))
  await until('a later one', has(p, '8:41 AM → 9:47 AM'))
  await undo()
  await until('and back', has(p, '8:26 AM → 9:32 AM'))
  await change.click()
  await wheel.getByText('8:41 AM → 9:47 AM').click()
  await until('tap a neighboring time', has(p, '8:41 AM → 9:47 AM'))
  await change.waitFor()
  await undo()
  await tap(p, 'Go back to Rec Center')
  await until('the way home', has(p, 'Mountaineer Square → Rec Center', '9:45 AM → 10:31 AM', '13 min wait'))
  const waitBox = await p.locator('.ride aside:visible b').boundingBox()
  check('waits align with both times on the right', waitBox.x === timesBox.x && waitBox.width === timesBox.width)
  await change.click()
  await wheel.press('ArrowDown')
  await until('the first wheel updates the connection', has(p, '8:41 AM → 9:47 AM', 'Leaves before you arrive'))
  await undo()
  await until('wheel undo restores the connection', has(p, '13 min wait'))
  await change.click()
  await wheel.press('ArrowDown')
  await until('scroll a ride', has(p, '8:41 AM → 9:47 AM'))
  await p.locator('.ride aside:visible').click()
  await wheel.waitFor({state:'hidden'})
  await undo()
  await change.click()
  await shot(p, 'bus-times')
  await wheel.evaluate(el => el.scrollBy(0, 3*44))
  await until("says when the next one can't be made", has(p, '9:11 AM → 10:17 AM', 'Leaves before you arrive'))
  await shot(p, 'bus-missed')
  await undo()

  // As text to paste in a message, and as a link.
  await p.evaluate(() => { window.shared = []; navigator.share = async it => { window.shared.push(it) } })
  await tap(p, 'Share as text')
  await until('shares the trip as text', async () => (await p.evaluate(() => window.shared[0]))?.text === '8:26 AM  Rec Center\n9:32 AM  Mountaineer Square\n\n9:45 AM  Mountaineer Square\n10:31 AM  Rec Center')
  check('and nothing else', await p.evaluate(() => Object.keys(window.shared[0]).join()) === 'text')
  await tap(p, 'Share link')
  await until('or as a link', async () => /trip=18\.1\.506_1\.18\.585/.test((await p.evaluate(() => window.shared[1]))?.url))
  await p.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }) })
  await p.context().grantPermissions(['geolocation', 'clipboard-read', 'clipboard-write'])
  await tap(p, 'Share as text')
  await until('or copies it', async () => (await p.evaluate(() => navigator.clipboard.readText())).startsWith('8:26 AM  Rec Center\n'))
  await shot(p, 'bus-share')

  check('nothing to save or clear it with', !(await tree(p)).includes('Save trip') && !(await tree(p)).includes('Clear trip'))
  const link = p.url()
  check('the trip is in the address', /trip=18\.1\.506_1\.18\.585/.test(link), link)
  await clear(p)
  await until('Undo stays available on the stop picker', async () => await p.isVisible('#undo') && (await p.innerText('#undo')).includes('Trip cleared'))
  await undo()
  await until('the last ride swiped away comes back', has(p, '9:45 AM → 10:31 AM'))

  const other = await person('bus')
  await clock(other, '2026-12-23T19:00:00Z')
  await other.goto(link)
  await until('the link opens it for someone else', has(other, '8:26 AM → 9:32 AM', 'Gone'))
  await tap(other, 'Leave now')
  await until('and it can start now', has(other, '12:06 PM → 1:12 PM', '1:25 PM → 2:11 PM'))
  await other.goto(link.replace('18.1.506', '18.1.507'))
  await until("says when a trip isn't in the timetable", has(other, "isn't in this winter's timetable"))

  // Putting rides in another order: the ones after it move to the buses that follow, and when nothing fits the trip stays.
  const mover = await person('bus')
  await clock(mover, '2026-12-23T15:00:00Z')
  await mover.goto(mover.site + '/?trip=18.1.506_1.18.585')
  await until('two rides to put in order', has(mover, '8:26 AM → 9:32 AM', '9:45 AM → 10:31 AM', 'Swap with the ride before'))
  await mover.getByRole('button',{name:'Swap with the ride before'}).click()
  await until('the second ride waits for the first', has(mover, 'Mountaineer Square → Rec Center', '8:10 AM → 8:56 AM', '9:11 AM → 10:17 AM'))
  check('and the address has the new order', /trip=1\.18\.490_18\.1\.551/.test(mover.url()), mover.url())
  await mover.getByRole('button',{name:'Swap with the ride before'}).click()
  await until('and back', has(mover, '8:26 AM → 9:32 AM', '9:45 AM → 10:31 AM'))
  await mover.locator('#undo button').first().click()
  await until('undo puts the first order back', has(mover, '8:10 AM → 8:56 AM', '9:11 AM → 10:17 AM'))
  const touch = await mover.context().newCDPSession(mover).catch(() => null)
  async function drag(x,y,dx,dy) {
    if (!touch) {
      await mover.mouse.move(x,y)
      await mover.mouse.down()
      await mover.mouse.move(x+dx,y+dy,{steps:6})
      await mover.mouse.up()
      return
    }
    for (let n=0;n<=11;n++) {
      const type = n === 0 ? 'touchStart' : n === 11 ? 'touchEnd' : 'touchMove'
      await touch.send('Input.dispatchTouchEvent',{type,touchPoints:n === 11 ? [] : [{x:x+dx*n/10,y:y+dy*n/10}]})
    }
  }
  for (const direction of [-1,1]) {
    if (direction === 1) await mover.locator('.ride-pair').first().click()
    await mover.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)))
    const { x, y, width } = await mover.locator('.ride-head').first().boundingBox()
    await drag(x+width/2,y+(direction === 1 ? 220 : 70),direction*125,0)
    await until('swipe removes only that ride', async () => await mover.locator('#native .ride').count() === 1 && mover.url().endsWith('trip=18.1.551'))
    if (direction === -1) check('the swiped ride leaves while the next slides up', await mover.evaluate(() =>
      document.querySelector('body > .ride[aria-hidden]') !== null || document.getAnimations().length > 0))
    await mover.locator('#undo button').first().click()
    await until('undo brings both rides back', async () => await mover.locator('#native .ride').count() === 2)
  }
  if (touch) {
    await mover.setViewportSize({width:351,height:600})
    await mover.locator('.ride-pair').first().click()
    const picker = mover.getByRole('spinbutton')
    const box = await picker.boundingBox()
    await drag(180,box.y+70,0,-56)
    await until('touch scroll changes the selected ride',async () => !mover.url().includes('trip=1.18.490_'))
    await picker.press('Escape')
    const pair = mover.locator('.ride-pair').first()
    const before = await pair.boundingBox()
    await drag(before.x+48,before.y+60,0,-80)
    await until('touch over the time pair scrolls the trip',async () => (await pair.boundingBox()).y < before.y-30 && !await picker.count())
    await pair.click()
    await until('the wheel opens again',async () => await picker.count() === 1)
    await mover.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)))
    const depart = await mover.locator('.editing .ride-stops div small').first().boundingBox()
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:depart.x+depart.width/2,y:depart.y+depart.height/2}]})
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await until('a tap where the times were closes the wheel',async () => !await picker.count())
    await mover.waitForTimeout(500)
    check('and it stays closed',!await picker.count())
    await mover.setViewportSize({width:400,height:860})
  }
  // At 10 at night the last bus up the valley can't follow the next one down, so those two stay as they are.
  await clock(mover, '2026-12-24T05:00:00Z')
  await mover.goto(mover.site + '/?trip=18.1.1331_1.18.1410')
  await until('the last buses', has(mover, '10:11 PM → 11:17 PM', '11:30 PM → 12:16 AM'))
  await mover.getByRole('button',{name:'Swap with the ride before'}).click()
  await until('says when nothing fits', has(mover, 'No bus fits that order', '10:11 PM → 11:17 PM', '11:30 PM → 12:16 AM'))

  // What the Scala CB Buses kept in this origin's storage, as its own code wrote it.
  const scala = {
    'savedplans:index': '["0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a001","0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002","0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a003"]',
    'savedplan:0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a001': '{"id":"0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a001","name":"Ski day","plan":{"l":[{"r":1,"s":{"l":18,"t":506},"e":{"l":1,"t":572},"id":5183748291746283910},{"r":0,"s":{"l":1,"t":585},"e":{"l":18,"t":631},"id":-4021938475610293847}]}}',
    'savedplan:0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002': '{"id":"0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002","plan":{"l":[{"r":0,"s":{"l":1,"t":1410},"e":{"l":18,"t":16},"id":77}]}}',
    'savedplan:0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a003': '{"id":"0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a003","name":"Old season","plan":{"l":[{"r":1,"s":{"l":18,"t":507},"e":{"l":1,"t":573},"id":3}]}}',
    'draft:v1': '{"plan":{"l":[{"r":0,"s":{"l":0,"t":408},"e":{"l":18,"t":446},"id":12}]},"savedPlanId":"0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002","date":"2026-12-24"}',
    'current:savedplanid': '0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002',
  }
  const seed = (q, more) => q.evaluate(all => { for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v) }, { ...scala, ...more })
  const kept = (q, key) => q.evaluate(k => localStorage.getItem('bus.kept.' + k), key)

  const fresh = await person('bus')
  await clock(fresh, '2026-12-23T15:00:00Z')
  await seed(fresh, {})
  await fresh.reload()
  await until("the trip it was making is here, as the 4-way's bus", has(fresh, '4-way → Rec Center', '6:48 AM → 7:26 AM'))
  check('and marked as done', await kept(fresh, 'scala-done') === '1')
  check('and its saved trips are on this device, without the one the timetable no longer has', (await kept(fresh, 'saved')) === JSON.stringify([{ name: 'Ski day', trip: '18.1.506_1.18.585' }, { name: 'Untitled Trip', trip: '1.18.1410' }]), await kept(fresh, 'saved'))
  await clear(fresh)
  await until('they can be opened', has(fresh, 'Ski day', 'Untitled Trip'))
  check('and the old one is left alone', (await fresh.evaluate(() => localStorage.getItem('savedplans:index'))).includes('a003'))
  await tap(fresh, 'Untitled Trip')
  await until('the one after midnight', has(fresh, 'Mountaineer Square → Rec Center', '11:30 PM → 12:16 AM'))
  await fresh.reload()
  await until('opening again brings nothing twice', has(fresh, '11:30 PM → 12:16 AM'))
  await clear(fresh)
  await until('the same two', async () => { const t = await tree(fresh); return t.split('Ski day').length === 2 && t.split('Untitled Trip').length === 2 })

  // A trip and a saved trip here stay as they are.
  const mine = await person('bus')
  await clock(mine, '2026-12-23T15:00:00Z')
  await seed(mine, { 'bus.kept.trip': '18.1.506', 'bus.kept.saved': JSON.stringify([{ name: 'Ski day', trip: '18.1.536' }]) })
  await mine.reload()
  await until('the trip here is kept', has(mine, 'Rec Center → Mountaineer Square', '8:26 AM → 9:32 AM'))
  await until('and what came over is after it, under another name', async () => (await kept(mine, 'saved')) === JSON.stringify([{ name: 'Ski day', trip: '18.1.536' }, { name: 'Ski day 2', trip: '18.1.506_1.18.585' }, { name: 'Untitled Trip', trip: '1.18.1410' }]))
  check('the trip kept is as it was', await kept(mine, 'trip') === '18.1.506', await kept(mine, 'trip'))

  // Links from the Scala version.
  const dayUrl = 'eyJsIjpbeyJyIjoxLCJzIjp7ImwiOjE4LCJ0Ijo1MDZ9LCJlIjp7ImwiOjEsInQiOjU3Mn0sImlkIjo1MTgzNzQ4MjkxNzQ2MjgzOTEwfSx7InIiOjAsInMiOnsibCI6MSwidCI6NTg1fSwiZSI6eyJsIjoxOCwidCI6NjMxfSwiaWQiOi00MDIxOTM4NDc1NjEwMjkzODQ3fV19'
  const extraUrl = 'eyJsIjpbeyJyIjoxLCJzIjp7ImwiOjE4LCJ0Ijo1MDZ9LCJlIjp7ImwiOjEsInQiOjU3Mn0sImlkIjo5fSx7InIiOjEsInMiOnsibCI6MTgsInQiOjUzNn0sImUiOnsibCI6NiwidCI6NTQ0fSwiaWQiOjEwfV19'
  const goneUrl = 'eyJsIjpbeyJyIjoxLCJzIjp7ImwiOjE4LCJ0Ijo1MDd9LCJlIjp7ImwiOjEsInQiOjU3M30sImlkIjozfV19'
  const linked = await person('bus')
  await clock(linked, '2026-12-23T15:00:00Z')
  await linked.goto(`${linked.site}/?plan=${dayUrl}`)
  await until("a link from Scala opens its trip", has(linked, 'Rec Center → Mountaineer Square', '8:26 AM → 9:32 AM', '9:45 AM → 10:31 AM'))
  check("and the address is this app's", /trip=18\.1\.506_1\.18\.585/.test(linked.url()) && !linked.url().includes('plan='), linked.url())
  await linked.evaluate(k => localStorage.setItem(k, '18.1.506'), 'bus.kept.trip')
  await linked.goto(`${linked.site}/?plan=${extraUrl}&add=1`)
  await until('with add=1 it goes after the trip kept, once', has(linked, '8:26 AM → 9:32 AM', '8:56 AM → 9:04 AM', 'Rec Center → Safeway'))
  check('in the address too', /trip=18\.1\.506_18\.6\.536/.test(linked.url()), linked.url())
  await linked.goto(`${linked.site}/?plan=${dayUrl}&add=1`)
  await until('and a trip it already has is not added again', has(linked, '8:26 AM → 9:32 AM', '9:45 AM → 10:31 AM'))
  check('so it is the same', /trip=18\.1\.506_18\.6\.536_1\.18\.585/.test(linked.url()), linked.url())
  await linked.goto(`${linked.site}/?plan=${goneUrl}`)
  await until("a link to a bus that's gone says so", has(linked, "isn't a trip in this winter's timetable"))
  check('and the trip kept is not lost', await kept(linked, 'trip') === '18.1.506_18.6.536_1.18.585', await kept(linked, 'trip'))

  await ready(p)
  await p.reload()
  await until('kept for no signal', () => p.evaluate(() => !!navigator.serviceWorker.controller))
  await down()
  await p.goto(p.site + '/')
  await until('the trip is there with no signal', has(p, '9:45 AM → 10:31 AM', 'Mountaineer Square → Rec Center'))
  check('no errors', serverErrors().length === 0, serverErrors())
})
