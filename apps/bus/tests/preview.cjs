// The blood-web CB Buses (BLOOD_WEB_PLAN.md, Bus), served by the real server beside the canvas page: every promise of e2e/bus.cjs (the
// timetable, going back, the times, sharing, Undo, links, the order of rides, swiping one away, what the Scala version kept), then the
// trips being the canvas page's own, surviving a reload, and the whole app working with the server stopped after one visit. And what
// moves: the time wheel by keys, mouse wheel, finger and scrolling; rides sliding away, back and past each other; the swipe shown once.
//   node apps/bus/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/bus/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, words, press, moved } = require('../../../e2e/next.cjs')('bus')
const { run, down, check, until, shot, ready, serverErrors } = require('../../../e2e/harness.cjs')
const WEBKIT = process.env.BROWSER === 'webkit'

// What the page says, as a person and a screen reader have it: its words, each ride's name and the time picked for it, on its
// time pair or its open wheel. A ride sliding away is still there for a moment, but not to be read.
const said = p => p.evaluate(() => [document.body.innerText, ...Array.from(document.querySelectorAll('li:not([inert]) article[aria-label]'), a => a.getAttribute('aria-label')),
  ...Array.from(document.querySelectorAll('li:not([inert]) button.times'), b => b.getAttribute('aria-label').replace('Change ride: ', '')),
  ...Array.from(document.querySelectorAll('[role=option][aria-selected=true]'), o => o.textContent)].join('\n'))
const has = (p, ...w) => async () => { const t = await said(p); return w.every(x => t.includes(x)) }
const rides = p => p.locator('li.ride:not([inert])').count()
// Nothing still sliding (adapter.js sends a press then to where the ride lands).
const atRest = p => p.locator('.rides').evaluate(l => ![...l.children].some(row => row.style.height || Number(row.querySelector('article')?.style.getPropertyValue('--shift'))))
const trip = p => new URL(p.url()).searchParams.get('trip')

