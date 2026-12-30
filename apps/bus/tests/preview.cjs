// The blood-web CB Buses (BLOOD_WEB_PLAN.md, Bus), served by the real server beside the canvas page: every promise of e2e/bus.cjs (the
// timetable, going back, the times, sharing, Undo, links, the order of rides, swiping one away, what the Scala version kept), then the
// trips being the canvas page's own, surviving a reload, and the whole app working with the server stopped after one visit.
//   node apps/bus/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/bus/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, words, press } = require('../../../e2e/next.cjs')('bus')
const { run, down, check, until, tree, shot, ready, serverErrors } = require('../../../e2e/harness.cjs')
const WEBKIT = process.env.BROWSER === 'webkit'

// What the page says, as a person and a screen reader have it: its words, each ride's name and the time picked for it.
const said = p => p.evaluate(() => [document.body.innerText, ...Array.from(document.querySelectorAll('article[aria-label]'), a => a.getAttribute('aria-label')),
  ...Array.from(document.querySelectorAll('select'), s => s.selectedOptions[0]?.text ?? '')].join('\n'))
const has = (p, ...w) => async () => { const t = await said(p); return w.every(x => t.includes(x)) }
const rides = p => p.locator('li.ride').count()
const trip = p => new URL(p.url()).searchParams.get('trip')

// Slides ride `n` sideways by `dx`, with a mouse, or a finger where Chromium can be given one.
async function slide(p, n, dx, finger) {
  const { x, y, width } = await p.locator('li.ride article').nth(n).boundingBox()
  const [sx, sy] = [x + width / 2 - 40, y + 30]
  if (finger) {
    const touch = await p.context().newCDPSession(p)
    for (let i = 0; i <= 11; i++) await touch.send('Input.dispatchTouchEvent', { type: i === 0 ? 'touchStart' : i === 11 ? 'touchEnd' : 'touchMove', touchPoints: i === 11 ? [] : [{ x: sx + dx * i / 10, y: sy }] })
    return
  }
  await p.mouse.move(sx, sy)
  await p.mouse.down()
  await p.mouse.move(sx + dx, sy + 4, { steps: 8 })
  await p.mouse.up()
}
// There's no button to clear a trip: swiping each ride away does it.
async function clear(p) {
  while (await rides(p)) {
    const n = await rides(p)
    await slide(p, 0, -140)
    await until('a swipe takes a ride away', async () => await rides(p) < n)
  }
}

