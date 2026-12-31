// The blood-web Secret Santa (BLOOD_WEB_PLAN.md, Santa), served by the real server beside the canvas page, on a database of its own:
// the promises of e2e/santa.cjs (whom you give to, wish lists, gifts, progress, a year that's over, who sees what), then signing in
// and out, the device keeping it, a change with no connection, and the shared menu. Running an exchange is in organize.cjs.
//   node apps/santa/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/santa/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, words, has, press, moved } = require('../../../e2e/next.cjs')('santa')
const { run, down, up, nap, sql, check, until, shot, ready, mail, serverErrors, PORT } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, BEN = `ben@${at}`, CAM = `cam@${at}`, DOT = `dot@${at}`
const id = k => `00000000-0000-4000-8000-0${n}0000${k}`
const X = id(1), NOW = id(2), OLD = id(3), OTHER = id(4), OTHERS = id(5)
const WISHES = 'A few ideas, sizes, links: whatever helps'

run(async person => {
  // A draw's year decides whether it's on, so this one is always still to come.
  const year = Number(sql(`SELECT extract(year FROM now() AT TIME ZONE 'America/Denver')`)) + 1
  const pairs = (draw, ...list) => list.map(([g, r]) => `('${draw}', '${g}', '${g.split('@')[0]}', '${r}', '${r.split('@')[0]}')`).join(',')
  sql(`INSERT INTO secret_santa.exchanges (id, name, organizer, budget) VALUES ('${X}', 'Cousins ${n}', '${ANA}', '$50'), ('${OTHER}', 'Strangers ${n}', '${DOT}', '');
    INSERT INTO secret_santa.members (exchange_id, email, name, household) VALUES ('${X}', '${ANA}', 'ana', 'a'), ('${X}', '${BEN}', 'ben', 'b'), ('${X}', '${CAM}', 'cam', 'c');
    INSERT INTO secret_santa.draws (id, exchange_id, year, letter, budget, drawn_by) VALUES ('${NOW}', '${X}', ${year}, 'x', '$50', '${ANA}'), ('${OLD}', '${X}', ${year - 2}, 'x', '$40', '${ANA}'), ('${OTHERS}', '${OTHER}', ${year}, 'x', '', '${DOT}');
    INSERT INTO secret_santa.assignments (draw_id, giver_email, giver_name, receiver_email, receiver_name) VALUES ${pairs(NOW, [ANA, BEN], [BEN, CAM], [CAM, ANA])}, ${pairs(OLD, [ANA, CAM], [CAM, ANA])}, ${pairs(OTHERS, [DOT, CAM])};
    INSERT INTO secret_santa.wishes (draw_id, email, wishes) VALUES ('${OLD}', '${CAM}', 'An old kite')`)
  const site = `http://santa.localhost:${PORT}`

  // Nobody signed in: the page says so, links to signing in and back, and the API tells nobody anything.
  const out = await person('santa', '', HOME)
  await until('signed out', has(out, "Sign in to see who you're Santa for."))
  check('sign in comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  check('their exchanges are for people signed in', (await out.request.get(`${site}/api/home`)).status() === 401)
  await out.goto(`${site}${HOME}?organize=${X}`)
  await until('and so is running one, coming back there', async () => (await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href')) === `/auth/signin?return=${encodeURIComponent(`${BUILT}?organize=${X}`)}`)

  const nobody = await person('santa', `eve@${at}`, HOME)
  await until('someone in none', has(nobody, 'not in a gift exchange yet', `eve@${at}`))
  check("can't change one", (await nobody.api('PUT', `/api/draws/${NOW}/wishes`, { wishes: 'x' })).status() === 404 && (await nobody.api('PUT', `/api/draws/${NOW}/bought`, { bought: true })).status() === 404)

  const ana = await person('santa', ANA, HOME), ben = await person('santa', BEN, HOME)
  await until('who she gives to', has(ana, `Cousins ${n}`, `${year} Secret Santa is on`, "You're Santa for ben.", 'Up to $50', "hasn't written a wish list yet", '0 of 3 wish lists in · 0 of 3 gifts bought', `Organize Cousins ${n}`))
  check('her exchange, as a heading, and whom she gives to, large', await ana.getByRole('heading', { level: 1 }).textContent() === 'Secret Santa' && await ana.getByRole('heading', { level: 2, name: `Cousins ${n}` }).isVisible() && await ana.locator('article .display').textContent() === "You're Santa for ben.")
  check('running it is a link to its own address', (await ana.getByRole('link', { name: new RegExp(`Organize Cousins ${n}`) }).getAttribute('href')) === `${BUILT}?organize=${X}`)
  await until('who he does', has(ben, "You're Santa for cam."))
  // Who sees what: only their own draw, no organizing, and nothing of anyone else's.
  const his = await words(ben)
  check('he sees only his own', !his.includes("You're Santa for ben") && !his.includes("You're Santa for ana") && !his.includes('Organize') && !his.includes('Strangers') && !his.includes(ANA) && !his.includes(CAM), his)
  const sent = await (await ben.api('GET', '/api/home')).text()
  check('and is sent nobody else has whom, nor emails', !sent.includes(ANA) && !sent.includes(CAM) && (sent.match(/"recipient"/g) ?? []).length === 1 && !sent.includes('Strangers'), sent)
  // Leaving while the worker installs leaves it installing for good in Playwright's WebKit, so he waits for it first.
  await ready(ben)
  await ben.goto(`${site}${HOME}?organize=${X}`)
  await until('running hers is no such exchange to him', has(ben, 'No such exchange.'))
  check('and tells him nothing of it', !(await words(ben)).includes('People ('))
  await ben.getByRole('link', { name: '‹ Santa' }).click()
  await until('back to his own', has(ben, "You're Santa for cam."))
  check('at the address of his own page', new URL(ben.url()).search === '', ben.url())

  // Writing a wish list: his Santa is emailed, once.
  await press(ben, 'Write my wish list')
  await until('the keyboard moves into the wish list', () => ben.evaluate(() => document.activeElement?.name === 'wishes'))
  await ben.getByRole('textbox', { name: WISHES }).fill('Socks, size 9\nhttps://www.example.com/socks.')
  await shot(ben, 'santa-next-write')
  await press(ben, 'Save')
  await until('his list', has(ben, 'Your wish list', 'Socks, size 9', 'This is what your Santa sees', 'Edit my wish list', '1 of 3 wish lists in'))
  check('saved', sql(`SELECT wishes FROM secret_santa.wishes WHERE draw_id = '${NOW}' AND email = '${BEN}'`).startsWith('Socks'))
  await until('and his Santa is emailed', () => mail.length === 1)
  check('as Santa would', mail[0].to === ANA && mail[0].head.includes("Subject: Secret Santa: ben's wish list is in"), mail[0])
  // The same list again changes nothing, and says nothing.
  await press(ben, 'Edit my wish list')
  check('what he wrote is there to change', await ben.getByRole('textbox', { name: WISHES }).inputValue() === 'Socks, size 9\nhttps://www.example.com/socks.')
  await press(ben, 'Save')
  await until('the same list closes the form', async () => !(await ben.getByRole('textbox', { name: WISHES }).isVisible()))
  await nap(300)
  check('and nobody is emailed again', mail.length === 1, mail)

  await ana.reload()
  await until('which his Santa sees', has(ana, "ben's wish list", 'Socks, size 9', 'Open example.com/socks'))
  const link = ana.getByRole('link', { name: 'Open example.com/socks' })
  check('with its link to follow, in a tab of its own', await link.getAttribute('href') === 'https://www.example.com/socks' && await link.getAttribute('target') === '_blank')
  await shot(ana, 'santa-next')

  // A gift bought, once she's sure, and not after all.
  await press(ana, 'I bought it')
  await until('asks first', has(ana, 'Mark your gift for ben as bought?', "Everyone's progress will show that you've bought yours."))
  await shot(ana, 'santa-next-bought')
  await press(ana, 'Bought')
  await until('bought', has(ana, 'Bought ✓', '1 of 3 gifts bought'))
  check('in the database', sql(`SELECT giver_email FROM secret_santa.assignments WHERE draw_id = '${NOW}' AND bought_at IS NOT NULL`) === ANA)
  await press(ana, 'Bought ✓ (undo)')
  await press(ana, 'Not bought')
  await until('or not after all', has(ana, 'I bought it', '0 of 3 gifts bought'))
  await press(ana, 'I bought it')
  await press(ana, 'Cancel')
  await until('Cancel asks nothing', async () => (await has(ana, 'I bought it')()) && !(await words(ana)).includes('as bought?'))

  // A year gone by, kept as it was.
  await press(ana, 'Past years')
  await until('a year gone by', has(ana, `Cousins ${n}, ${year - 2}`, 'An old kite', 'Not marked bought.'))
  check('with nothing to change', await ana.getByRole('button', { name: 'I bought it' }).count() === 1)
  await shot(ana, 'santa-next-past')
  await press(ana, 'Hide past years')
  await until('and hidden again', async () => !(await words(ana)).includes('An old kite'))
  check('is kept as it was', (await ana.api('PUT', `/api/draws/${OLD}/bought`, { bought: true })).status() === 409 && (await ana.api('PUT', `/api/draws/${OLD}/wishes`, { wishes: 'x' })).status() === 409)

  // A list too long is refused in the server's words, and what was typed stays.
  await press(ben, 'Edit my wish list')
  await ben.getByRole('textbox', { name: WISHES }).fill('x'.repeat(4001))
  await press(ben, 'Save')
  await until('too long, in its words', has(ben, "That's a very long list. Keep it under 4,000 characters."))
  check('and kept', (await ben.getByRole('textbox', { name: WISHES }).inputValue()).length === 4001)
  await press(ben, 'Cancel')
  await until('closed, with what was typed kept to try again', async () => (await ben.getByRole('button', { name: 'Try again', exact: true }).isVisible()) && !(await words(ben)).includes('very long list'))

  // Typed with no server there, it isn't lost, and isn't sent later: as on the canvas page, it's tried again by hand.
  await ready(ben)
  await down()
  await press(ben, 'Try again')
  check('the long one again', (await ben.getByRole('textbox', { name: WISHES }).inputValue()).length === 4001)
  await ben.getByRole('textbox', { name: WISHES }).fill('A better hat')
  await press(ben, 'Try again')
  await until('says it was not saved', has(ben, "No connection, so that wasn't saved. Try again when there is."))
  check('and has what was typed', await ben.getByRole('textbox', { name: WISHES }).inputValue() === 'A better hat')
  await shot(ben, 'santa-next-unsaved')
  await up()
  await nap(500)
  check('nothing was sent by itself', sql(`SELECT wishes FROM secret_santa.wishes WHERE draw_id = '${NOW}' AND email = '${BEN}'`).startsWith('Socks'))
  await press(ben, 'Try again')
  await until('then it is', has(ben, 'A better hat', 'Edit my wish list'))
  // Clearing it asks first.
  await press(ben, 'Edit my wish list')
  await ben.getByRole('textbox', { name: WISHES }).fill('')
  await press(ben, 'Save')
  await until('asks before clearing', has(ben, 'Clear your wish list?', 'Your Santa will no longer see any ideas from you.'))
  await press(ben, 'Clear it')
  await until('cleared, once sure', has(ben, "You haven't written a wish list yet."))
  check('and his Santa is emailed at most once an hour', mail.length === 1, mail)

  // Kept on the device: with the server gone, it opens with what it last saw, and says so.
  await ready(ben)
  await ben.reload()
  await until('again, through the worker', has(ben, "You're Santa for cam."))
  await until('the worker kept them', () => ben.evaluate(async () => !!(await (await caches.open('santa-next-data')).match('/api/home'))))
  check('the canvas page and this one keep their own caches', (await ben.evaluate(() => caches.keys())).every(k => k.startsWith('santa-next-') || k.startsWith('release-')))
  await down()
  await ben.reload()
  await until('opens with the server gone', has(ben, "You're Santa for cam.", 'No connection'))
  await shot(ben, 'santa-next-offline')
  await up()
  await ben.reload()
  await until('back, and fresh', async () => (await has(ben, "You're Santa for cam.")()) && !(await words(ben)).includes('No connection'))

  // Coming across from the canvas page, which is gone (BLOOD_WEB_TASKS.md, C4): on a device where this page has kept nothing yet, what
  // the canvas page kept (/api/home's answer) shows here with no signal from the first visit, and its copy goes; the menu's own keys stay. Santa queues nothing.
  const canvas = await person('santa', CAM, HOME)
  await until('her own', has(canvas, "You're Santa for ana."))
  await ready(canvas)
  await canvas.evaluate(() => caches.delete('santa-next-data'))
  check('nothing kept here yet', !(await canvas.evaluate(() => caches.has('santa-next-data'))))
  await canvas.evaluate(async () => localStorage.setItem('santa.kept.view', await (await fetch('/api/home')).text()))
  const canvasKeys = () => canvas.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('santa.kept.')).sort())
  const before = await canvasKeys(), keptView = await canvas.evaluate(() => localStorage.getItem('santa.kept.view'))
  await down()
  await canvas.goto(`${site}${HOME}`)
  await until("opened here with no server, her exchanges are the canvas page's", has(canvas, "You're Santa for ana.", `Cousins ${n}`, 'No connection'))
  const after = await canvasKeys()
  check("the canvas page's copy is gone, and only that", after.join() === before.filter(k => k !== 'santa.kept.view').join(), { before, after })
  check('the worker has it as its own', await canvas.evaluate(async () => (await (await caches.open('santa-next-data')).match('/api/home'))?.text()) === keptView)
  await canvas.reload()
  await until('and again', has(canvas, "You're Santa for ana.", 'No connection'))
  await shot(canvas, 'santa-next-carried')
  await up()
  await canvas.reload()
  await until('online, fresh', async () => (await has(canvas, "You're Santa for ana.")()) && !(await words(canvas)).includes('No connection'))
  check('and the canvas copy stays gone', !(await canvasKeys()).includes('santa.kept.view'))

  // The menu every app shares.
  await ben.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => ben.isVisible('#account >> text=Sign out'))
  check('all apps are a step away', await ben.isVisible('#account >> text=All apps'))
  await ben.keyboard.press('Escape')
  await moved(ben)

  // Signing out forgets everything kept, so the next person on this device sees nothing of it, even with no signal.
  await ben.getByRole('button', { name: 'Account' }).click()
  await ben.click('#account >> text=Sign out')
  await until('signed out', async () => (await ben.request.get(`${ben.site}/api/me`)).status() !== 200)
  // Signing out takes the page back here by itself: a goto of our own would race it.
  await until('asks to sign in', has(ben, "Sign in to see who you're Santa for."))
  await until('back here, and awake', () => ben.evaluate(home => location.pathname === home && !!document.querySelector('[data-bw-hydrated="1"]'), HOME))
  const left = await ben.evaluate(async () => ({ caches: await caches.keys(), kept: Object.keys(localStorage), who: JSON.parse(localStorage.getItem('santa.kept.apps') ?? '{}').who }))
  check('nothing kept of who was here', !left.caches.includes('santa-next-data') && left.kept.every(k => !k.startsWith('santa.kept.') || k === 'santa.kept.apps') && !left.who, JSON.stringify(left))
  await down()
  await ben.reload()
  await until('offline, still nothing', has(ben, "No connection, and your exchanges aren't on this device yet."))
  await up()
  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM secret_santa.exchanges WHERE id IN ('${X}', '${OTHER}')`)
}, 120_000)
