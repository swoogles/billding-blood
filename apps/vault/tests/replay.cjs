// The replay promise (VAULT_VIDEO_PLAN.md, 4; V14), in Chromium, for a member and for a named recipient alike: a video kept in this
// browser plays from its copy with zero requests to the bucket, preloads included, in a fresh page of the same browser with the HTTP
// cache off. Seeks far apart, a part repeated ten times, a change of speed, a reload and a manual reconnect (Use a file you have…)
// all keep to the copy. An interrupted save, retried, asks the bucket only for the slice it still needs. WebKit keeps no copies
// here, so it skips this; failures.cjs and accounts.cjs check what it can.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/replay.cjs
if (process.env.BROWSER === 'webkit') { console.log('skipped in WebKit: it keeps no copies here (failures.cjs checks what it can)'); process.exit(0) }
const crypto = require('crypto')
const fs = require('fs')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, held, hold, bucketStats, resetBucketStats, serverErrors, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')
const { KEY, BARS_FILE, BARS, panel, choice, said, tile, film, playing, kept, closeAll, traffic, videoOf, fresh } = require('./lib/keeping.cjs')

const BYTES = BARS()
// Two whole parts and a little more, as save.cjs has them: the big one is kept in slices, and is never played.
const PART = 8 * 1024 * 1024, BIG_SIZE = 2 * PART + 17
const ITEM = '00000000-0000-4000-8000-0000000000e1', BIG = '00000000-0000-4000-8000-0000000000e2'
const MEMBER = 'ana@example.com', RECIPIENT = 'bo@example.com'
const GRANT = crypto.randomUUID()

const seek = (p, at) => p.evaluate(at => { document.querySelector('#film video').currentTime = at }, at)
// Nothing of the video went to the bucket or to Vault's media since `resetBucketStats`: no copy is streamed over, nor preloaded.
const zero = (t, what) => check(`${what}: no request reached the bucket for the video, and nothing was streamed`,
  videoOf(t, ITEM).length === 0 && t.media.length === 0 && bucketStats(KEY(ITEM)).requests === 0,
  { bucket: videoOf(t, ITEM), media: t.media, stats: bucketStats(KEY(ITEM)) })

// One viewer's replay: `open()` shows the video on the page as it is, `prepare()` gets to the choice of a file the person has, and
// `pick()` gives that file. Its copy
// plays, is sought, looped and sped up, is reloaded and plays again, then a file picked here plays, all with zero requests.
async function replay(q, t, tag, { open, prepare, pick }) {
  await open()
  await until(`${tag}: it plays from its copy`, async () => (await film(q))?.local && await playing(q), LONG * 2)
  zero(t, `${tag}: opened in a fresh page`)
  const drawer = q.locator('#film .sections')
  await drawer.locator('.cut-toggle').click()
  await drawer.locator('select').selectOption({ index: 1 })
  await drawer.locator('.cut-play').click()
  await until(`${tag}: another cut plays from the same copy`, async () => {
    const f = await film(q)
    return f?.local && !f.paused && f.t >= 6 && f.t < 10
  }, LONG)
  zero(t, `${tag}: switching and playing cuts`)
  await drawer.locator('.cut-toggle').click()
  await drawer.getByText('Original', { exact: true }).click()

  for (const at of [1, 17.5, 3.25, 12]) {
    await seek(q, at)
    await until(`${tag}: it seeks to ${at} s, and plays on`, async () => {
      const f = await film(q)
      return f?.local && !f.paused && f.t >= at && f.t < at + 2
    }, LONG)
  }
  zero(t, `${tag}: after seeking far apart`)

  // A non-round part of one second, repeated: the player goes round it ten times, and stays inside it. Its ends are set paused, as
  // a person does.
  await q.evaluate(() => document.querySelector('#film video').pause())
  await seek(q, 4.3)
  await q.locator('#film button.loop-button').click()
  await seek(q, 5.3)
  await q.locator('#film button.loop-button').click()
  await until(`${tag}: the part 4.3–5.3 s is set`, async () => (await q.locator('#film .loop-chip').innerText()).includes('⟲ 0:04.3 – 0:05.3'), LONG)
  // Setting the end has started it again, as a person would see; only a player left paused is started.
  if ((await film(q)).paused) await q.locator('#film button.play').click()
  await until(`${tag}: it plays the part`, () => playing(q), LONG)
  await q.evaluate(() => {
    const v = document.querySelector('#film video')
    window.__loop = { min: Infinity, max: -Infinity, wraps: 0, last: v.currentTime }
    v.addEventListener('timeupdate', () => {
      const s = window.__loop, t = v.currentTime
      if (t < s.last - .5) s.wraps++
      s.min = Math.min(s.min, t); s.max = Math.max(s.max, t); s.last = t
    })
  })
  await until(`${tag}: it repeats the part ten times`, async () => (await q.evaluate(() => window.__loop.wraps)) >= 10, LONG * 3)
  const round = await q.evaluate(() => ({ min: window.__loop.min, max: window.__loop.max, wraps: window.__loop.wraps }))
  check(`${tag}: and it stays inside the part as it goes round`, round.min >= 4.2 && round.max <= 5.55 && await playing(q), round)
  zero(t, `${tag}: after ten repeats`)

  await q.locator('#film button.speed').click()
  await until(`${tag}: a change of speed plays on`, async () => (await q.evaluate(() => document.querySelector('#film video').playbackRate)) !== 1 && await playing(q), LONG)
  zero(t, `${tag}: after a change of speed`)

  // Reloaded: the same browser, its copy still there, and the page asks for nothing of the video.
  await q.reload()
  await open()
  await until(`${tag}: after a reload it plays its copy again`, async () => (await film(q))?.local && await playing(q), LONG * 2)
  zero(t, `${tag}: after a reload`)

  // A file the person picks that checks against the copy plays from the file, as a manual reconnect.
  await closeAll(q)
  await prepare()
  // The player it replaces (the copy's, if one is open) is taken off the page when its close event comes round. Its element is kept
  // here, so that the file's player is known from it: the one open, and the old one gone.
  await q.evaluate(() => { window.__replaced = document.querySelector('dialog#film') })
  await pick()
  await until(`${tag}: the player it replaces is gone, and the file's is the one open`, () => q.evaluate(() =>
    !window.__replaced?.isConnected && document.querySelectorAll('dialog#film').length === 1 && document.querySelectorAll('dialog#film[open]').length === 1), LONG * 2)
  await until(`${tag}: the file is checked against the copy, and plays`, async () => (await film(q))?.local && await playing(q), LONG * 2)
  zero(t, `${tag}: after a manual reconnect`)
  await closeAll(q)
}

