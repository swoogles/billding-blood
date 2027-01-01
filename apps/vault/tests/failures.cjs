// What stops a kept video from being one (VAULT_VIDEO_PLAN.md, 4; V14), for a member and for a named recipient: a copy this browser
// can't read (a permission withdrawn), a copy whose files are evicted, a copy of another version (the video's version changed), and a
// revocation (the video trashed, or the invitation revoked). None of them streams on its own: the choices come up with nothing
// requested of the bucket or of Vault's media. Only Watch now streams, and only while it's authorized; once revoked, it's refused.
// Chromium keeps copies (OPFS), so the four cases on a copy are Chromium's; WebKit has the choices, its download and the refusals.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/failures.cjs     (BROWSER=webkit)
const crypto = require('crypto')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, held, bucketStats, resetBucketStats, serverErrors, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')
const { KEY, BARS, choice, said, tile, film, kept, closeAll, traffic, quiet, videoOf, noCache, fresh } = require('./lib/keeping.cjs')

const WEBKIT = process.env.BROWSER === 'webkit'
const ITEM = '00000000-0000-4000-8000-0000000000f1'
const MEMBER = 'ana@example.com', RECIPIENT = 'bo@example.com'
const GRANT = crypto.randomUUID()

// Starts counting afresh: what the page asks from here on is what's checked.
const reset = t => { quiet(t); resetBucketStats(KEY(ITEM)) }
// Nothing of the video reached the bucket, and nothing was streamed or saved, since `reset`. A link Vault refused is asked for, but
// it isn't a stream: its answer is not a success.
const silent = (t, what) => check(`${what}: nothing reached the bucket for the video, and nothing streamed`,
  videoOf(t, ITEM).length === 0 && bucketStats(KEY(ITEM)).requests === 0 && !t.statuses.some(([, status]) => status < 300),
  { bucket: videoOf(t, ITEM), media: t.media, statuses: t.statuses })
// Watch now streamed it: the positive control that the checks above would see a stream.
const streamed = (t, what) => check(`${what}: it streams, as it is authorized`,
  t.media.includes('use=stream') && videoOf(t, ITEM).length > 0, { media: t.media, bucket: videoOf(t, ITEM) })
const refused = p => until("refused: the video isn't there any more, and nothing plays", async () => (await has(p, "That video isn't there any more.")()) && !(await film(p)), LONG * 2)

