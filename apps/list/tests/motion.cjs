// The blood-web Lists' motion (BLOOD_WEB_PLAN.md, Lists): the promises of e2e/cart_flight.cjs and e2e/display.cjs about how things move.
// Something checked off springs its tick at once, then goes down to its place in the cart, or into the fold when that's put away, and
// the rows around it close up; taken out, or undone, it goes back the same way. What's added comes in, what's removed fades where it was
// and comes back with Undo, and Finish trip takes what's in the cart away together. With less motion asked for, everything is at once.
//   node apps/list/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/list/tests/motion.cjs     (BROWSER=webkit)
const { HOME, has } = require('../../../e2e/next.cjs')('list')
const { run, sql, check, until } = require('../../../e2e/harness.cjs')

run(async person => {
  const id = `motion${Date.now()}`
  sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','Market','shopping');
       INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES
         ('a${id}','${id}','Apples','a${id}','Produce','admin@example.com'), ('o${id}','${id}','Oranges','o${id}','Produce','admin@example.com'),
         ('b${id}','${id}','Bagels','b${id}','Bakery','admin@example.com'), ('c${id}','${id}','Coffee','c${id}','Beverages','admin@example.com')`)
  const at = `${HOME}?list=${id}`
  const box = (p, n) => p.getByRole('checkbox', { name: n, exact: true })

  // Where each card saying `name` is drawn, frame by frame from now: its top on screen, how strongly it's seen, and whether it's a
  // ghost (drawn where it went, or where it was, not there to read or press). Read with `frames()`.
  const watch = (p, names) => p.evaluate(names => {
    const recording = window.frames_ = []
    const look = () => {
      if (window.frames_ !== recording) return
      const f = {}
      for (const n of names) {
        f[n] = [...document.querySelectorAll('.item')].filter(e => e.querySelector('.name')?.textContent === n).map(e => {
          const r = e.getBoundingClientRect()
          return { y: Math.round(r.top * 10) / 10, alpha: Number(getComputedStyle(e).opacity), ghost: !!e.closest('.ghost'), tick: e.querySelector('.box')?.style.transform ?? '' }
        })
      }
      f.t = performance.now()
      window.frames_.push(f)
      if (window.frames_.length < 600) requestAnimationFrame(look)
    }
    look()
  }, names)
  const frames = p => p.evaluate(() => { const f = window.frames_; window.frames_ = []; return f })
  // Stop sampling once the rows have stayed put for five frames and no temporary card remains.
  const settle = p => p.waitForFunction(() => {
    if (document.querySelector('.ghost')) { window.stillFrames = 0; return false }
    const rows = [...document.querySelectorAll('.item')].map(e =>
      [e.getBoundingClientRect().top, getComputedStyle(e).opacity, e.querySelector('.box')?.style.transform].join(':')).join('|')
    window.stillFrames = rows === window.lastRows ? window.stillFrames + 1 : 0
    window.lastRows = rows
    if (window.stillFrames < 5) return false
    window.stillFrames = 0
    return true
  })
  // A card's path: its top in each frame it's drawn, live or ghost.
  const path = (fs, n, ghost) => fs.map(f => f[n]?.find(c => ghost === undefined || c.ghost === ghost)).filter(Boolean)
  const summary = cs => ({ from: cs[0]?.y, to: cs.at(-1)?.y, places: places(cs), frames: cs.length })
  const cards = (p, n) => p.evaluate(n => [...document.querySelectorAll('.item .name')].filter(e => e.textContent === n).length, n)
  const places = ys => new Set(ys.map(c => Math.round(c.y))).size
  const p = await person('list.family', 'admin@example.com', at)
  await until('A to Z', has(p, 'Apples', 'Bagels', 'Coffee', 'Oranges'))
  await settle(p)

  // Into the fold: the tick springs at once, the card goes down toward the fold, seen nearly all the way, then fades there and is gone.
  const fold = async () => (await p.getByRole('button', { name: /In cart/ }).boundingBox()).y
  const top = (p, n) => p.evaluate(n => [...document.querySelectorAll('.item')].find(e => e.querySelector('.name')?.textContent === n)?.getBoundingClientRect().top, n)
  let start = await top(p, 'Apples')
  const bagelsAt = await top(p, 'Bagels')
  await watch(p, ['Apples', 'Bagels'])
  await box(p, 'Apples').click()
  await settle(p)
  let fs1 = await frames(p)
  let apples = path(fs1, 'Apples')
  const foldAt = await fold()
  const moved = apples.findIndex(c => c.ghost || c.y !== apples[0].y || c.tick)
  check('the tick springs at once, as the row starts to go', moved >= 0 && /scale\(0\.[0-9]/.test(apples[moved].tick) && Math.abs(apples[moved].y - start) < 4, apples.slice(0, moved + 2))
  check('into the fold: it goes down toward it, through many places', apples.at(-1).y > start + 60 && Math.abs(apples.at(-1).y - foldAt) < 80 && places(apples) > 8, summary(apples))
  // As e2e/cart_flight.cjs has it: seen in full until it's all but there, then faded where it went.
  const near = apples.findIndex(c => Math.abs(c.y - apples.at(-1).y) < Math.abs(apples.at(-1).y - start) * 0.1)
  check('seen nearly all the way there, then faded', near > 10 && apples.slice(0, near).every(c => c.alpha > 0.8) && apples.at(-1).alpha < 0.05, apples.map(c => [c.y, c.alpha]))
  check('then it is gone, and nowhere to read', await cards(p, 'Apples') === 0 && await p.locator('.ghost').count() === 0)
  const bagels = path(fs1, 'Bagels')
  check('the rows below close the gap smoothly', bagels.at(-1).y < bagelsAt - 30 && places(bagels) > 5, summary(bagels))
  await until('the tick is sent at once', () => sql(`SELECT checked FROM list.items WHERE id='a${id}'`) === 't')

  // Undo: back out of the fold to its place, fading in, and the rows below make room smoothly.
  await watch(p, ['Apples', 'Bagels'])
  await p.getByRole('button', { name: 'Undo', exact: true }).click()
  await settle(p)
  fs1 = await frames(p)
  apples = path(fs1, 'Apples')
  check('Undo: back up from the fold to its place', apples[0].y > start + 60 && Math.abs(apples.at(-1).y - start) < 2 && places(apples) > 8, summary(apples))
  check('Undo: the rows below make room smoothly', places(path(fs1, 'Bagels')) > 5)

  // With the cart open: down to its place in the cart, seen all the way, and back up when taken out.
  await box(p, 'Coffee').click()
  await p.getByRole('button', { name: /In cart/ }).click()
  await settle(p)
  start = await top(p, 'Apples')
  await watch(p, ['Apples'])
  await box(p, 'Apples').click()
  await settle(p)
  apples = path(await frames(p), 'Apples', false)
  const landed = await top(p, 'Apples')
  check('checked rows lose their section color', await box(p, 'Apples').evaluate(el =>
    getComputedStyle(el.closest('.tick')).backgroundColor === 'rgb(255, 255, 255)'))
  check('into an open cart: down to its place, seen all the way', landed > start + 40 && Math.abs(apples.at(-1).y - landed) < 2 && places(apples) > 8 && apples.every(c => c.alpha > 0.5), summary(apples))
  await watch(p, ['Apples'])
  await box(p, 'Apples').click()
  await settle(p)
  apples = path(await frames(p), 'Apples', false)
  check('taken out: back up to its place, seen all the way', Math.abs(apples.at(-1).y - start) < 2 && apples[0].y > start + 40 && places(apples) > 8 && apples.every(c => c.alpha > 0.5), summary(apples))

  // Adding: it comes in, fading in where it goes, and what's below makes room smoothly.
  const orangesAt = await top(p, 'Oranges')
  await watch(p, ['Dates', 'Oranges'])
  await p.fill('form.add input', 'Dates')
  await p.press('form.add input', 'Enter')
  await settle(p)
  fs1 = await frames(p)
  const dates = path(fs1, 'Dates')
  check('added: it fades in', dates[0].alpha < 0.5 && dates.at(-1).alpha === 1 && new Set(dates.map(c => c.alpha)).size > 5, dates.slice(0, 8))
  const oranges = path(fs1, 'Oranges')
  check('and what is below makes room smoothly', oranges.at(-1).y > orangesAt + 30 && places(oranges) > 5, summary(oranges))

  // Removing: it fades where it was, still there and not to be pressed, then it's gone and what's below closes up. Undo brings it back.
  await p.getByRole('button', { name: 'Edit Dates' }).click()
  await watch(p, ['Dates', 'Oranges'])
  await p.getByRole('button', { name: 'Remove Dates' }).click()
  await settle(p)
  fs1 = await frames(p)
  const leaving = path(fs1, 'Dates', true)
  check('removed: it stays where it was while it fades', leaving.length > 5 && Math.max(...leaving.map(c => c.y)) - Math.min(...leaving.map(c => c.y)) < 3 && leaving[0].alpha > 0.8 && leaving.at(-1).alpha < 0.2, leaving.map(c => [c.y, c.alpha]))
  check('then it is gone', await cards(p, 'Dates') === 0)
  const closing = path(fs1, 'Oranges')
  check('and what was below closes up smoothly', Math.abs(closing.at(-1).y - orangesAt) < 2 && places(closing) > 5, summary(closing))
  await until('removed at once on the server', () => sql(`SELECT count(*) FROM list.items WHERE list_id='${id}' AND name='Dates' AND deleted_at IS NOT NULL`) === '1')
  await watch(p, ['Dates'])
  await p.getByRole('button', { name: 'Undo', exact: true }).click()
  await settle(p)
  const back = path(await frames(p), 'Dates')
  check('Undo: it comes back, fading in', back[0].alpha < 0.5 && back.at(-1).alpha === 1 && !back.at(-1).ghost, back.slice(0, 6))

  // On a trip: unticked, something of a section not shown goes up to the heading on screen and fades there.
  await p.getByRole('button', { name: 'Start shopping', exact: true }).click()
  await until('Produce on screen', () => p.evaluate(() => [...document.querySelectorAll('main h2')].some(h => h.textContent.startsWith('Produce'))))
  await settle(p)
  const headingAt = await p.evaluate(() => [...document.querySelectorAll('main h2')].find(h => h.textContent.startsWith('Produce')).getBoundingClientRect().top)
  const coffeeAt = await top(p, 'Coffee')
  await watch(p, ['Coffee'])
  await box(p, 'Coffee').click()
  await settle(p)
  const coffee = path(await frames(p), 'Coffee')
  check('to a section not shown: up to the heading on screen, seen nearly all the way, then faded', coffee[0].y > coffeeAt - 4 && coffee.at(-1).y < coffeeAt - 100 &&
    Math.abs(coffee.at(-1).y - headingAt) < 60 && places(coffee) > 8 && coffee.at(-1).alpha < 0.05, summary(coffee))
  check('and not there to read', await cards(p, 'Coffee') === 0)

  // Finish trip: what's in the cart leaves together.
  await box(p, 'Apples').click()
  await box(p, 'Oranges').click()
  await settle(p)
  await watch(p, ['Apples', 'Oranges'])
  await p.getByRole('button', { name: 'Finish trip', exact: true }).click()
  await settle(p)
  fs1 = await frames(p)
  const together = fs1.filter(f => f.Apples?.[0]?.ghost && f.Oranges?.[0]?.ghost)
  check('Finish trip: what was in the cart fades together', together.length > 5 && together.some(f => f.Apples[0].alpha < 0.6 && f.Oranges[0].alpha < 0.6) &&
    together.every(f => Math.abs(f.Apples[0].alpha - f.Oranges[0].alpha) < 0.05), together.map(f => [f.Apples[0].alpha, f.Oranges[0].alpha]))
  check('then it is gone', await cards(p, 'Apples') + await cards(p, 'Oranges') === 0)

  // The device can still reduce motion when the account requests Playful.
  await p.getByRole('button', { name: 'Account' }).click()
  await p.getByLabel('Motion · everywhere').selectOption('Playful')
  await until('Playful is saved', () => p.evaluate(() => document.documentElement.dataset.motion === 'Playful'))
  await p.keyboard.press('Escape')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.reload()
  await until('A to Z again', has(p, 'Bagels', 'Coffee'))
  await until('device motion takes precedence', () => p.evaluate(() => document.documentElement.dataset.motion === 'Minimal'))
  await settle(p)
  await watch(p, ['Bagels', 'Coffee'])
  await box(p, 'Bagels').click()
  await settle(p)
  fs1 = await frames(p)
  check('less motion: checked off, it is gone at once, with no ghost', path(fs1, 'Bagels', true).length === 0 && path(fs1, 'Bagels').every(c => c.alpha === 1))
  const coffeeSteps = path(fs1, 'Coffee')
  check('and what was below is in its place at once', places(coffeeSteps) === 2, summary(coffeeSteps))
  await p.getByRole('button', { name: /In cart/ }).click()
  await settle(p)
  const stays = await top(p, 'Coffee')
  await watch(p, ['Bagels', 'Coffee'])
  await box(p, 'Bagels').click()
  await settle(p)
  fs1 = await frames(p)
  check('taken out, it is back in its place at once', places(path(fs1, 'Bagels')) === 2 && places(path(fs1, 'Coffee')) <= 2 && Math.abs(path(fs1, 'Coffee').at(-1).y - stays) > 30, summary(path(fs1, 'Bagels')))
  sql(`DELETE FROM list.check_events WHERE trip_id IN (SELECT id FROM list.trips WHERE list_id='${id}'); DELETE FROM list.heads_ups WHERE trip_id IN (SELECT id FROM list.trips WHERE list_id='${id}');
       DELETE FROM list.history WHERE list_id='${id}'; DELETE FROM list.trips WHERE list_id='${id}'; DELETE FROM list.parts WHERE item_id IN (SELECT id FROM list.items WHERE list_id='${id}');
       DELETE FROM list.items WHERE list_id='${id}'; DELETE FROM list.lists WHERE id='${id}'`)
}, 120_000)
