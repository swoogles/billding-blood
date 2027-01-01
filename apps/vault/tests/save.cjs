// Keeping a Vault video on this device (V13, apps/vault/public/keep.js), for a member and for a named recipient: the choices each is
// given; a copy made in this browser and then played from it with no request to the bucket; a repeated Save that offers the copy
// there is; reconnecting after a reload; pause and resume; cancel; remove; low space; a denial in the middle of a save; and sign-out
// clearing what was kept. Chromium keeps copies. WebKit has no storage for them here, so there Save is the browser's own download, and
// nothing is kept. Synthetic media only: e2e/colour-bars.webm (20 s, with sound) is played; random bytes are kept, and never played.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/save.cjs     (BROWSER=webkit)
const crypto = require('crypto'), fs = require('fs'), path = require('path')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, held, hold, bucketStats, resetBucketStats, signOut, serverErrors, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')

const WEBKIT = process.env.BROWSER === 'webkit'
const BARS = fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm'))
// Two whole parts and a little more, so that a save has a part to pause in and a part to go on from.
const PART = 8 * 1024 * 1024, BIG_SIZE = 2 * PART + 17
const ITEM = '00000000-0000-4000-8000-0000000000d1', BIG = '00000000-0000-4000-8000-0000000000d2'
const MEMBER = 'ana@example.com', RECIPIENT = 'bo@example.com'
const GRANT = crypto.randomUUID(), GRANT_BIG = crypto.randomUUID()
const KEY = id => `local/vault/originals/${id}`

const panel = p => p.locator('dialog#keep')
const choice = (p, name) => panel(p).getByRole('button', { name, exact: true })
const said = p => panel(p).locator('[role=status]').innerText().catch(() => '')
const shown = p => panel(p).isVisible().catch(() => false)
const tile = (p, name) => p.locator('button.tile', { hasText: name }).first().click()
// The player as the page has it: whether it plays from a copy (a blob) and where it is.
const film = p => p.evaluate(() => {
  const v = document.querySelector('#film video')
  return v ? { local: v.src.startsWith('blob:'), paused: v.paused, t: v.currentTime, ready: v.readyState } : null
})
const playing = async p => (await film(p))?.ready > 2 && !(await film(p)).paused && (await film(p)).t > .3
// What this browser keeps: the copy files, and the records of them. Nothing is opened that isn't there already.
const kept = p => p.evaluate(async () => {
  let files = 0, records = 0
  try { for await (const _ of (await (await navigator.storage.getDirectory()).getDirectoryHandle('local-media')).keys()) files++ } catch {}
  if ((await indexedDB.databases()).some(d => d.name === 'local-media')) {
    records = await new Promise(done => {
      const r = indexedDB.open('local-media')
      r.onerror = () => done(0)
      r.onsuccess = () => {
        const db = r.result
        try { const q = db.transaction('records').objectStore('records').count(); q.onsuccess = () => { db.close(); done(q.result) } } catch { db.close(); done(0) }
      }
    })
  }
  return { files, records }
})
const nothingKept = async p => JSON.stringify(await kept(p)) === '{"files":0,"records":0}'
// Shuts whatever is open over the page: the player, then the choices.
async function closeAll(p) {
  if (await shown(p)) await choice(p, 'Close').click()
  if (await p.locator('#film').count()) await p.locator('#film header button', { hasText: '✕' }).click()
  await until('nothing is open over the page', async () => !(await p.locator('#film').count()) && !(await shown(p)), LONG)
}