run(async person => {
  sql('DELETE FROM vault.video_grants; DELETE FROM vault.clips; DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  held.set(KEY(ITEM), { type: 'video/webm', bytes: BYTES })
  held.set(KEY(BIG), { type: 'video/webm', bytes: crypto.randomBytes(BIG_SIZE) })
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, width, height, seconds, multipart_complete) VALUES
    ('${ITEM}', 'video', 'video/webm', ${BYTES.length}, 'bars.webm', '${MEMBER}', 320, 240, 20, false),
    ('${BIG}', 'video', 'video/webm', ${BIG_SIZE}, 'long.webm', '${MEMBER}', 320, 240, 20, true)`)
  // A finished clip, like a completed multipart upload, has no remaining writer.
  sql(`UPDATE vault.items SET clip_of = '${BIG}' WHERE id = '${ITEM}';
    INSERT INTO vault.clips (id, source_id, start_ms, end_ms, made_by, state)
    VALUES ('${ITEM}', '${BIG}', 0, 20000, '${MEMBER}', 'ready')`)

  sql(`INSERT INTO vault.sections (item_id, owner, name, revision, ranges) VALUES
    ('${ITEM}', '${MEMBER}', 'First', 1, '[{"from":6,"to":10}]'),
    ('${ITEM}', '${MEMBER}', 'Second', 1, '[{"from":6,"to":10}]')`)
  // A member keeps the video in this browser, from its choices.
  const member = await person('vault', MEMBER, HOME)
  await fingerprint(member)
  await until('locked, it offers to set up a fingerprint first', has(member, 'Locked', 'Set up fingerprint'))
  await press(member, 'Set up fingerprint')
  await until('the timeline has both videos', has(member, 'bars.webm', 'long.webm'), LONG * 2)
  await tile(member, 'bars.webm')
  await until('its choices come up', () => choice(member, 'Keep in this browser').isVisible(), LONG)
  await choice(member, 'Keep in this browser').click()
  await until('kept in this browser', async () => (await said(member)).includes('Kept in this browser'), LONG * 2)
  check('one copy, and one record of it, kept', JSON.stringify(await kept(member)) === '{"files":1,"records":1}', await kept(member))
  await closeAll(member)

  // The member again, in a fresh page with the cache off: the copy plays, and the bucket hears nothing of the video.
  const q = await fresh(member), t = traffic(q)
  resetBucketStats(KEY(ITEM))
  await q.goto(member.site + HOME)
  await replay(q, t, 'member', {
    open: async () => {
      await until('the timeline is back', has(q, 'bars.webm'), LONG * 2)
      await tile(q, 'bars.webm')
    },
    prepare: async () => {
      await tile(q, 'bars.webm')
      await until('it plays its copy, to open its sheet', async () => (await film(q))?.local && await playing(q), LONG * 2)
      await q.locator('#film button.more').click()
      await q.locator('#film .more-sheet button', { hasText: 'Save to device' }).click()
      await until('the copy is offered, and a file to use', async () => await choice(q, 'Play saved copy').count() === 1 && await choice(q, 'Use a file you have…').count() === 1, LONG)
    },
    pick: () => panel(q).locator('input[type=file]').setInputFiles(BARS_FILE),
  })

  // An interrupted save, retried: the second slice is cut off a megabyte in. The retry asks for that slice again and nothing before
  // it, since the first slice is kept; the bytes are the two slices plus the part cut off, each counted once.
  resetBucketStats(KEY(BIG))
  hold.interruptAfter.set(KEY(BIG), 1024 * 1024)
  hold.interruptOn.set(KEY(BIG), 2)
  await tile(q, 'long.webm')
  await until('its choices come up', () => choice(q, 'Keep in this browser').isVisible(), LONG)
  await choice(q, 'Keep in this browser').click()
  await until('kept, after the retry', async () => (await said(q)).includes('Kept in this browser'), LONG * 4)
  const s = bucketStats(KEY(BIG)), [first, second, again, last] = s.ranges
  check('the cut-off slice is asked for again, and nothing before it', s.ranges.length === 4 && first === `bytes=0-${PART - 1}` &&
    second === `bytes=${PART}-${2 * PART - 1}` && again === second && last === `bytes=${2 * PART}-${BIG_SIZE - 1}`, s.ranges)
  check('the bytes are two slices and the cut-off part, each counted once', s.interrupted === 1 && s.bytes === 2 * PART + 1024 * 1024 + 17, s)
  check('and the whole of it is kept', !hold.interruptAfter.has(KEY(BIG)) && JSON.stringify(await kept(q)) === '{"files":2,"records":2}', await kept(q))
  await choice(q, 'Remove copy').click()
  await until('removed', async () => (await said(q)).includes('Removed from this browser'), LONG)
  await closeAll(q)

  // A named recipient: the same replay on their page, in their own browser context with their own copy (kept for them alone).
  sql(`INSERT INTO vault.video_grants (id, item_id, recipient, made_by, made_at, expires_at) VALUES
    ('${GRANT}', '${ITEM}', '${RECIPIENT}', '${MEMBER}', now(), now() + interval '1 hour')`)
  const bo = await person('vault', RECIPIENT, `/watch/${GRANT}`)
  await until('their page offers Save', async () => (await bo.locator('#save').textContent()).includes('Save to device'), LONG * 2)
  check('saving is the primary choice before a download', await bo.locator('#save.primary').count() === 1)
  await bo.locator('#save').click()
  await until('their choices come up', () => choice(bo, 'Keep in this browser').isVisible(), LONG)
  await choice(bo, 'Keep in this browser').click()
  await until('kept for them', async () => (await said(bo)).includes('Kept in this browser'), LONG * 2)
  await choice(bo, 'Close').click()

  const bq = await fresh(bo), bt = traffic(bq)
  resetBucketStats(KEY(ITEM))
  await bq.goto(bo.site + `/watch/${GRANT}`)
  await replay(bq, bt, 'recipient', {
    open: async () => {
      await until('their page offers Watch', async () => !(await bq.locator('#watch').isDisabled()), LONG * 2)
      check('the saved copy is offered first on return', await bq.locator('#watch.primary').innerText() === 'Play saved copy')
      await bq.locator('#watch').click()
    },
    prepare: async () => {
      await bq.locator('#save').click()
      await until('their copy is offered, and a file to use', async () => await choice(bq, 'Play saved copy').count() === 1 && await choice(bq, 'Use a file you have…').count() === 1, LONG)
      const [download] = await Promise.all([bq.waitForEvent('download'), choice(bq, 'Download').click()])
      check('exporting the saved video uses the local bytes', fs.readFileSync(await download.path()).equals(BYTES))
      zero(bt, 'exporting the local copy')
    },
    pick: () => panel(bq).locator('input[type=file]').setInputFiles(BARS_FILE),
  })

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 290_000)