// Slides ride `n` sideways by `dx` (and holds it there, if `hold`), with a mouse, or a finger: a real one in Chromium, and in WebKit, which Playwright can't touch
// without a touch screen, the pointer events a finger makes.
async function slide(p, n, dx, finger, hold) {
  // A ride sliding back in, past another, or up after one that went, isn't under the pointer yet.
  const card = p.locator('li.ride:not([inert]) article').nth(n)
  await until('the ride is still', () => card.evaluate(a => !a.getAttribute('style')?.includes('translateX') && !Number(a.style.getPropertyValue('--shift')) &&
    !a.getAnimations().length && !document.querySelector('li.ride[inert]')))
  const { x, y, width } = await card.boundingBox()
  const [sx, sy] = [x + width / 2 - 40, y + 30]
  if (finger && WEBKIT) {
    await p.evaluate(([sx, sy, dx]) => {
      const at = document.elementFromPoint(sx, sy), go = (type, x) => (type === 'pointerdown' ? at : document.elementFromPoint(x, sy) ?? at)
        .dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: sy }))
      go('pointerdown', sx)
      for (let i = 1; i <= 10; i++) go('pointermove', sx + dx * i / 10)
      go('pointerup', sx + dx)
    }, [sx, sy, dx])
    return
  }
  if (finger) {
    const touch = await p.context().newCDPSession(p)
    for (let i = 0; i <= 11; i++) await touch.send('Input.dispatchTouchEvent', { type: i === 0 ? 'touchStart' : i === 11 ? 'touchEnd' : 'touchMove', touchPoints: i === 11 ? [] : [{ x: sx + dx * i / 10, y: sy }] })
    return
  }
  await p.mouse.move(sx, sy)
  await p.mouse.down()
  await p.mouse.move(sx + dx, sy + 4, { steps: 8 })
  if (!hold) await p.mouse.up()
}
// Opens ride `n`'s time wheel, scrolls it to the bus that leaves at minute `at` (or `{ index }`), and closes it once it's taken.
async function choose(p, n, at) {
  await p.locator('li:not([inert]) button.times').nth(n).click()
  const list = p.getByRole('listbox')
  const target = await list.evaluate((l, at) => {
    const o = typeof at === 'number' ? l.querySelector(`[data-leaves="${at}"]`) : l.children[at.index]
    l.scrollTop = [...l.children].indexOf(o) * 44
    return o.dataset.leaves
  }, at)
  await until('the wheel takes the time it stops on', () => list.evaluate((l, t) => l.querySelector('[aria-selected=true]')?.dataset.leaves === t, target))
  await p.keyboard.press('Escape')
  await until('and Escape closes it', async () => await list.count() === 0)
}
// Whether the open wheel has the time taken in its middle, and has stopped there.
const centred = list => list.evaluate(async l => {
  const o = l.querySelector('[aria-selected=true]'), at = l.scrollTop
  await new Promise(r => setTimeout(r, 200))
  return !!o && l.scrollTop === at && Math.abs(at - [...l.children].indexOf(o) * 44) < 2
})
// From now on, what each ride's card is told of where it is: whether it has gone, its transform and --shift (bus.css), as they change.
const watch = p => p.evaluate(() => {
  window.moves = []
  new MutationObserver(ms => {
    for (const { target: a } of ms) {
      if (a.tagName !== 'ARTICLE') continue
      const x = /translateX\((-?[\d.]+)px\)/.exec(a.style.transform)?.[1], shift = a.style.getPropertyValue('--shift')
      window.moves.push({ gone: a.closest('li').inert, x: x == null ? null : Number(x), shift: shift === '' ? null : Number(shift) })
    }
  }).observe(document.querySelector('#bus'), { subtree: true, attributes: true, attributeFilter: ['style'] })
})
const moves = p => p.evaluate(() => window.moves.splice(0))
// Whether `values` change frame by frame, from one end to the other.
const sliding = (values, from, to) => values.length >= 4 && new Set(values).size >= 4 && values.some(v => Math.abs(v - from) < Math.abs(to - from) / 3) && values.some(v => Math.abs(v - to) < Math.abs(to - from) / 3)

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
  const times = p.getByRole('button', { name: /^Change ride/ })
  check('one time pair for the ride, beside its stops', await times.count() === 1 &&
    (await p.locator('.times').first().boundingBox()).x >= (await p.locator('.stops b').first().boundingBox()).x + (await p.locator('.stops b').first().boundingBox()).width)
  await choose(p, 0, 521)
  await until('a later one', has(p, '8:41 AM → 9:47 AM'))
  await press(p, 'Undo')
  await until('and back', has(p, '8:26 AM → 9:32 AM'))
  await press(p, 'Go back to Rec Center')
  await until('the way home', has(p, 'Mountaineer Square → Rec Center', '9:45 AM → 10:31 AM', '13 min wait'))
  const [wait, pair] = [await p.locator('.wait p').boundingBox(), await p.locator('.times').first().boundingBox()]
  check('waits line up with the times', Math.abs(wait.x - pair.x) < 2 && Math.abs(wait.width - pair.width) < 2, [wait, pair])
  await choose(p, 0, 521)
  await until('the first ride changes the connection', has(p, '8:41 AM → 9:47 AM', 'Leaves before you arrive'))
  await press(p, 'Undo')
  await until('undo restores the connection', has(p, '13 min wait', '8:26 AM → 9:32 AM'))
  await choose(p, 0, 551)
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
  // Hold the swap a frame in. A locator click would wait for the card to stop moving.
  await until('the trip has finished opening', () => mover.locator('.rides').evaluate(l => !l.querySelector('.peek, li[style*="height"]')))
  await mover.clock.pauseAt(new Date('2026-12-23T15:00:30Z'))
  const first = mover.locator('button.times').first()
  const landing = await first.boundingBox()
  await press(mover, 'Swap with the ride before')
  await until('the rides trade places at the same times', has(mover, 'Mountaineer Square → Rec Center', '9:45 AM → 10:31 AM', 'Leaves before you arrive'))
  check('and the address has the new order', trip(mover) === '1.18.585_18.1.506', mover.url())
  await mover.clock.runFor(16)
  const shift = await first.evaluate(b => Number(b.closest('article').style.getPropertyValue('--shift')))
  check('the new first ride is still near the second slot', shift > .6 && shift < 1, shift)
  await shot(mover, 'bus-preview-crossing')
  await mover.mouse.click(landing.x + landing.width / 2, landing.y + 70)
  const opened = await mover.getByRole('listbox').evaluateAll(ls => ls.map(l => l.getAttribute('aria-label')))
  check('pressing the first slot during the swap opens the incoming ride', opened.join() === 'Mountaineer Square → Rec Center', opened)
  await mover.keyboard.press('Escape')
  // Start a swipe at the same point, still in the same frame.
  await mover.mouse.down()
  await mover.mouse.move(landing.x - 90, landing.y + 70)
  await mover.mouse.up()
  check('a swipe takes away the incoming ride', trip(mover) === '18.1.506', mover.url())
  await mover.clock.resume()
  await press(mover, 'Undo')
  await until('Undo restores the swapped order', async () => trip(mover) === '1.18.585_18.1.506')
  await until('and the rides come to rest', () => atRest(mover))
  await press(mover, 'Swap with the ride before')
  await until('and back', async () => trip(mover) === '18.1.506_1.18.585')
  await press(mover, 'Undo')
  await until('undo puts the first order back', async () => trip(mover) === '1.18.585_18.1.506')
  await until('and they rest again', () => atRest(mover))
  await press(mover, 'Swap with the ride before')
  await until('and swaps again', async () => trip(mover) === '18.1.506_1.18.585')
  for (const [dx, finger] of [[-125, false], [125, false], [-125, true]]) {
    await slide(mover, 1, dx, finger)
    await until(`a ${finger ? 'finger' : 'mouse'} swipe ${dx < 0 ? 'left' : 'right'} removes only that ride`, async () => await rides(mover) === 1 && trip(mover) === '18.1.506')
    await press(mover, 'Undo')
    await until('undo brings both rides back', async () => await rides(mover) === 2)
  }
  await slide(mover, 1, -60)
  await mover.waitForTimeout(300)
  check('a short slide leaves it be', await rides(mover) === 2)

  // The rides move: one swiped away goes on sliding off and its row closes up, Undo slides it back from that side, and two that
  // trade places slide past each other. Each is a transform the page changes frame by frame.
  await watch(mover)
  await slide(mover, 1, -125)
  check('a ride swiped away is still there while it slides off', await mover.locator('li.ride[inert]').count() === 1)
  await until('then it has gone', async () => await mover.locator('li.ride').count() === 1)
  const going = (await moves(mover)).filter(m => m.gone && m.x != null).map(m => m.x)
  check('sliding on from where it was let go, off the side it was swiped to', sliding(going, -125, -760) && going.every(x => x < 0), going)
  await press(mover, 'Undo')
  await until('Undo brings it back', async () => await rides(mover) === 2)
  await mover.waitForTimeout(500)
  const back = (await moves(mover)).filter(m => !m.gone && m.x != null).map(m => m.x)
  check('sliding in from that side', sliding(back, -760, 0), back)
  await press(mover, 'Swap with the ride before')
  await until('two rides trade places', async () => trip(mover) === '1.18.585_18.1.506')
  await mover.waitForTimeout(500)
  const shifts = await moves(mover)
  check('sliding past each other', sliding(shifts.filter(m => m.shift > 0).map(m => m.shift), 1, 0) && sliding(shifts.filter(m => m.shift < 0).map(m => m.shift), -1, 0), shifts.map(m => m.shift))
  await press(mover, 'Undo')
  await until('and Undo trades them back', async () => trip(mover) === '18.1.506_1.18.585')
  await mover.waitForTimeout(500)
  check('sliding back', new Set((await moves(mover)).map(m => m.shift).filter(v => v)).size >= 4)
  await slide(mover, 1, -80, false, true)
  await shot(mover, 'bus-preview-swiping')
  await mover.mouse.up()
  await mover.locator('li.ride').nth(1).getByRole('button', { name: /^Change ride/ }).press('Delete')
  await until('Delete on its times removes a ride too', async () => await rides(mover) === 1)

  // The time wheel: three times showing, the one taken in the middle, which the keys, a mouse wheel, a finger and a tap all change.
  const wheeler = await person('bus', '', HOME)
  await clock(wheeler, '2026-12-23T15:00:00Z')
  await wheeler.goto(`${wheeler.site}${HOME}?trip=18.1.506_1.18.585`)
  await until('a trip with times to change', has(wheeler, '8:26 AM → 9:32 AM', '9:45 AM → 10:31 AM'))
  await until('it shows once that a ride can be swiped: the first slides aside', () => wheeler.locator('li.ride.peek article').evaluate(a => getComputedStyle(a).transform.includes('matrix')))
  await until('and back', async () => await wheeler.locator('li.ride.peek').count() === 0)
  const times8 = wheeler.getByRole('button', { name: 'Change ride: 8:26 AM → 9:32 AM' })
  const wheel = wheeler.getByRole('listbox', { name: 'Rec Center → Mountaineer Square' })
  await times8.focus()
  await wheeler.keyboard.press('Enter')
  await until('Enter on the times opens the wheel, with the focus', () => wheel.evaluate(l => l === document.activeElement))
  check('the time taken in the middle, and said', await centred(wheel) && await wheel.evaluate(l => {
    const o = l.querySelector('[aria-selected=true]')
    return o.textContent === '8:26 AM → 9:32 AM' && l.getAttribute('aria-activedescendant') === o.id && l.querySelectorAll('[role=option]').length > 30
  }))
  await shot(wheeler, 'bus-preview-wheel')
  await wheeler.keyboard.press('ArrowDown')
  await until('the down arrow takes the next bus', async () => trip(wheeler) === '18.1.521_1.18.585' && (await said(wheeler)).includes('8:41 AM → 9:47 AM'))
  await until('and scrolls it to the middle', () => centred(wheel))
  await wheeler.keyboard.press('End')
  await until('End, the last', () => wheel.evaluate(l => l.lastElementChild.getAttribute('aria-selected') === 'true'))
  await wheeler.keyboard.press('Home')
  await until('Home, the first', async () => await wheel.evaluate(l => l.firstElementChild.getAttribute('aria-selected') === 'true') && await centred(wheel))
  await wheeler.keyboard.press('Escape')
  await until('Escape closes it, back on the times', () => wheeler.evaluate(() => !document.querySelector('[role=listbox]') && document.activeElement?.matches('button.times')))
  check('having taken the first bus', trip(wheeler) === '18.1.321_1.18.585', trip(wheeler))
  await press(wheeler, 'Undo')
  await until('Undo puts the last one back', async () => trip(wheeler) === '18.1.1331_1.18.585')
  // Keep the same trip. The tap to reopen is covered below.
  await wheeler.locator('button.times').first().press('Enter')
  await wheeler.keyboard.press('Home')
  await until('ready to scroll from the first bus', async () => trip(wheeler) === '18.1.321_1.18.585' && await centred(wheel))
  const box = await wheel.boundingBox()
  await wheeler.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await wheeler.mouse.wheel(0, 88)
  await until('a mouse wheel turns it, and the bus it stops on is taken', async () => !trip(wheeler).startsWith('18.1.321_') &&
    trip(wheeler).startsWith(`18.1.${await wheel.evaluate(l => l.querySelector('[aria-selected=true]').dataset.leaves)}_`) && await centred(wheel))
  const wheeled = trip(wheeler)
  if (WEBKIT) {
    // Playwright can't scroll with a finger in WebKit; scrolling it is what a finger does.
    await wheel.evaluate(l => { l.scrollTop += 44 })
  } else {
    const touch = await wheeler.context().newCDPSession(wheeler)
    await touch.send('Input.synthesizeScrollGesture', { x: box.x + box.width / 2, y: box.y + box.height / 2, yDistance: -88, gestureSourceType: 'touch', speed: 400 })
  }
  await until(`${WEBKIT ? 'scrolling' : 'a finger'} turns it on`, async () => trip(wheeler) !== wheeled && trip(wheeler).startsWith(`18.1.${await wheel.evaluate(l => l.querySelector('[aria-selected=true]').dataset.leaves)}_`) && await centred(wheel))
  await wheel.locator('[aria-selected=true] + [role=option]').click()
  await until('tapping the time below takes it, and closes the wheel', async () => await wheel.count() === 0)
  const tapped = trip(wheeler)
  await times8.or(wheeler.locator('button.times').first()).first().click()
  await until('open again', () => centred(wheel))
  await wheeler.getByRole('heading', { name: 'Your trip' }).click()
  await until('a tap anywhere else closes it, as it was', async () => await wheel.count() === 0 && trip(wheeler) === tapped)

  // When the device asks for less motion, nothing slides: the swipe isn't shown, and a ride swiped away doesn't go on sliding.
  const still = await person('bus', '', HOME)
  await still.emulateMedia({ reducedMotion: 'reduce' })
  await clock(still, '2026-12-23T15:00:00Z')
  await still.goto(`${still.site}${HOME}?trip=18.1.506_1.18.585`)
  await until('a trip, with less motion', has(still, '9:45 AM → 10:31 AM'))
  await still.waitForTimeout(400)
  check('the swipe isn\'t shown', await still.locator('li.ride.peek').count() === 0)
  await watch(still)
  await slide(still, 1, -125)
  await until('a swipe still takes it away', async () => await still.locator('li.ride').count() === 1)
  check('without sliding off', (await moves(still)).every(m => !m.gone || m.x == null))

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
  // The page writes its trip back whenever it draws, as when the swipe has been shown.
  await until('the swipe shown', async () => await linked.locator('li.ride.peek').count() === 0)
  await linked.waitForTimeout(100)
  await linked.evaluate(k => localStorage.setItem(k, '18.1.506'), 'bus.kept.trip')
  await linked.goto(`${linked.site}${HOME}?plan=${extraUrl}&add=1`)
  await until('with add=1 it goes after the trip kept, once', has(linked, '8:26 AM → 9:32 AM', '8:56 AM → 9:04 AM', 'Rec Center → Safeway'))
  await until('in the address too', async () => trip(linked) === '18.1.506_18.6.536')
  await linked.goto(`${linked.site}${HOME}?plan=${dayUrl}&add=1`)
  await until('and a trip it already has is not added again', async () => trip(linked) === '18.1.506_18.6.536_1.18.585')
  await linked.goto(`${linked.site}${HOME}?plan=${goneUrl}`)
  await until("a link to a bus that's gone says so", has(linked, "isn't a trip in this winter's timetable"))
  check('and the trip kept is not lost', await kept(linked, 'trip') === '18.1.506_18.6.536_1.18.585', await kept(linked, 'trip'))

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
  await choose(p, 0, { index: 3 })
  const offline = trip(p)
  await reload(p)
  await until('and the trip made with no signal survives a reload', async () => trip(p) === offline && (await said(p)).includes('Almont → Mountaineer Square'))
  check('kept as the canvas page keeps it', await kept(p, 'trip') === offline, await kept(p, 'trip'))
  check('no errors', serverErrors().length === 0, serverErrors())
}, 150_000)
