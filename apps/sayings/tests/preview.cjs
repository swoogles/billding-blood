// The blood-web Sayings (BLOOD_WEB_PLAN.md, Sayings), served by the real server, on a database of its own: families, writing one
// down with no signal, invites, photos, sharing, who sees what, then writes waiting in the shared worker's queue and sent in order, a
// reload with no signal, signing out discarding them, the shared menu, and where its other pages are.
//   node apps/sayings/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/sayings/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, words, has, press, moved } = require('../../../e2e/next.cjs')('sayings')
const { run, up, down, hold, sql, nap, check, until, shot, ready, serverErrors, oldSayings, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, LUNAS = `Lunas ${n}`, BOS = `Bos ${n}`
const status = p => p.evaluate(() => document.querySelector('.away')?.textContent ?? '')
const write = async (p, text, extra) => {
  await press(p, 'Write one down')
  await p.getByLabel('What did they say?').fill(text)
  if (extra) await extra()
  await p.locator('dialog button[type=submit]').click()
}
const yes = async p => { await p.waitForSelector('dialog button.danger'); await p.click('dialog button.danger') }
// An invite link, as it's passed on (the server sends /invite/<code> to the main page's ?invite=<code>), or beside the canvas page.
const code = url => url.match(/\/invite\/([\w-]+)/)[1]
const invited = url => new URL(url).pathname

run(async person => {
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'group:family', 'test'), ('bo@${at}', 'group:family', 'test') ON CONFLICT DO NOTHING`)
  const out = await person('sayings', '', HOME)
  await until('asks someone new to sign in', has(out, "Sign in to see your family's sayings."))
  check('and comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  check('the server tells nobody anything', (await out.request.get(`${out.site}/api/view`)).status() === 401)
  await out.goto(`${out.site}${HOME}?invite=abc`)
  await until('a link opened signed out says so', has(out, "You've been sent a link. Sign in to open it"))
  check('and signing in comes back to it', (await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href')).endsWith(encodeURIComponent(`${BUILT}?invite=abc`)))

  const nobody = await person('sayings', `cy@${at}`, HOME)
  await until("someone uninvited can't start a family", has(nobody, 'invite-only'))
  check('nor by asking the server', (await nobody.api('POST', '/api/families', { name: 'X' })).status() === 403)

  const p = await person('sayings', ANA, HOME)
  await until('welcome', has(p, 'A place to write down'))
  await press(p, "Start your family's sayings")
  await p.getByLabel("Your family's name").fill(LUNAS)
  await p.getByLabel("Kid's name").fill('Sol')
  await p.getByLabel('Birthday').fill('2024-01-05')
  await shot(p, 'sayings-next-start')
  await press(p, 'Start')
  await until('a family of its own', has(p, "Sol's sayings", 'Nothing written down yet'))
  check('its name, as the heading', await p.getByRole('heading', { level: 1 }).textContent() === "Sol's sayings")
  await write(p, 'The moon is following us.\nStill.', () => p.getByLabel('Your name').fill('Mama'))
  await until('saved', has(p, 'Saved', 'The moon is following us.', 'written by Mama', 'years, '))
  await until('and in the database', () => sql(`SELECT text FROM sayings.entries WHERE author_email = '${ANA}'`).startsWith('The moon'))
  check('as a quote in an article', (await p.locator('article blockquote').first().innerText()).trim() === 'The moon is following us.\nStill.')
  check('the name is remembered, under the canvas page\'s key', await p.evaluate(() => localStorage.getItem('sayings.kept.name')) === 'Mama')
  await shot(p, 'sayings-next-home')

  await p.getByRole('link', { name: 'Family, kids and sharing' }).click()
  await until('settings', has(p, 'People', `${ANA} (you)`, 'Born Jan 5, 2024'))
  check('at its own address', new URL(p.url()).search === '?show=settings')
  await press(p, 'Add a kid')
  await p.getByLabel("Kid's name").fill('Pia')
  await press(p, 'Add')
  await until('a second kid', has(p, 'Pia'))
  await shot(p, 'sayings-next-settings')
  await p.getByRole('link', { name: '‹ Sayings' }).click()
  await until('home', has(p, "Sol & Pia's sayings"))
  await ready(p)

  // With no signal: what's written and deleted waits on the device, in order, through a reload.
  await down()
  await p.goto(p.site + HOME)
  await until('opens with the server gone', has(p, "Sol & Pia's sayings", 'The moon'))
  await write(p, 'Clouds are sky pillows.', () => p.getByLabel('Who said it').selectOption('Pia'))
  await until('shown before the server has it', has(p, 'Just now · Pia', 'Clouds are sky pillows.'))
  await until('and waiting', async () => /1 waiting/.test(await status(p)))
  check('remembering whom they quoted', await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('sayings.kept.kid '))))
  await write(p, 'Delete me later.')
  await until('another', has(p, 'Delete me later.'))
  await p.locator('article', { hasText: 'Delete me later.' }).getByRole('button', { name: 'Delete' }).click()
  await yes(p)
  await until('deleted at once', async () => !(await words(p)).includes('Delete me later.') && /3 waiting/.test(await status(p)))
  await shot(p, 'sayings-next-waiting')
  await p.reload()
  await until('a reload with no signal still shows them', has(p, 'See all 2 sayings', '3 waiting'))
  await p.getByRole('link', { name: 'See all 2 sayings' }).click()
  await until('both there', has(p, 'Clouds are sky pillows.', 'The moon'))
  check('and not the one deleted', !(await words(p)).includes('Delete me later.'))
  await p.goBack()
  await nap(2500)
  await up()
  await until('sent once the server is back', () => sql(`SELECT c.name FROM sayings.entries e JOIN sayings.children c ON c.id = e.child_id WHERE e.text LIKE 'Clouds%' AND e.author_email = '${ANA}'`) === 'Pia', LONG * 3)
  check('with the time it was written', sql(`SELECT now() - created_at > interval '2 seconds' FROM sayings.entries WHERE text LIKE 'Clouds%' AND author_email = '${ANA}'`) === 't')
  await until('in order: made, then deleted', () => sql(`SELECT count(*) FROM sayings.entries WHERE text LIKE 'Delete me%' AND author_email = '${ANA}'`) === '0', LONG)
  await until('nothing waiting', async () => await status(p) === '', LONG)
  check('nothing turned down', !(await words(p)).includes("wasn't saved"))

  await p.getByRole('link', { name: 'See all 2 sayings' }).click()
  await until('all of them', has(p, 'Clouds', 'The moon'))
  await p.getByRole('searchbox', { name: 'Search the sayings' }).fill('PILLOWS')
  await until('a search', async () => { const t = await words(p); return t.includes('1 of 2') && !t.includes('The moon') })
  await shot(p, 'sayings-next-search')
  await p.goBack()

  // Escape closes an open form, as Cancel does. Focus is on Cancel, not in a field, where a shortcut doesn't fire.
  await press(p, 'Write one down')
  await p.waitForSelector('dialog.sheet')
  await p.getByRole('button', { name: 'Cancel', exact: true }).focus()
  await p.keyboard.press('Escape')
  await until('Escape closes the form', async () => await p.locator('dialog.sheet').count() === 0)

  // Someone joins by a link, which then stops working.
  const link = async (p, what) => {
    const before = await words(p)
    await press(p, what)
    let found
    await until(`a link: ${what}`, async () => { const t = await words(p); found = t.match(/http:\S+\/invite\/[\w-]+/)?.[0]; return found && !before.includes(found) })
    return found
  }
  await p.getByRole('link', { name: 'Family, kids and sharing' }).click()
  await until('settings again', has(p, 'People'))
  const join = await link(p, 'Invite someone to the family')
  check('to pass on', await p.getByRole('button', { name: 'Share', exact: true }).isVisible())
  await shot(p, 'sayings-next-link')
  const dee = await person('sayings', `dee@${at}`, invited(join))
  await until('the link says whose', has(dee, `Join ${LUNAS}`))
  await press(dee, `Join ${LUNAS}`)
  await until('and lets them in', has(dee, "Sol & Pia's sayings", 'written by Mama'))
  check('at home', new URL(dee.url()).search === '')
  await nobody.goto(nobody.site + invited(join))
  await until('once', has(nobody, 'already been used'))
  check("nor can they get in without it", (await nobody.api('POST', `/api/invites/${code(join)}/accept`, {})).status() === 410)

  const family = sql(`SELECT id FROM sayings.families WHERE name = '${LUNAS}'`), moon = sql(`SELECT id FROM sayings.entries WHERE text LIKE 'The moon%' AND author_email = '${ANA}'`)
  check("another member can't delete it", (await dee.api('DELETE', `/api/families/${family}/entries/${moon}`)).status() === 403)
  check("nor is there a button for it", await dee.locator('article', { hasText: 'The moon' }).getByRole('button', { name: 'Delete' }).count() === 0)
  check("someone else can't see the family", (await nobody.api('PUT', `/api/families/${family}`, { name: 'Mine' })).status() === 404 && !(await (await nobody.api('GET', `/api/view/${family}`)).text()).includes('moon'))

  // Photos, in the harness's bucket.
  {
    const picture = { name: 'moon.png', mimeType: 'image/png', buffer: await p.screenshot() }
    await p.goto(p.site + HOME)
    await until('home again', has(p, 'Write one down'))
    // Hold the upload ticket in the page: WebKit can bypass Playwright routes under a service worker.
    const sending = p.getByRole('status').filter({ hasText: 'Sending photos…' })
    const upload = async submit => {
      await p.evaluate(() => {
        const fetch = window.fetch
        window.fetch = (url, init) => {
          if (init?.method !== 'POST' || !String(url).endsWith('/photos')) return fetch(url, init)
          window.fetch = fetch
          return new Promise(resolve => {
            window.releasePhoto = fail => {
              delete window.releasePhoto
              resolve(fail ? new Response('Photo refused.', { status: 400 }) : fetch(url, init))
            }
          })
        }
      })
      await submit()
      await until('asking to upload a photo', () => p.evaluate(() => !!window.releasePhoto))
      await until('announces the upload', () => sending.isVisible())
    }
    await upload(() => write(p, 'With a picture', () => p.locator('dialog.sheet input[type=file]').setInputFiles(picture)))
    await shot(p, 'sayings-next-sending')
    await p.evaluate(() => window.releasePhoto(false))
    await until('saved with its photo', has(p, 'With a picture', '1 photo'), LONG)
    check('upload status gone after saving', await sending.count() === 0)
    await upload(async () => {
      await press(p, 'Add')
      await p.locator('dialog.sheet input[type=file]').setInputFiles(picture)
      await p.locator('dialog button[type=submit]').click()
    })
    await p.evaluate(() => window.releasePhoto(true))
    await until('reports the failed upload', has(p, 'Photo refused.'))
    check('upload status gone after failure', await sending.count() === 0)
    await shot(p, 'sayings-next-refused')
    const count = () => sql(`SELECT count(*) FROM sayings.photos p JOIN sayings.entries e ON e.id = p.entry_id WHERE e.text = 'With a picture' AND e.family_id = '${family}'`)
    check('in the database', count() === '1')
    await press(p, '1 photo')
    await until('and it opens', () => p.evaluate(() => document.querySelector('#photos img')?.complete && document.querySelector('#photos img').naturalWidth > 100))
    await shot(p, 'sayings-next-photo')
    await p.click('#photos button')
    await press(p, 'Add')
    await p.locator('dialog.sheet input[type=file]').setInputFiles([picture, picture])
    await p.locator('dialog button[type=submit]').click()
    await until('or two', has(p, '3 photos'), LONG)
    const photo = sql(`SELECT p.id FROM sayings.photos p JOIN sayings.entries e ON e.id = p.entry_id WHERE e.text = 'With a picture' AND e.family_id = '${family}' LIMIT 1`)
    check("photos are the family's own", (await nobody.api('GET', `/photos/${photo}`)).status() === 404)
    const there = await p.api('GET', `/photos/${photo}`)
    check('as a JPEG', there.status() === 200 && there.headers()['content-type'] === 'image/jpeg', there.status())
    const entry = sql(`SELECT id FROM sayings.entries WHERE text = 'With a picture' AND family_id = '${family}'`)
    const again = await p.api('PUT', `/api/families/${family}/entries/${entry}/photos/${photo}`, { kind: 'image/jpeg', size: 5 })
    check('saying a photo arrived twice keeps one', again.ok() && count() === '3', again.status())
    check('not something else', (await p.api('POST', `/api/families/${family}/entries/${moon}/photos`, { kind: 'text/html', size: 5 })).status() === 400)
    check("nor one that didn't arrive", (await p.api('PUT', `/api/families/${family}/entries/${moon}/photos/${moon}`, { kind: 'image/png', size: 5 })).status() === 400)
    const ticket = await (await p.api('POST', `/api/families/${family}/entries/${moon}/photos`, { kind: 'image/png', size: 5 })).json()
    check('nor a bigger one than was said', (await fetch(ticket.url, { method: 'PUT', body: 'x'.repeat(50), headers: { 'content-type': 'image/png' } })).status === 403)
    await p.locator('article', { hasText: 'With a picture' }).getByRole('button', { name: 'Delete' }).click()
    await until('asks first, saying its photos go too', has(p, 'Delete this saying?', 'Its photos go too.'))
    await yes(p)
    await until('deleting it deletes them', () => count() === '0')
    // Its old link can go on working for a while, from a copy near here, so ask whether the file is there.
    await until('from the bucket too', async () => (await p.api('PUT', `/api/families/${family}/entries/${moon}/photos/${photo}`, { kind: 'image/jpeg', size: 5 })).status() === 400)

    // A photo can be a saying on its own, without words; nothing at all can't.
    const bare = () => sql(`SELECT count(*) FROM sayings.entries e JOIN sayings.photos p ON p.entry_id = e.id WHERE e.text = '' AND e.family_id = '${family}'`)
    const none = await p.api('POST', `/api/families/${family}/entries`, { id: crypto.randomUUID(), text: '  ' })
    check('nothing at all is refused', none.status() === 400 && (await none.text()).includes('Write something'), none.status())
    check('and so are words with no photos, when blank', sql(`SELECT count(*) FROM sayings.entries WHERE text = '' AND family_id = '${family}'`) === '0')
    await write(p, '', () => p.locator('dialog.sheet input[type=file]').setInputFiles(picture))
    await until('saved with only its photo', has(p, '1 photo'), LONG)
    await until('and in the database', () => bare() === '1', LONG)
    check('with no quote', await p.locator('article', { hasText: '1 photo' }).locator('blockquote').count() === 0)
    await shot(p, 'sayings-next-photo-only')
    await write(p, '')
    await nap(300)
    check('no words and no photo writes nothing', sql(`SELECT count(*) FROM sayings.entries WHERE text = '' AND family_id = '${family}'`) === '1')
    await p.locator('article', { hasText: '1 photo' }).getByRole('button', { name: 'Delete' }).click()
    await yes(p)
    await until('and it deletes like any other', () => bare() === '0')
    // When its photo doesn't reach the bucket, a saying of only a photo has nothing, so it's taken back off. The page tries four
    // times, waiting 2, 4 and 6 s between, and a browser may try again by itself as well, so the bucket refuses them all.
    hold.refuse = Infinity
    await write(p, '', () => p.locator('dialog.sheet input[type=file]').setInputFiles(picture))
    await until("a photo that didn't go says so", has(p, "The photos didn't go, so nothing was saved. Try again."), 12_000 + 2 * LONG)
    await until('and leaves no blank saying behind', () => sql(`SELECT count(*) FROM sayings.entries WHERE text = '' AND family_id = '${family}'`) === '0', LONG)
    check('nor one on the page', await p.locator('article', { hasText: '1 photo' }).count() === 0)
    await shot(p, 'sayings-next-photo-only-failed')
    hold.refuse = 0
    await p.getByRole('link', { name: 'Family, kids and sharing' }).click()
    await until('back to settings', has(p, 'People'))
  }

  // Another family sees them once it's offered and accepted.
  const share = await link(p, 'Share ours with another family')
  const bo = await person('sayings', `bo@${at}`, HOME)
  await until('another family', has(bo, "Start your family's sayings"))
  check('is started', (await bo.api('POST', '/api/families', { name: BOS, kids: [] })).status() === 200)
  await bo.goto(bo.site + invited(share))
  await until('is offered them', has(bo, `Include ${LUNAS}`))
  await press(bo, `Include ${LUNAS}'s sayings`)
  await until('and has them in its archive', has(bo, `From ${LUNAS}`))
  const seen = await (await bo.api('GET', '/api/view')).json()
  check('without photos, or a way to delete them', seen.entries.length === 2 && seen.entries.every(e => !e.photos.length && !e.mine), seen.entries)
  check('nor a button to', await bo.getByRole('button', { name: 'Delete' }).count() === 0)
  await bo.getByRole('link', { name: 'Family, kids and sharing' }).click()
  await until('listed', has(bo, `${LUNAS} (2)`))
  await bo.getByRole('link', { name: new RegExp(LUNAS) }).click()
  await until('their list', has(bo, `From ${LUNAS}`, 'Clouds', 'The moon'))
  await bo.getByRole('link', { name: '‹ Family' }).click()
  await press(bo, `Stop seeing ${LUNAS}`)
  await yes(bo)
  await until('and can stop', async () => !(await words(bo)).includes(`${LUNAS} (2)`))
  check('in the database too', sql(`SELECT count(*) FROM sayings.shares WHERE from_family = '${family}'`) === '0')

  await p.goto(p.site + HOME + '?show=all')
  await until('all of them again', has(p, 'Clouds', 'The moon'))
  const deletes = await p.getByRole('button', { name: 'Delete' }).count()
  check('two to delete', deletes === 2, deletes)
  await p.getByRole('button', { name: 'Delete' }).first().click()
  await yes(p)
  await until('deletes the newest', () => sql(`SELECT count(*) FROM sayings.entries WHERE family_id = '${family}'`) === '1')
  await until('and it leaves the screen', async () => !(await words(p)).includes('Clouds'))

  // The last one in a family can't leave it; anyone else can.
  await dee.getByRole('link', { name: 'Family, kids and sharing' }).click()
  await until("the other member's settings", has(dee, `dee@${at} (you)`))
  await press(dee, 'Leave')
  await yes(dee)
  await until('leaves', has(dee, 'Ask someone in your family for a link'))
  check('the last member stays', (await p.api('POST', `/api/families/${family}/members/remove`, { email: ANA })).status() === 409)

  // Kept apart from the canvas page's caches.
  await until('the worker kept the view', () => p.evaluate(async () => !!(await (await caches.open('sayings-next-data')).match('/api/view'))))
  check('the canvas page and this one keep their own caches', (await p.evaluate(() => caches.keys())).every(k => k.startsWith('sayings-next-') || k.startsWith('release-')))
  await moved(await person('sayings', ANA, HOME))
  // The address Sayings had before it had a domain of its own leads to this one.
  await oldSayings('localhost')
  await press(p, 'Account')
  await until('the menu', () => p.isVisible('#account >> text=Sign out'))
  check('all apps are a step away', await p.isVisible('#account >> text=All apps'))
  await p.keyboard.press('Escape')

  // Signing out discards what's waiting: written with no signal, then signed out, it's never sent.
  await p.goto(p.site + HOME)
  await until('home', has(p, 'The moon'))
  await ready(p)
  await down()
  await write(p, 'Never sent.')
  await until('waiting to be sent', async () => /1 waiting/.test(await status(p)))
  const warned = new Promise(r => p.once('dialog', async d => { r(d.message()); await d.accept() }))
  await press(p, 'Account')
  await p.click('#account >> text=Sign out')
  check('warns before losing the change, and goes on when told to', (await warned).includes("1 change hasn't been saved"))
  await nap(1500)
  await up()
  await nap(2500)
  check('and never sent', sql(`SELECT count(*) FROM sayings.entries WHERE text = 'Never sent.'`) === '0')
  // Signing out reached no server, so it's finished now.
  await p.goto(p.site + '/auth/logout')
  await p.goto(p.site + HOME)
  await until('asks to sign in', has(p, "Sign in to see your family's sayings."))
  check('the queue and the kept view are gone', await p.evaluate(async () => !(await caches.match('/api/view', { cacheName: 'sayings-next-data' })) && (await (await fetch('/api/families/?queued')).json()).waiting === 0))
  const left = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('sayings.kept.') && k !== 'sayings.kept.apps'))
  check('nothing remembered of who was here', left.length === 0, left)
  await down()
  await p.reload()
  await until('offline, still nothing', has(p, "No connection, and your sayings aren't on this device yet."))
  await up()

  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM sayings.families WHERE name IN ('${LUNAS}', '${BOS}'); DELETE FROM auth.grants WHERE email LIKE '%@${at}'`)
}, 180_000)