run(async person => {
  // Reloading while the page is still loading its modules is a page error in WebKit, so each waits for the page first.
  const settled = q => q.locator('#bus main').waitFor()
  const reload = async q => { await settled(q); await q.reload(); await settled(q) }
  const clock = async (q, iso) => { await q.clock.install({ time: new Date(iso) }); await reload(q) }
  const p = await person('bus', '', HOME)
  // 8:00 in the morning there, wherever this runs.
  await clock(p, '2026-12-23T15:00:00Z')
  await until('opens without signing in', has(p, 'Where from?', 'Mountaineer Square', 'Along the valley'))
  check('a heading, and a heading for each town', await p.getByRole('heading', { level: 1 }).textContent() === 'Where from?' && await p.getByRole('heading', { level: 2 }).count() === 4)
  await shot(p, 'bus-preview-pick')
  await p.getByRole('searchbox', { name: 'Search stops' }).fill('walmart')
  await until('finds a landmark', async () => { const t = await said(p); return t.includes('Spencer & Highway 135') && !t.includes('Almont') })
  await p.getByRole('searchbox', { name: 'Search stops' }).fill('')
  await until('and all again', has(p, 'Almont'))

  await p.context().grantPermissions(['geolocation'])
  await p.context().setGeolocation({ latitude: 38.5554, longitude: -106.9247, accuracy: 10 })
  await press(p, 'Nearest to me')
  await until('starts where they are', has(p, 'Where to?', 'From Rec Center', 'Rec Center is nearest'))
  check('the start is at the bottom, with Cancel beside it', (await p.locator('nav.actions button').allInnerTexts()).join('|') === 'From Rec Center|Cancel')
  await press(p, 'Cancel')
  await until('Cancel lets go of the start', has(p, 'Where from?', 'Nearest to me'))
  await press(p, 'Nearest to me')
  await until('and it can start there again', has(p, 'Where to?', 'From Rec Center'))
  await p.getByRole('button', { name: /^Mountaineer Square/ }).click()
  await until('the next bus', has(p, 'Rec Center → Mountaineer Square', '8:26 AM → 9:32 AM', 'In 26 min'))
  await shot(p, 'bus-preview-trip')
  const times = p.getByRole('combobox', { name: 'Change ride' })
  check('one time picker for the ride, beside its stops', await times.count() === 1 &&
    (await p.locator('.times').first().boundingBox()).x >= (await p.locator('.stops b').first().boundingBox()).x + (await p.locator('.stops b').first().boundingBox()).width)
  await times.first().selectOption('521')
  await until('a later one', has(p, '8:41 AM → 9:47 AM'))
  await press(p, 'Undo')
  await until('and back', has(p, '8:26 AM → 9:32 AM'))
  await press(p, 'Go back to Rec Center')
  await until('the way home', has(p, 'Mountaineer Square → Rec Center', '9:45 AM → 10:31 AM', '13 min wait'))
  const [wait, pair] = [await p.locator('.wait p').boundingBox(), await p.locator('.times').first().boundingBox()]
  check('waits line up with the times', Math.abs(wait.x - pair.x) < 2 && Math.abs(wait.width - pair.width) < 2, [wait, pair])
  await times.first().selectOption('521')
  await until('the first ride changes the connection', has(p, '8:41 AM → 9:47 AM', 'Leaves before you arrive'))
  await press(p, 'Undo')
  await until('undo restores the connection', has(p, '13 min wait', '8:26 AM → 9:32 AM'))
  await times.first().selectOption('551')
  await until("says when the next one can't be made", has(p, '9:11 AM → 10:17 AM', 'Leaves before you arrive'))
  await shot(p, 'bus-preview-missed')
  await p.keyboard.press(WEBKIT ? 'Meta+z' : 'Control+z')
  await until('Ctrl or Cmd+Z undoes too', has(p, '8:26 AM → 9:32 AM', '13 min wait'))

  // As text to paste in a message, and as a link.
  await p.evaluate(() => { window.shared = []; navigator.share = async it => { window.shared.push(it) } })
  await press(p, 'Share as text')
  await until('shares the trip as text', async () => (await p.evaluate(() => window.shared[0]))?.text === '8:26 AM  Rec Center\n9:32 AM  Mountaineer Square\n\n9:45 AM  Mountaineer Square\n10:31 AM  Rec Center')
  check('and nothing else', await p.evaluate(() => Object.keys(window.shared[0]).join()) === 'text')
  await press(p, 'Share link')
  await until('or as a link to this page', async () => /\/next\/index\.html\?trip=18\.1\.506_1\.18\.585$/.test((await p.evaluate(() => window.shared[1]))?.url))
  await p.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }) })
  const asked = []
  p.on('dialog', d => { asked.push(d.message()); d.dismiss() })
  if (!WEBKIT) await p.context().grantPermissions(['geolocation', 'clipboard-read', 'clipboard-write'])
  await press(p, 'Share as text')
  if (WEBKIT) await until('or copies it, or shows it to copy', async () => (await words(p)).includes('Copied') || asked.includes('Copy this'))
  else {
    await until('or copies it', async () => (await p.evaluate(() => navigator.clipboard.readText())).startsWith('8:26 AM  Rec Center\n'))
    await until('and says so', has(p, 'Copied'))
  }

  check('nothing to save or clear it with', !(await said(p)).includes('Save trip') && !(await said(p)).includes('Clear trip'))
  check('the trip is in the address', trip(p) === '18.1.506_1.18.585', p.url())
  const link = p.url()
  await clear(p)
  await until('Undo stays on the stop picker', has(p, 'Where from?', 'Trip cleared'))
  await press(p, 'Undo')
  await until('the last ride swiped away comes back', has(p, '9:45 AM → 10:31 AM'))

  const other = await person('bus', '', HOME)
  await clock(other, '2026-12-23T19:00:00Z')
  await other.goto(link)
  await until('the link opens it for someone else', has(other, '8:26 AM → 9:32 AM', 'Gone'))
  await press(other, 'Leave now')
  await until('and it can start now', has(other, '12:06 PM → 1:12 PM', '1:25 PM → 2:11 PM'))
  await other.goto(link.replace('18.1.506', '18.1.507'))
  await until("says when a trip isn't in the timetable", has(other, "isn't in this winter's timetable"))

  // Putting rides in another order: each ride keeps its bus and times.
  const mover = await person('bus', '', HOME)
  await clock(mover, '2026-12-23T15:00:00Z')
  await mover.goto(`${mover.site}${HOME}?trip=18.1.506_1.18.585`)
  await until('two rides to put in order', has(mover, '8:26 AM → 9:32 AM', '9:45 AM → 10:31 AM'))
  await press(mover, 'Swap with the ride before')
  await until('the rides trade places at the same times', has(mover, 'Mountaineer Square → Rec Center', '9:45 AM → 10:31 AM', 'Leaves before you arrive'))
  check('and the address has the new order', trip(mover) === '1.18.585_18.1.506', mover.url())
  await press(mover, 'Swap with the ride before')
  await until('and back', async () => trip(mover) === '18.1.506_1.18.585')
  await press(mover, 'Undo')
  await until('undo puts the first order back', async () => trip(mover) === '1.18.585_18.1.506')
  await press(mover, 'Swap with the ride before')
  for (const [dx, finger] of [[-125, false], [125, false], [-125, !WEBKIT]]) {
    await slide(mover, 1, dx, finger)
    await until(`a ${finger ? 'finger' : 'mouse'} swipe ${dx < 0 ? 'left' : 'right'} removes only that ride`, async () => await rides(mover) === 1 && trip(mover) === '18.1.506')
    await press(mover, 'Undo')
    await until('undo brings both rides back', async () => await rides(mover) === 2)
  }
  await slide(mover, 1, -60)
  await mover.waitForTimeout(300)
  check('a short slide leaves it be', await rides(mover) === 2)
  await mover.locator('li.ride').nth(1).getByRole('combobox').press('Delete')
  await until('Delete on its times removes a ride too', async () => await rides(mover) === 1)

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

  const fresh = await person('bus', '', HOME)
  await clock(fresh, '2026-12-23T15:00:00Z')
  await seed(fresh, {})
  await reload(fresh)
  await until("the trip it was making is here, as the 4-way's bus", has(fresh, '4-way → Rec Center', '6:48 AM → 7:26 AM'))
  await until('and marked as done', async () => await kept(fresh, 'scala-done') === '1')
  check('its saved trips are on this device, without the one the timetable no longer has', (await kept(fresh, 'saved')) === JSON.stringify([{ name: 'Ski day', trip: '18.1.506_1.18.585' }, { name: 'Untitled Trip', trip: '1.18.1410' }]), await kept(fresh, 'saved'))
  check('and it says so', (await words(fresh)).includes('Brought over 2 saved trips from the old CB Buses'))
  await clear(fresh)
  await until('they can be opened', has(fresh, 'Ski day', 'Untitled Trip'))
  check('and the old one is left alone', (await fresh.evaluate(() => localStorage.getItem('savedplans:index'))).includes('a003'))
  await press(fresh, 'Untitled Trip')
  await until('the one after midnight', has(fresh, 'Mountaineer Square → Rec Center', '11:30 PM → 12:16 AM'))
  await reload(fresh)
  await until('opening again brings nothing twice', has(fresh, '11:30 PM → 12:16 AM'))
  await clear(fresh)
  await until('the same two', async () => { const t = await words(fresh); return t.split('Ski day').length === 2 && t.split('Untitled Trip').length === 2 })
  await press(fresh, 'Forget Ski day')
  await until('a saved trip can be forgotten', async () => !(await words(fresh)).includes('Ski day') && !(await kept(fresh, 'saved')).includes('Ski day'))

  // A trip and a saved trip the canvas page kept stay as they are.
  const mine = await person('bus', '', HOME)
  await clock(mine, '2026-12-23T15:00:00Z')
  await seed(mine, { 'bus.kept.trip': '18.1.506', 'bus.kept.saved': JSON.stringify([{ name: 'Ski day', trip: '18.1.536' }]) })
  await reload(mine)
  await until('the trip the canvas page kept is here', has(mine, 'Rec Center → Mountaineer Square', '8:26 AM → 9:32 AM'))
  await until('and what came over is after it, under another name', async () => (await kept(mine, 'saved')) === JSON.stringify([{ name: 'Ski day', trip: '18.1.536' }, { name: 'Ski day 2', trip: '18.1.506_1.18.585' }, { name: 'Untitled Trip', trip: '1.18.1410' }]))
  check('the trip kept is as it was', await kept(mine, 'trip') === '18.1.506', await kept(mine, 'trip'))

  // Links from the Scala version.
  const dayUrl = 'eyJsIjpbeyJyIjoxLCJzIjp7ImwiOjE4LCJ0Ijo1MDZ9LCJlIjp7ImwiOjEsInQiOjU3Mn0sImlkIjo1MTgzNzQ4MjkxNzQ2MjgzOTEwfSx7InIiOjAsInMiOnsibCI6MSwidCI6NTg1fSwiZSI6eyJsIjoxOCwidCI6NjMxfSwiaWQiOi00MDIxOTM4NDc1NjEwMjkzODQ3fV19'
  const extraUrl = 'eyJsIjpbeyJyIjoxLCJzIjp7ImwiOjE4LCJ0Ijo1MDZ9LCJlIjp7ImwiOjEsInQiOjU3Mn0sImlkIjo5fSx7InIiOjEsInMiOnsibCI6MTgsInQiOjUzNn0sImUiOnsibCI6NiwidCI6NTQ0fSwiaWQiOjEwfV19'
  const goneUrl = 'eyJsIjpbeyJyIjoxLCJzIjp7ImwiOjE4LCJ0Ijo1MDd9LCJlIjp7ImwiOjEsInQiOjU3M30sImlkIjozfV19'
  const linked = await person('bus', '', HOME)
  await clock(linked, '2026-12-23T15:00:00Z')
  await linked.goto(`${linked.site}${HOME}?plan=${dayUrl}`)
  await until('a link from Scala opens its trip', has(linked, 'Rec Center → Mountaineer Square', '8:26 AM → 9:32 AM', '9:45 AM → 10:31 AM'))
  await until("and the address is this app's", async () => trip(linked) === '18.1.506_1.18.585' && !linked.url().includes('plan='))
  await linked.evaluate(k => localStorage.setItem(k, '18.1.506'), 'bus.kept.trip')
  await linked.goto(`${linked.site}${HOME}?plan=${extraUrl}&add=1`)
  await until('with add=1 it goes after the trip kept, once', has(linked, '8:26 AM → 9:32 AM', '8:56 AM → 9:04 AM', 'Rec Center → Safeway'))
  await until('in the address too', async () => trip(linked) === '18.1.506_18.6.536')
  await linked.goto(`${linked.site}${HOME}?plan=${dayUrl}&add=1`)
  await until('and a trip it already has is not added again', async () => trip(linked) === '18.1.506_18.6.536_1.18.585')
  await linked.goto(`${linked.site}${HOME}?plan=${goneUrl}`)
  await until("a link to a bus that's gone says so", has(linked, "isn't a trip in this winter's timetable"))
  check('and the trip kept is not lost', await kept(linked, 'trip') === '18.1.506_18.6.536_1.18.585', await kept(linked, 'trip'))

  // The canvas page and this one are one person's trips: what's made here opens there.
  await linked.goto(`${linked.site}/`)
  await until('the canvas page opens the same trip', async () => (await tree(linked)).includes('8:56 AM → 9:04 AM'))
  check('the canvas page is still at /', (await linked.content()).includes('surface'))

  // The menu every app shares.
  await p.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => p.isVisible('#account >> text=All apps'))
  await p.keyboard.press('Escape')

  // With no signal: after one visit, the whole app, and the trips kept, with the server stopped.
  await ready(p)
  await reload(p)
  await until('kept for no signal', () => p.evaluate(() => !!navigator.serviceWorker.controller))
  check('in caches of its own', (await p.evaluate(() => caches.keys())).every(k => k.startsWith('bus-next-') || k.startsWith('release-')))
  await down()
  await p.goto(p.site + HOME)
  await until('the trip is there with no signal', has(p, '9:45 AM → 10:31 AM', 'Mountaineer Square → Rec Center'))
  await press(p, 'Start somewhere else')
  await p.getByRole('button', { name: /^Almont/ }).click()
  await p.getByRole('button', { name: /^Mountaineer Square/ }).click()
  await until('planning goes on with the server stopped', has(p, 'Almont → Mountaineer Square', 'Your trip'))
  await p.getByRole('combobox', { name: 'Change ride' }).first().selectOption({ index: 3 })
  const offline = trip(p)
  await reload(p)
  await until('and the trip made with no signal survives a reload', async () => trip(p) === offline && (await said(p)).includes('Almont → Mountaineer Square'))
  check('kept as the canvas page keeps it', await kept(p, 'trip') === offline, await kept(p, 'trip'))
  check('no errors', serverErrors().length === 0, serverErrors())
}, 150_000)
