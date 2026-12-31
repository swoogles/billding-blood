// Sayings in a browser: families, writing one down with no signal, invites, sharing, and who sees what.
const { run, up, down, hold, sql, nap, check, until, tree, tap, status, shot, ready, serverErrors, oldSayings, LONG } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, LUNAS = `Lunas ${n}`, BOS = `Bos ${n}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const write = async (p, text, extra) => {
  await tap(p, 'Write one down')
  await p.fill('dialog textarea', text)
  if (extra) await extra()
  await p.click('dialog [value=ok]')
}
const yes = async p => { await p.waitForSelector('dialog button.danger'); await p.click('dialog button.danger') }

run(async person => {
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'group:family', 'test'), ('bo@${at}', 'group:family', 'test') ON CONFLICT DO NOTHING`)
  const signedOut = await person('sayings', '')
  await until('asks someone new to sign in', has(signedOut, 'Sign in'))
  const nobody = await person('sayings', `cy@${at}`)
  await until("someone uninvited can't start a family", has(nobody, 'invite-only'))
  check('nor by asking the server', (await nobody.api('POST', '/api/families', { name: 'X' })).status() === 403)

  const p = await person('sayings', ANA)
  await until('welcome', has(p, "Start your family's sayings"))
  await tap(p, "Start your family's sayings")
  const boxes = p.locator('dialog .fields input')
  await boxes.nth(0).fill(LUNAS); await boxes.nth(1).fill('Sol'); await boxes.nth(2).fill('2024-01-05')
  await shot(p, 'sayings-start')
  await p.click('dialog [value=ok]')
  await until('a family of its own', has(p, "Sol's sayings", 'Nothing written down yet'))
  await write(p, 'The moon is following us.\nStill.', () => p.getByLabel('Your name').fill('Mama'))
  await until('saved', has(p, 'Saved', 'The moon is following us.', 'written by Mama', 'years, '))
  await until('and in the database', () => sql(`SELECT text FROM sayings.entries WHERE author_email = '${ANA}'`).startsWith('The moon'))
  await shot(p, 'sayings-home')

  await tap(p, 'Family, kids')
  await until('settings', has(p, 'People', `${ANA} (you)`, 'Born Jan 5, 2024'))
  await tap(p, 'Add a kid')
  await p.locator('dialog .fields input').nth(0).fill('Pia')
  await p.click('dialog [value=ok]')
  await until('a second kid', has(p, 'Pia'))
  await shot(p, 'sayings-settings')
  await ready(p)

  await down()
  await p.goto(p.site + '/')
  await until('opens with the server gone', has(p, "Sol & Pia's sayings", 'The moon'))
  await write(p, 'Clouds are sky pillows.', () => p.locator('dialog select').selectOption('Pia'))
  await until('shown before the server has it', has(p, 'Just now · Pia', 'Clouds are sky pillows.'))
  await until('and waiting', async () => /1 waiting/.test(await status(p)))
  await shot(p, 'sayings-waiting')
  await nap(2500)
  await up()
  await until('sent once the server is back', () => sql(`SELECT c.name FROM sayings.entries e JOIN sayings.children c ON c.id = e.child_id WHERE e.text LIKE 'Clouds%' AND e.author_email = '${ANA}'`) === 'Pia', LONG)
  check('with the time it was written', sql(`SELECT now() - created_at > interval '2 seconds' FROM sayings.entries WHERE text LIKE 'Clouds%' AND author_email = '${ANA}'`) === 't')
  await until('nothing waiting', async () => await status(p) === '')

  await tap(p, 'See all 2 sayings')
  await until('all of them', has(p, 'Clouds', 'The moon'))
  await p.fill('#add input', 'PILLOWS')
  await until('a search', async () => { const t = await tree(p); return t.includes('1 of 2') && !t.includes('The moon') })
  await shot(p, 'sayings-search')
  await p.goBack()

  // Someone joins by a link, which then stops working.
  const link = async (p, what) => {
    const before = await tree(p)
    await tap(p, what)
    let found
    await until(`a link: ${what}`, async () => { const t = await tree(p); found = t.match(/http:\S+\/invite\/[\w-]+/)?.[0]; return found && !before.includes(found) })
    return new URL(found).pathname
  }
  await tap(p, 'Family, kids')
  await until('settings again', has(p, 'People'))
  const join = await link(p, 'Invite someone to the family')
  await shot(p, 'sayings-link')
  const dee = await person('sayings', `dee@${at}`, join)
  await until('the link says whose', has(dee, `Join ${LUNAS}`))
  await shot(dee, 'sayings-invite')
  await tap(dee, `Join ${LUNAS}`)
  await until('and lets them in', has(dee, "Sol & Pia's sayings", 'written by Mama'))
  await nobody.goto(nobody.site + join)
  await until('once', has(nobody, 'already been used'))
  check("nor can they get in without it", (await nobody.api('POST', `${join.replace('/invite', '/api/invites')}/accept`, {})).status() === 410)

  // Only the writer can delete one, and not while it has photos.
  const family = sql(`SELECT id FROM sayings.families WHERE name = '${LUNAS}'`), moon = sql(`SELECT id FROM sayings.entries WHERE text LIKE 'The moon%' AND author_email = '${ANA}'`)
  check("another member can't delete it", (await dee.api('DELETE', `/api/families/${family}/entries/${moon}`)).status() === 403)
  check("someone else can't see the family", (await nobody.api('PUT', `/api/families/${family}`, { name: 'Mine' })).status() === 404 && !(await (await nobody.api('GET', `/api/view/${family}`)).text()).includes('moon'))

  // Photos, in the harness's bucket, or the real one under local/ when its settings are here.
  {
    const picture = { name: 'moon.png', mimeType: 'image/png', buffer: await p.screenshot() }
    await p.goto(p.site + '/')
    await until('home again', has(p, 'Write one down'))
    await write(p, 'With a picture', () => p.setInputFiles('dialog input[type=file]', picture))
    await until('saved with its photo', has(p, 'With a picture', '1 photo'), LONG)
    const count = () => sql(`SELECT count(*) FROM sayings.photos p JOIN sayings.entries e ON e.id = p.entry_id WHERE e.text = 'With a picture' AND e.family_id = '${family}'`)
    check('in the database', count() === '1')
    await tap(p, '1 photo')
    await until('and it opens', () => p.evaluate(() => document.querySelector('#photos img')?.complete && document.querySelector('#photos img').naturalWidth > 100))
    await shot(p, 'sayings-photo')
    await p.click('#photos button')
    await tap(p, 'Add')
    check('one more can be added', await p.waitForSelector('dialog[open] input[type=file]').then(() => true))
    await p.setInputFiles('dialog input[type=file]', [picture, picture])
    await p.click('dialog [value=ok]')
    await until('or two', has(p, '3 photos'), LONG)
    await shot(p, 'sayings-with-photos')
    const photo = sql(`SELECT p.id FROM sayings.photos p JOIN sayings.entries e ON e.id = p.entry_id WHERE e.text = 'With a picture' AND e.family_id = '${family}' LIMIT 1`)
    check("photos are the family's own", (await nobody.api('GET', `/photos/${photo}`)).status() === 404)
    const there = (await p.api('GET', `/photos/${photo}`))
    check('as a JPEG', there.status() === 200 && there.headers()['content-type'] === 'image/jpeg', there.status())
    const entry = sql(`SELECT id FROM sayings.entries WHERE text = 'With a picture' AND family_id = '${family}'`)
    const again = await p.api('PUT', `/api/families/${family}/entries/${entry}/photos/${photo}`, { kind: 'image/jpeg', size: 5 })
    check('saying a photo arrived twice keeps one', again.ok() && count() === '3', again.status())
    check('not something else', (await p.api('POST', `/api/families/${family}/entries/${moon}/photos`, { kind: 'text/html', size: 5 })).status() === 400)
    check("nor one that didn't arrive", (await p.api('PUT', `/api/families/${family}/entries/${moon}/photos/${moon}`, { kind: 'image/png', size: 5 })).status() === 400)
    const ticket = await (await p.api('POST', `/api/families/${family}/entries/${moon}/photos`, { kind: 'image/png', size: 5 })).json()
    check('nor a bigger one than was said', (await fetch(ticket.url, { method: 'PUT', body: 'x'.repeat(50), headers: { 'content-type': 'image/png' } })).status === 403)
    await tap(p, 'Delete')
    await yes(p)
    await until('deleting it deletes them', () => count() === '0')
    // Its old link can go on working for a while, from a copy near here, so ask whether the file is there.
    await until('from the bucket too', async () => (await p.api('PUT', `/api/families/${family}/entries/${moon}/photos/${photo}`, { kind: 'image/jpeg', size: 5 })).status() === 400)

    // A photo can be a saying on its own, without words; nothing at all can't.
    const bare = () => sql(`SELECT count(*) FROM sayings.entries e JOIN sayings.photos p ON p.entry_id = e.id WHERE e.text = '' AND e.family_id = '${family}'`)
    const none = await p.api('POST', `/api/families/${family}/entries`, { id: crypto.randomUUID(), text: '  ' })
    check('nothing at all is refused', none.status() === 400 && (await none.text()).includes('Write something'), none.status())
    check('and so are words with no photos, when blank', sql(`SELECT count(*) FROM sayings.entries WHERE text = '' AND family_id = '${family}'`) === '0')
    await write(p, '', () => p.setInputFiles('dialog input[type=file]', picture))
    await until('saved with only its photo', has(p, '1 photo'), LONG)
    await until('and in the database', () => bare() === '1', LONG)
    check('with no quote marks', !(await tree(p)).includes('“”'))
    await shot(p, 'sayings-photo-only')
    await write(p, '')
    check('no words and no photo writes nothing', sql(`SELECT count(*) FROM sayings.entries WHERE text = '' AND family_id = '${family}'`) === '1')
    await tap(p, 'Delete')
    await yes(p)
    await until('and it deletes like any other', () => bare() === '0')
    // When its photo doesn't reach the bucket, a saying of only a photo has nothing, so it's taken back off. The page tries four
    // times, waiting 2, 4 and 6 s between, and Chromium tries again by itself as well, so the bucket refuses them all.
    hold.refuse = Infinity
    await write(p, '', () => p.setInputFiles('dialog input[type=file]', picture))
    await until("a photo that didn't go says so", has(p, "The photos didn't go, so nothing was saved. Try again."), 12_000 + 2 * LONG)
    await until('and leaves no blank saying behind', () => sql(`SELECT count(*) FROM sayings.entries WHERE text = '' AND family_id = '${family}'`) === '0', LONG)
    check('nor one on the page', !(await tree(p)).includes('1 photo'))
    await shot(p, 'sayings-photo-only-failed')
    hold.refuse = 0
    await tap(p, 'Family, kids')
    await until('back to settings', has(p, 'People'))
  }

  // Another family sees them once it's offered and accepted.
  const share = await link(p, 'Share ours with another family')
  const bo = await person('sayings', `bo@${at}`)
  await until('another family', has(bo, "Start your family's sayings"))
  check('is started', (await bo.api('POST', '/api/families', { name: BOS, kids: [] })).status() === 200)
  await bo.goto(bo.site + share)
  await until('is offered them', has(bo, `Include ${LUNAS}`))
  await tap(bo, `Include ${LUNAS}`)
  await until('and has them in its archive', has(bo, `From ${LUNAS}`))
  const seen = await (await bo.api('GET', '/api/view')).json()
  check('without photos, or a way to delete them', seen.entries.length === 2 && seen.entries.every(e => !e.photos.length && !e.mine), seen.entries)
  await tap(bo, 'Family, kids')
  await until('listed', has(bo, `${LUNAS}  (2)`))
  await tap(bo, 'Stop')
  await yes(bo)
  await until('and can stop', async () => !(await tree(bo)).includes(`${LUNAS}  (2)`))
  check('in the database too', sql(`SELECT count(*) FROM sayings.shares WHERE from_family = '${family}'`) === '0')

  await p.goto(p.site + '/?show=all')
  await until('all of them again', has(p, 'Clouds', 'The moon'))
  const card = await p.locator('#access [aria-label=Delete]').count()
  check('two to delete', card === 2, card)
  await tap(p, 'Delete')
  await yes(p)
  await until('deletes the newest', () => sql(`SELECT count(*) FROM sayings.entries WHERE family_id = '${family}'`) === '1')
  await until('and it leaves the screen', async () => !(await tree(p)).includes('Clouds'))

  // The last one in a family can't leave it; anyone else can.
  await tap(dee, 'Family, kids')
  await until("the other member's settings", has(dee, `dee@${at} (you)`))
  await tap(dee, 'Leave')
  await yes(dee)
  await until('leaves', has(dee, 'Ask someone in your family for a link'))
  check('the last member stays', (await p.api('POST', `/api/families/${family}/members/remove`, { email: ANA })).status() === 409)
  await oldSayings('localhost')
  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM sayings.families WHERE name IN ('${LUNAS}', '${BOS}'); DELETE FROM auth.grants WHERE email LIKE '%@${at}'`)
})