run(async person => {
  sql('DELETE FROM vault.video_grants; DELETE FROM vault.clips; DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  held.set(KEY(ITEM), { type: 'video/webm', bytes: BARS() })
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, width, height, seconds, multipart_complete) VALUES
    ('${ITEM}', 'video', 'video/webm', ${BARS().length}, 'bars.webm', '${MEMBER}', 320, 240, 20, true)`)

  const member = await person('vault', MEMBER, HOME)
  const t = traffic(member)
  await noCache(member)
  await fingerprint(member)
  await until('locked, it offers to set up a fingerprint first', has(member, 'Locked', 'Set up fingerprint'))
  await press(member, 'Set up fingerprint')
  await until('the timeline has the video', has(member, 'bars.webm'), LONG * 2)

  if (WEBKIT) {
    // Nothing kept here: the choices come up, and nothing is asked for until Download, which is the browser's own.
    reset(t)
    await tile(member, 'bars.webm')
    await until('its choices come up', () => choice(member, 'Watch now').isVisible(), LONG)
    silent(t, 'opened, not kept')
    const downloading = member.waitForEvent('download', { timeout: LONG * 2 })
    await choice(member, 'Download').click()
    check('Download is the browser\'s own, as the name, and is the only request for media', (await downloading).suggestedFilename() === 'bars.webm' &&
      t.media.length === 1 && t.media[0] === 'use=download' && !t.media.includes('use=stream'), t.media)
    await until('the download is said to be sent', async () => (await said(member)).includes('Sent to your browser to download'), LONG)
    await closeAll(member)
  } else {
    // A copy, kept as a member keeps it.
    await tile(member, 'bars.webm')
    await until('its choices come up', () => choice(member, 'Keep in this browser').isVisible(), LONG)
    await choice(member, 'Keep in this browser').click()
    await until('kept in this browser', async () => (await said(member)).includes('Kept in this browser'), LONG * 2)
    await closeAll(member)

    // Read access to the copy is withdrawn (a permission the browser has taken back): it can't be checked, so it isn't played, and
    // nothing is streamed over it. Watch now still streams, as it's authorized.
    await member.evaluate(() => {
      const read = FileSystemFileHandle.prototype.getFile
      FileSystemFileHandle.prototype.getFile = function () { if (window.__denied) throw new DOMException('Read access was taken back', 'NotAllowedError'); return read.call(this) }
      window.__denied = true
    })
    reset(t)
    await tile(member, 'bars.webm')
    await until("the copy can't be checked, and it says so", async () => (await said(member)).includes('check the copy kept here'), LONG)
    check('and it is not played', !(await film(member)))
    silent(t, 'a copy that can\'t be read')
    await choice(member, 'Watch now').click()
    await until('Watch now streams it', async () => t.media.includes('use=stream') && videoOf(t, ITEM).length > 0, LONG * 2)
    streamed(t, 'with read access withdrawn')
    await closeAll(member)
    await member.evaluate(() => { window.__denied = false })

    // The copy's files are evicted (the browser cleared them): it's not kept any more, and its record goes with it.
    await member.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('local-media')
      const names = []
      for await (const name of dir.keys()) names.push(name)
      for (const name of names) await dir.removeEntry(name)
    })
    reset(t)
    await tile(member, 'bars.webm')
    await until('evicted: it is not kept, and says so', async () => (await said(member)).includes('Not kept in this browser'), LONG)
    check('its record goes too', JSON.stringify(await kept(member)) === '{"files":0,"records":0}', await kept(member))
    silent(t, 'an evicted copy')
    // A signed link is the same URL for a second (its date is to the second), and the player may still hold the last one's bytes:
    // the stream starts in a later second, so that it's asked of the bucket.
    await new Promise(r => setTimeout(r, 1100))
    await choice(member, 'Watch now').click()
    await until('Watch now streams it', async () => t.media.includes('use=stream') && videoOf(t, ITEM).length > 0, LONG * 2)
    streamed(t, 'after an eviction')
    await closeAll(member)
  }

  // Trashed while its choices are up: Watch now is refused, with nothing from the bucket, and the video is gone from the page.
  reset(t)
  await tile(member, 'bars.webm')
  await until('its choices come up, with Watch now', () => choice(member, 'Watch now').isVisible(), LONG)
  sql(`UPDATE vault.items SET deleted_at = now() WHERE id = '${ITEM}'`)
  reset(t)
  await choice(member, 'Watch now').click()
  await refused(member)
  silent(t, 'once trashed, Watch now is refused')
  check('and Vault answered the stream with no video', t.statuses.some(([q, s]) => q === 'use=stream' && s === 404), t.statuses)
  sql(`UPDATE vault.items SET deleted_at = NULL WHERE id = '${ITEM}'`)
  await member.reload()
  await until('back on the timeline', has(member, 'bars.webm'), LONG * 2)

  if (!WEBKIT) {
    // Kept again, and its version changes (a new original): the copy is for the version it was kept of, so the video isn't played
    // from it and nothing streams until asked. The copy stays, so the version it was kept of still plays.
    reset(t)
    await tile(member, 'bars.webm')
    await until('its choices come up', () => choice(member, 'Keep in this browser').isVisible(), LONG)
    await choice(member, 'Keep in this browser').click()
    await until('kept again', async () => (await said(member)).includes('Kept in this browser'), LONG * 2)
    await closeAll(member)

    let stale = true
    await member.context().route(u => u.pathname === `/api/vault/items/${ITEM}/media` && !u.search, async route => {
      if (!stale) return route.continue()
      const res = await route.fetch()
      await route.fulfill({ response: res, json: { ...(await res.json()), version: `v1:${ITEM}:next` } })
    })
    reset(t)
    await tile(member, 'bars.webm')
    await until('a new version: it is not kept, and says so', async () => (await said(member)).includes('Not kept in this browser'), LONG)
    check('and the copy of the old version is left alone', (await kept(member)).files === 1, await kept(member))
    silent(t, 'a copy of another version')
    await choice(member, 'Watch now').click()
    await until('Watch now streams the new version', async () => t.media.includes('use=stream') && videoOf(t, ITEM).length > 0, LONG * 2)
    streamed(t, 'of the new version')
    await closeAll(member)
    stale = false

    // A copy of this version, then the video trashed: its copy is no longer played, and Play saved copy is refused.
    reset(t)
    await tile(member, 'bars.webm')
    await until('it plays its copy', async () => (await film(member))?.local, LONG * 2)
    await member.locator('#film button.more').click()
    await member.locator('#film .more-sheet button', { hasText: 'Save to device' }).click()
    await until('the copy is offered', () => choice(member, 'Play saved copy').isVisible(), LONG)
    sql(`UPDATE vault.items SET deleted_at = now() WHERE id = '${ITEM}'`)
    reset(t)
    await choice(member, 'Play saved copy').click()
    await refused(member)
    silent(t, 'a copy of a trashed video is not played')
    sql(`UPDATE vault.items SET deleted_at = NULL WHERE id = '${ITEM}'`)
    await member.reload()
    await until('back on the timeline', has(member, 'bars.webm'), LONG * 2)
  }

  // A named recipient. Opened, nothing streams. Watch now is refused once the invitation is revoked, and a fresh page says so.
  sql(`INSERT INTO vault.video_grants (id, item_id, recipient, made_by, made_at, expires_at) VALUES
    ('${GRANT}', '${ITEM}', '${RECIPIENT}', '${MEMBER}', now(), now() + interval '1 hour')`)
  const bo = await person('vault', RECIPIENT, `/watch/${GRANT}`)
  const bq = await fresh(bo), bt = traffic(bq)
  await bq.goto(bo.site + `/watch/${GRANT}`)
  await until('their page offers Watch', async () => !(await bq.locator('#watch').isDisabled()), LONG * 2)
  silent(bt, 'a recipient opening a video, not kept')
  await bq.locator('#save').click()
  await until('their choices come up, with Watch now', () => choice(bq, 'Watch now').isVisible(), LONG)
  sql(`UPDATE vault.video_grants SET revoked_at = now() WHERE id = '${GRANT}'`)
  reset(bt)
  await choice(bq, 'Watch now').click()
  await until('access has ended: Watch and Save are off', async () => (await bq.locator('#status').textContent()).includes('Access to this video has ended') &&
    await bq.locator('#watch').isDisabled(), LONG * 2)
  silent(bt, 'once revoked, Watch now is refused')
  // The player it stopped is taken off the page when its close event comes round.
  await until('and Save is off too, with no film left on the page', async () => await bq.locator('#save').isDisabled() && !(await film(bq)), LONG)
  const refusedLink = await bo.request.get(`${bo.site}/api/vault/received/${GRANT}/media?use=stream`)
  check('the refused link is an empty 404', refusedLink.status() === 404 && (await refusedLink.text()) === '', refusedLink.status())

  // A fresh page of the revoked invitation is the same empty 404 as one that never was: no page, nothing to watch or save.
  const cq = await fresh(bo), ct = traffic(cq)
  const gone = await cq.goto(bo.site + `/watch/${GRANT}`)
  check('a fresh page of it is an empty 404, with nothing to watch or save', gone.status() === 404 && (await cq.evaluate(() => document.body.innerText)).trim() === '' &&
    (await cq.locator('#watch').count()) === 0, gone.status())
  silent(ct, 'a fresh page after revocation')

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 290_000)
