// Confirm the download size, save and play, reopen without traffic, remove, pause, resume, cancel,
// diagnose storage failures, and stop on revocation. WebKit here lacks a writable private filesystem.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/save.cjs     (BROWSER=webkit)
const crypto = require('crypto'), fs = require('fs'), path = require('path')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, held, hold, bucketStats, resetBucketStats, signOut, serverErrors, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')
const { KEY, panel, choice, removeCopy, said, shown, tile, film, playing, kept, nothingKept, closeAll } = require('./lib/keeping.cjs')

const WEBKIT = process.env.BROWSER === 'webkit'
const BARS = fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm'))
// Two whole parts and a little more, so that a save has a part to pause in and a part to go on from.
const PART = 8 * 1024 * 1024, BIG_SIZE = 2 * PART + 17
const ITEM = '00000000-0000-4000-8000-0000000000d1', BIG = '00000000-0000-4000-8000-0000000000d2'
const MEMBER = 'ana@example.com', RECIPIENT = 'bo@example.com'
const GRANT = crypto.randomUUID(), GRANT_BIG = crypto.randomUUID()

run(async person => {
  sql('DELETE FROM vault.video_grants; DELETE FROM vault.clips; DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  held.set(KEY(ITEM), { type: 'video/webm', bytes: BARS })
  held.set(KEY(BIG), { type: 'video/webm', bytes: Buffer.concat([BARS, Buffer.alloc(BIG_SIZE - BARS.length)]) })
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
  if (WEBKIT) {
    await until('unsupported storage explains the browser requirement', async () => (await said(member)).includes('Safari 26'), LONG)
    check('no video download or stream', !media.length && !bucketStats(KEY(ITEM)).requests)
    await closeAll(member)
  } else {
    await until('confirm before transferring', () => choice(member, 'Keep in this browser').isVisible(), LONG)
    check('only save or close, with the size and cellular warning', (await panel(member).locator('button').allInnerTexts()).join() === 'Keep in this browser,Close' &&
      (await said(member)).includes('134 kB') && (await said(member)).includes('mobile data'))
    await closeAll(member)
    check('declining costs no video data', !media.length && !bucketStats(KEY(ITEM)).requests)
    await member.evaluate(() => Object.defineProperty(navigator.storage, 'getDirectory', { configurable: true, value: async () => { throw new DOMException('Blocked', 'SecurityError') } }))
    await tile(member, 'bars.webm')
    await until('blocked storage suggests normal browsing and allowing site data', async () => (await said(member)).includes('Incognito') && (await said(member)).includes('allow site data'), LONG)
    check('no media request when storage is blocked', !media.length)
    await closeAll(member)
    await member.evaluate(() => delete navigator.storage.getDirectory)
    await member.evaluate(() => {
      window.writeFile = FileSystemFileHandle.prototype.createWritable
      FileSystemFileHandle.prototype.createWritable = async () => { throw new DOMException('Blocked', 'NotAllowedError') }
    })
    await tile(member, 'bars.webm')
    // Shown, too: the closed panel still holds the words of the last one, which say the same.
    await until('a blocked write is identified before downloading', async () => await shown(member) && (await said(member)).includes('allow site data'), LONG)
    check('write check costs no video data', !media.length && !bucketStats(KEY(ITEM)).requests)
    await closeAll(member)
    await member.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.writeFile })
    await tile(member, 'bars.webm')
    hold.hideContentRange.add(KEY(ITEM))
    await choice(member, 'Keep in this browser').click()
    await until('hidden byte ranges are reported as a server issue', async () => (await said(member)).includes('storage server'), LONG)
    check('an empty save leaves nothing to remove and the same browser can retry', await nothingKept(member) &&
      await choice(member, 'Remove').count() === 0 && await choice(member, 'Keep in this browser').isVisible())
    hold.hideContentRange.delete(KEY(ITEM))
    // Keep in this browser: made from the bucket into this browser's own storage, and then it's the copy that plays.
    await choice(member, 'Keep in this browser').click()
    await until('kept in this browser', () => playing(member), LONG * 2)
    check('made from the bucket, and kept as one copy', bucketStats(KEY(ITEM)).requests >= 1 && JSON.stringify(await kept(member)) === '{"files":1,"records":1}', { stats: bucketStats(KEY(ITEM)), kept: await kept(member) })

    check('all media requests were for saving', media.every(url => url.endsWith('?use=save')), media)
    await closeAll(member)

    // After a reload the copy is still there: it plays at once, with no request to the bucket.
    await member.reload()
    await until('the reloaded page is back on its timeline', has(member, 'bars.webm'), LONG * 2)
    resetBucketStats(KEY(ITEM))
    await tile(member, 'bars.webm')
    await until('after a reload it plays its copy, at once', async () => (await film(member))?.local && await playing(member), LONG * 2)
    check('with zero requests to the bucket after reconnecting', bucketStats(KEY(ITEM)).requests === 0)

    await closeAll(member)

    await tile(member, 'bars.webm')
    await until('it plays its copy again', async () => (await film(member))?.local, LONG)
    await removeCopy(member)
    check('removing the browser copy keeps the original', await nothingKept(member) && await member.locator('button.tile', { hasText: 'bars.webm' }).count() === 1)

    // A large copy, paused in the middle: what was kept stays, and resuming goes on from there.
    hold.halfway = BIG
    await tile(member, 'long.webm')
    await until('its choices come up', () => choice(member, 'Keep in this browser').isVisible(), LONG)
    await choice(member, 'Keep in this browser').click()
    await until('saving: it can be paused', () => choice(member, 'Pause').isVisible(), LONG)
    await choice(member, 'Pause').click()
    await until('paused, and says how far it got', async () => (await said(member)).startsWith('Paused at'), LONG * 2)
    hold.halfway = ''
    resetBucketStats(KEY(BIG))
    await choice(member, 'Resume').click()
    await until('resumed, and kept', () => playing(member), LONG * 3)
    const parts = bucketStats(KEY(BIG)).ranges
    check('resuming asks for every part it still needs, in order', ['0', `${PART}`, `${2 * PART}`].every(from => parts.some(r => r.startsWith(`bytes=${from}-`))), parts)
    check('and the copy is whole, joined into one file', JSON.stringify(await kept(member)) === '{"files":1,"records":1}', await kept(member))
    await removeCopy(member)
    await tile(member, 'long.webm')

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
    await closeAll(member)
    await tile(member, 'long.webm')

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
    await until('its choices come up', () => choice(member, 'Keep in this browser').isVisible(), LONG)
    await choice(member, 'Keep in this browser').click()
    await until('kept again', () => playing(member), LONG * 2)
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
  await bo.locator('#watch').click()
  if (WEBKIT) {
    await until('recipient sees the same storage guidance', async () => (await said(bo)).includes('Safari 26'), LONG)
  } else {
    await choice(bo, 'Keep in this browser').click()
    await until('saved and playing', () => playing(bo), LONG * 2)
    await closeAll(bo)
    resetBucketStats(KEY(ITEM))
    await bo.locator('#watch').click()
    await until('Watch plays their copy', async () => (await film(bo))?.local && await playing(bo), LONG * 2)
    check('with zero requests to the bucket', bucketStats(KEY(ITEM)).requests === 0)
    await closeAll(bo)

    // Low space on their page, then a revocation in the middle of their save: the save stops, and nothing is kept.
    const big = await person('vault', RECIPIENT, `/watch/${GRANT_BIG}`)
    await big.evaluate(() => Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: 1000, usage: 0 }) }))
    await big.locator('#watch').click()
    await choice(big, 'Keep in this browser').click()
    await until('no room, said so', async () => (await said(big)).includes('room in this browser'), LONG)
    check('with nothing kept', await nothingKept(big))
    await big.evaluate(() => delete navigator.storage.estimate)
    await choice(big, 'Close').click()

    // Its choices again, from Save, for the save that's denied.
    await big.locator('#watch').click()
    await until('their choices come up again', () => choice(big, 'Keep in this browser').isVisible(), LONG)
    hold.halfway = BIG
    await choice(big, 'Keep in this browser').click()
    await until('saving, with a part to go', () => choice(big, 'Pause').isVisible(), LONG)
    sql(`UPDATE vault.video_grants SET revoked_at = now() WHERE id = '${GRANT_BIG}'`)
    hold.signedAfter = (Math.floor(Date.now() / 1000) + 1) * 1000
    hold.halfway = ''
    await until('access has ended, and Save is off', async () => (await big.locator('#status').textContent()).includes('Access to this video has ended') && await big.locator('#watch').isDisabled(), LONG * 2)
    check('the save stops, with nothing kept', !(await shown(big)) && await nothingKept(big))
    hold.signedAfter = 0
  }

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 280_000)