run(async person => {
  sql('DELETE FROM vault.video_grants; DELETE FROM vault.clips; DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  held.set(KEY(ITEM), { type: 'video/webm', bytes: BARS })
  held.set(KEY(BIG), { type: 'video/webm', bytes: crypto.randomBytes(BIG_SIZE) })
  // Both are multipart originals (a version each), so they can be kept. The big one is never played.
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, width, height, seconds, multipart_complete) VALUES
    ('${ITEM}', 'video', 'video/webm', ${BARS.length}, 'bars.webm', '${MEMBER}', 320, 240, 20, true),
    ('${BIG}', 'video', 'video/webm', ${BIG_SIZE}, 'long.webm', '${MEMBER}', 320, 240, 20, true)`)

  // The member. Every request for the video's media is listed, so a stream or a save can be told from the rest.
  const member = await person('vault', MEMBER, HOME)
  const media = []
  member.on('request', r => { if (/\/media\?use=/.test(r.url())) media.push(r.url()) })
  await fingerprint(member)
  await until('locked, it offers to set up a fingerprint first', has(member, 'Locked', 'Set up fingerprint'))
  await press(member, 'Set up fingerprint')
  await until('the timeline has both videos', has(member, 'bars.webm', 'long.webm'), LONG * 2)

  // Opening a video asks for its descriptor only: its choices come up, and the bucket hears nothing.
  await tile(member, 'bars.webm')
  await until('its choices come up before anything is streamed', () => choice(member, 'Watch now').isVisible(), LONG)
  check('Watch now and Download are offered, and Use a file', await choice(member, 'Watch now').count() === 1 && await choice(member, 'Download').count() === 1 &&
    await choice(member, 'Use a file you have…').count() === 1)
  check('Keep in this browser is offered only where this browser keeps copies', await choice(member, 'Keep in this browser').count() === (WEBKIT ? 0 : 1))
  check('nothing has been asked of the bucket for it', bucketStats(KEY(ITEM)).requests === 0 && media.length === 0, { media })

  if (WEBKIT) {
    // WebKit has no storage for copies here, so Save is the browser's own download, under the video's name, and nothing is kept.
    const downloading = member.waitForEvent('download', { timeout: LONG * 2 })
    await choice(member, 'Download').click()
    const got = await downloading
    check('WebKit saves by the browser download, as its name', got.suggestedFilename() === 'bars.webm', got.suggestedFilename())
    await until('it says the browser has it', async () => (await said(member)).includes('Sent to your browser to download'), LONG)
    check('and keeps nothing here', await nothingKept(member))
    await choice(member, 'Close').click()
  } else {
    // Keep in this browser: made from the bucket into this browser's own storage, and then it's the copy that plays.
    await choice(member, 'Keep in this browser').click()
    await until('kept in this browser', async () => (await said(member)).includes('Kept in this browser'), LONG * 2)
    check('made from the bucket, and kept as one copy', bucketStats(KEY(ITEM)).requests >= 1 && JSON.stringify(await kept(member)) === '{"files":1,"records":1}', { stats: bucketStats(KEY(ITEM)), kept: await kept(member) })

    // Played from the copy: it plays, and no request reaches the bucket for it, nor is anything streamed.
    resetBucketStats(KEY(ITEM))
    const before = media.length
    await choice(member, 'Play saved copy').click()
    await until('it plays from the copy in this browser', async () => (await film(member))?.local && await playing(member), LONG)
    check('with zero requests to the bucket and no stream', bucketStats(KEY(ITEM)).requests === 0 && media.length === before, { stats: bucketStats(KEY(ITEM)), media: media.slice(before) })
    await closeAll(member)

    // After a reload the copy is still there: it plays at once, with no request to the bucket.
    await member.reload()
    await until('the reloaded page is back on its timeline', has(member, 'bars.webm'), LONG * 2)
    resetBucketStats(KEY(ITEM))
    await tile(member, 'bars.webm')
    await until('after a reload it plays its copy, at once', async () => (await film(member))?.local && await playing(member), LONG * 2)
    check('with zero requests to the bucket after reconnecting', bucketStats(KEY(ITEM)).requests === 0)

    await closeAll(member)

    // A repeated Save offers the copy there is, and does not keep another: from the player's More.
    await tile(member, 'bars.webm')
    await until('it plays its copy again', async () => (await film(member))?.local, LONG)
    await member.locator('#film button.more').click()
    await member.locator('#film .more-sheet button', { hasText: 'Save to device' }).click()
    await until('it offers the copy it has, not another', async () => await choice(member, 'Play saved copy').count() === 1 && await choice(member, 'Keep in this browser').count() === 0, LONG)
    await choice(member, 'Remove copy').click()
    await until('removed from this browser', async () => (await said(member)).includes('Removed from this browser'), LONG)
    check('removing it leaves nothing kept here, and the video itself is untouched', await nothingKept(member) && await member.locator('button.tile', { hasText: 'bars.webm' }).count() === 1)

    // A file the person has, picked here, isn't checked against a copy there isn't: it plays for this visit only, from its own link.
    await panel(member).locator('input[type=file]').setInputFiles(path.join(__dirname, '../../../e2e/colour-bars.webm'))
    await until('the file is not checked, and it can play for this visit', async () => (await said(member)).includes('checked this file') && await choice(member, 'Play without checking').count() === 1, LONG)
    resetBucketStats(KEY(ITEM))
    await choice(member, 'Play without checking').click()
    await until('the file plays, from its own link', async () => (await film(member))?.local && await playing(member), LONG)
    check('with no request to the bucket, and nothing kept', bucketStats(KEY(ITEM)).requests === 0 && await nothingKept(member))
    await closeAll(member)

    // A large copy, paused in the middle: what was kept stays, and resuming goes on from there.
    hold.halfway = BIG
    await tile(member, 'long.webm')
    await until('its choices come up', () => choice(member, 'Watch now').isVisible(), LONG)
    await choice(member, 'Keep in this browser').click()
    await until('saving: it can be paused', () => choice(member, 'Pause').isVisible(), LONG)
    await choice(member, 'Pause').click()
    await until('paused, and says how far it got', async () => (await said(member)).startsWith('Paused at'), LONG * 2)
    hold.halfway = ''
    resetBucketStats(KEY(BIG))
    await choice(member, 'Resume').click()
    await until('resumed, and kept', async () => (await said(member)).includes('Kept in this browser'), LONG * 3)
    const parts = bucketStats(KEY(BIG)).ranges
    check('resuming asks for every part it still needs, in order', ['0', `${PART}`, `${2 * PART}`].every(from => parts.some(r => r.startsWith(`bytes=${from}-`))), parts)
    check('and the copy is whole, joined into one file', JSON.stringify(await kept(member)) === '{"files":1,"records":1}', await kept(member))
    await choice(member, 'Remove copy').click()
    await until('removed', async () => (await said(member)).includes('Removed from this browser'), LONG)

    // Cancelled: it says so, and nothing is kept.
    hold.halfway = BIG
    await choice(member, 'Keep in this browser').click()
    await until('saving again', () => choice(member, 'Cancel').isVisible(), LONG)
    await choice(member, 'Cancel').click()
    hold.halfway = ''
    await until('cancelled, nothing kept', async () => (await said(member)).includes('Cancelled. Nothing was kept.'), LONG * 2)
    check('and nothing is kept', await nothingKept(member))

    // Low space: the browser has no room for the copy, so it says so and keeps nothing.
    await member.evaluate(() => Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: 1000, usage: 0 }) }))
    await choice(member, 'Keep in this browser').click()
    await until('no room, said so', async () => (await said(member)).includes('room in this browser'), LONG)
    check('and nothing is kept', await nothingKept(member))
    await member.evaluate(() => delete navigator.storage.estimate)

    // Denied in the middle of a save: the video is taken from the vault while its parts are still coming. Its parts stop,
    // nothing is kept, and the page says the video isn't there.
    hold.halfway = BIG
    await choice(member, 'Keep in this browser').click()
    await until('saving, with a part to go', () => choice(member, 'Pause').isVisible(), LONG)
    sql(`UPDATE vault.items SET deleted_at = now() WHERE id = '${BIG}'`)
    hold.signedAfter = (Math.floor(Date.now() / 1000) + 1) * 1000
    hold.halfway = ''
    await until('denied: the page says the video isn\'t there', has(member, "That video isn't there any more."), LONG * 2)
    check('the save stops, with nothing kept', !(await shown(member)) && await nothingKept(member))
    hold.signedAfter = 0
    sql(`UPDATE vault.items SET deleted_at = NULL WHERE id = '${BIG}'`)
    await until('back on the timeline', has(member, 'long.webm'), LONG * 2)

    // Sign-out: the copy goes with the account, and nothing of it is left on this browser.
    await tile(member, 'bars.webm')
    await until('its choices come up', () => choice(member, 'Watch now').isVisible(), LONG)
    await choice(member, 'Keep in this browser').click()
    await until('kept again', async () => (await said(member)).includes('Kept in this browser'), LONG * 2)
    await closeAll(member)
    check('before signing out, one copy is kept', JSON.stringify(await kept(member)) === '{"files":1,"records":1}')
    await Promise.all([member.waitForNavigation({ waitUntil: 'domcontentloaded' }), signOut(member)])
    check('signing out clears every copy this browser kept', await nothingKept(member), await kept(member))
  }

  // A named recipient: the same choices on their page, with Watch playing the copy there is and Save offering the choices.
  sql(`INSERT INTO vault.video_grants (id, item_id, recipient, made_by, made_at, expires_at) VALUES
    ('${GRANT}', '${ITEM}', '${RECIPIENT}', '${MEMBER}', now(), now() + interval '1 hour'),
    ('${GRANT_BIG}', '${BIG}', '${RECIPIENT}', '${MEMBER}', now(), now() + interval '1 hour')`)
  const bo = await person('vault', RECIPIENT, `/watch/${GRANT}`)
  await until('their page offers Watch and Save', async () => !(await bo.locator('#watch').isDisabled()) && (await bo.locator('#save').textContent()).includes('Save to device'), LONG * 2)
  await bo.locator('#save').click()
  await until('their choices come up', () => choice(bo, 'Watch now').isVisible(), LONG)
  check('their choices offer Keep only where this browser keeps copies', await choice(bo, 'Keep in this browser').count() === (WEBKIT ? 0 : 1))
  if (WEBKIT) {
    const downloading = bo.waitForEvent('download', { timeout: LONG * 2 })
    await choice(bo, 'Download').click()
    check('WebKit saves their original by the browser download, as its name', (await downloading).suggestedFilename() === 'bars.webm')
    await choice(bo, 'Close').click()
  } else {
    await choice(bo, 'Keep in this browser').click()
    await until('kept for them', async () => (await said(bo)).includes('Kept in this browser'), LONG * 2)
    await choice(bo, 'Close').click()
    resetBucketStats(KEY(ITEM))
    await bo.locator('#watch').click()
    await until('Watch plays their copy', async () => (await film(bo))?.local && await playing(bo), LONG * 2)
    check('with zero requests to the bucket', bucketStats(KEY(ITEM)).requests === 0)
    await closeAll(bo)

    // Low space on their page, then a revocation in the middle of their save: the save stops, and nothing is kept.
    const big = await person('vault', RECIPIENT, `/watch/${GRANT_BIG}`)
    await until('their other page offers Save', async () => (await big.locator('#save').textContent()).includes('Save to device'), LONG * 2)
    await big.evaluate(() => Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: 1000, usage: 0 }) }))
    await big.locator('#save').click()
    await choice(big, 'Keep in this browser').click()
    await until('no room, said so', async () => (await said(big)).includes('room in this browser'), LONG)
    check('with nothing kept', await nothingKept(big))
    await big.evaluate(() => delete navigator.storage.estimate)
    await choice(big, 'Close').click()

    // Its choices again, from Save, for the save that's denied.
    await big.locator('#save').click()
    await until('their choices come up again', () => choice(big, 'Watch now').isVisible(), LONG)
    hold.halfway = BIG
    await choice(big, 'Keep in this browser').click()
    await until('saving, with a part to go', () => choice(big, 'Pause').isVisible(), LONG)
    sql(`UPDATE vault.video_grants SET revoked_at = now() WHERE id = '${GRANT_BIG}'`)
    hold.signedAfter = (Math.floor(Date.now() / 1000) + 1) * 1000
    hold.halfway = ''
    await until('access has ended, and Save is off', async () => (await big.locator('#status').textContent()).includes('Access to this video has ended') && await big.locator('#save').isDisabled(), LONG * 2)
    check('the save stops, with nothing kept', !(await shown(big)) && await nothingKept(big))
    hold.signedAfter = 0
  }

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 280_000)
