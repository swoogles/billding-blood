// The shared player on Vault (V12), in Chromium and WebKit, with synthetic media only (e2e/colour-bars.webm, 20 s, with sound).
// A member's video: a part that doesn't fall on round numbers loops, its ends move by a second (Shift) and a tenth, it plays with its
// own sound, Stop keeps the part until Resume or Clear. Local playback checks access on every open.
const { playerStorage, closeAll, playCopy } = require('./lib/keeping.cjs')
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/watch.cjs     (BROWSER=webkit)
const crypto = require('crypto'), fs = require('fs'), path = require('path')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, held, shot, serverErrors, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint, ORIGIN } = require('./lib/passkey.cjs')

const BARS = fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm'))
const ITEM = '00000000-0000-4000-8000-0000000000b1', OTHER = '00000000-0000-4000-8000-0000000000b2'
const MEMBER = 'ana@example.com', RECIPIENT = 'bo@example.com', STRANGER = 'cy@example.com'
const GRANT = crypto.randomUUID()
// The player as the page has it now.
const state = p => p.evaluate(() => {
  const v = document.querySelector('#film video'), chip = document.querySelector('#film .loop-chip')
  return { t: v?.currentTime ?? -1, paused: v?.paused ?? true, rate: v?.playbackRate ?? 0, src: v?.getAttribute('src') ?? '', muted: v?.muted, volume: v?.volume,
    chip: chip && !chip.hidden ? chip.innerText : '' }
})
// What the player did over `ms`: its least and most time, and how often it went back round.
const samples = (p, ms) => p.evaluate(ms => new Promise(done => {
  const out = { min: Infinity, max: -Infinity, wraps: 0 }
  let last = document.querySelector('#film video').currentTime
  const started = performance.now()
  const timer = setInterval(() => {
    const t = document.querySelector('#film video').currentTime
    if (t < last - 1) out.wraps++
    out.min = Math.min(out.min, t); out.max = Math.max(out.max, t); last = t
    if (performance.now() - started >= ms) { clearInterval(timer); done(out) }
  }, 30)
}), ms)
// Inside a part from a to b, allowing for a frame's overshoot before it goes round.
const inLoop = (s, a, b) => s.min >= a - .1 && s.max <= b + .25

// A member's video, from the timeline: its player open over the page and ready.
async function openVideo(p) {
  await p.locator('button.tile', { hasText: 'bars.webm' }).first().click()
  await playCopy(p)
  await until('the player is ready', () => p.evaluate(() => document.querySelector('#film video')?.readyState > 0), LONG * 2)
}

run(async person => {
  sql('DELETE FROM vault.video_grants; DELETE FROM vault.clips; DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  held.set(`local/vault/originals/${ITEM}`, { type: 'video/webm', bytes: BARS })
  held.set(`local/vault/originals/${OTHER}`, { type: 'video/webm', bytes: BARS })
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, width, height, seconds) VALUES
    ('${ITEM}', 'video', 'video/webm', ${BARS.length}, 'bars.webm', '${MEMBER}', 320, 240, 20),
    ('${OTHER}', 'video', 'video/webm', ${BARS.length}, 'other.webm', '${MEMBER}', 320, 240, 20)`)

  // The member: a fingerprint, then the player.
  const member = await person('vault', MEMBER, HOME)
  await playerStorage(member)
  const media = []
  member.on('request', r => { if (r.url().includes('/media')) media.push(r.url()) })
  await fingerprint(member)
  await until('locked, it offers to set up a fingerprint first', has(member, 'Locked', 'Set up fingerprint'))
  await press(member, 'Set up fingerprint')
  await until('the timeline has both videos', has(member, 'bars.webm', 'other.webm'), LONG * 2)
  await openVideo(member)
  const first = await state(member)
  check('its own sound is on, at full volume', first.muted === false && first.volume === 1, first)
  check('a legacy upload plays locally after a whole download', first.src.startsWith('blob:') && media.some(u => u.endsWith('?use=download')), media)
  check('with Loop, More and, once a part is kept, Save as new clip', await member.locator('#film button.loop-button').count() === 1 && await member.locator('#film button.more').count() === 1)

  // A part that doesn't fall on round numbers: it starts at 2.3 s and ends at 5.7 s, and goes round.
  await member.evaluate(() => { const v = document.querySelector('#film video'); v.pause(); v.currentTime = 2.3 })
  await member.locator('#film button.loop-button').click()
  await member.evaluate(() => { document.querySelector('#film video').currentTime = 5.7 })
  await member.locator('#film button.loop-button').click()
  await until('the part is named as it is, not rounded', async () => (await state(member)).chip.includes('⟲ 0:02.3 – 0:05.7 · 3.4 s'), LONG)
  check('and Save as new clip keeps it', await member.locator('#film button.act', { hasText: 'Save as new clip' }).count() === 1)
  const round = await samples(member, 4500)
  check('it goes round between 2.3 s and 5.7 s, again and again', inLoop(round, 2.3, 5.7) && round.wraps >= 1, round)

  // The ends move by a second with Shift, and by a tenth without, as Vault has them.
  await member.locator('#film button.end.to').focus()
  await member.keyboard.press('Shift+ArrowRight')
  await until('Shift + arrow moves the end one second', async () => (await state(member)).chip.includes('0:06.7 · 4.4 s'), LONG)
  await member.keyboard.press('ArrowLeft')
  await until('an arrow moves it a tenth', async () => (await state(member)).chip.includes('⟲ 0:02.3 – 0:06.6 · 4.3 s'), LONG)

  await member.locator('#film button.speed').click()
  await member.locator('#film button.speed').click()
  await until('½× is set', async () => (await state(member)).rate === 0.5)
  const asked = media.length
  check('and it still goes round the part', inLoop(await samples(member, 1500), 2.3, 6.6))

  check('no further media requests', media.length === asked)
  await member.locator('#film button.play').click()
  await until('paused', async () => (await state(member)).paused)
  await member.locator('#film button.play').click()
  await until('and plays on', async () => !(await state(member)).paused)

  // Stop keeps the part: it pauses and waits for Resume, and Clear forgets it.
  await member.locator('#film button.loop-button').click()
  await until('Stop keeps the part and pauses, ready to Resume', async () => {
    const s = await state(member)
    return s.paused && s.chip.includes('⟲ 0:02.3 – 0:06.6') && (await member.locator('#film button.loop-button').innerText()).includes('Resume')
  }, LONG)
  await member.locator('#film button.loop-button').click()
  await until('Resume goes round again', async () => !(await state(member)).paused && await member.locator('#film button.loop-button', { hasText: 'Stop' }).count() === 1)
  await member.locator('#film button.loop-button').click()
  await member.locator('#film [aria-label="Clear the loop"]').click()
  await until('Clear forgets the part', async () => (await state(member)).chip === '')
  // The player looks as it does in Dance: its own stylesheet (web/film.css, loaded by film.js) and no other sheet restyling its
  // core, so Vault can't fork its look again. The time bar is the whole width, with the buttons in a row under it.
  const look = await member.evaluate(() => {
    const core = /#film\b[^,{]*(\.controls|\.along|\.over|\.screen|\.loop-button|\.speed|video)\b|#film\s*($|,|\{|\[open\])/
    const others = [...document.styleSheets].filter(s => !s.href?.endsWith('/film.css')).flatMap(s => {
      try { return [...s.cssRules].map(r => r.selectorText ?? '').filter(t => core.test(t)).map(t => `${s.href?.split('/').pop()}: ${t}`) } catch { return [] }
    })
    const bar = document.querySelector('#film .controls .along')?.getBoundingClientRect(), screen = document.querySelector('#film .screen')?.getBoundingClientRect()
    return { own: !!document.querySelector('link[data-film]'), others, wide: !!bar && !!screen && bar.width >= screen.width * .8 }
  })
  check('the player brings its own look, the same as Dance’s', look.own, JSON.stringify(look))
  check('and nothing of Vault’s restyles it', look.others.length === 0, look.others.join(' | '))
  check('its time bar is the whole width, the buttons under it', look.wide)
  await shot(member, 'vault-next-film-member')
  // Save out of time order using the same two presses and handles as a loop.
  const drawer = member.locator('#film .sections')
  const add = async (from, to) => {
    for (const t of [from, to]) {
      await member.evaluate(t => { const v = document.querySelector('#film video'); v.pause(); v.currentTime = t }, t)
      await member.locator('#film button.loop-button').click()
    }
    await member.getByRole('button', { name: 'Add section', exact: true }).click()
    await until('the section is saved and ready for another', async () => (await state(member)).chip === '', LONG)
  }
  await add(10, 11)
  await add(2, 3)
  await add(15, 16)
  await member.locator('#film header button.close').click()
  await until('the player closes', async () => await member.locator('#film').count() === 0, LONG)
  await openVideo(member)
  await drawer.getByText('3 sections · 0:03').click()
  await drawer.getByText('1. 0:10 – 0:11').click()
  await member.locator('#film button.end.to').press('ArrowRight')
  await member.getByRole('button', { name: 'Update section' }).click()
  await until('editing with the same handle changes the total', async () => (await drawer.innerText()).includes('3 sections · 0:03.1'))
  await drawer.getByText('Play all').click()
  for (const start of [10, 2, 15]) {
    await until(`plays the section at ${start}s in list order`, async () => {
      const s = await state(member)
      return !s.paused && s.t >= start - .1 && s.t < start + 1
    }, LONG)
  }
  await until('stops at the last boundary', async () => {
    const s = await state(member)
    return s.paused && Math.abs(s.t - 16) < .3
  }, LONG)
  await drawer.getByText('3 sections').click()
  member.once('dialog', d => d.accept())
  await drawer.getByText('Remove').last().click()
  await until('removing a section keeps the rest', async () => (await drawer.innerText()).includes('2 sections · 0:02.1'))
  const path = `/api/vault/items/${ITEM}/sections`
  const original = await member.evaluate(path => fetch(path).then(r => r.json()).then(data => data.cuts[0]), path)
  const put = (p, url, edit) => p.evaluate(({ url, edit }) => fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(edit) }).then(r => r.status), { url, edit })
  const stale = await put(member, path, { ...original, revision: 0, ranges: [] })
  check('an older tab cannot erase the list', stale === 409, stale)
  await drawer.getByText('Share this cut').click()
  await until('the link will start at this cut', async () => (await member.locator('dialog.sheet').innerText()).includes('Starts with: My Cut'))
  await member.locator('dialog.sheet [data-cancel]').click()
  member.once('dialog', d => d.accept('Highlights'))
  await drawer.getByText('Rename').click()
  await until('the owner can rename a cut', async () => (await drawer.innerText()).includes('Highlights'))
  await member.locator('#film header button', { hasText: '✕' }).click()
  await until('closed', async () => await member.locator('#film').count() === 0, LONG)

  sql(`INSERT INTO vault.video_grants (id, item_id, recipient, made_by, made_at, expires_at) VALUES
    ('${GRANT}', '${ITEM}', '${RECIPIENT}', '${MEMBER}', now(), now() + interval '300 seconds')`)
  const watch = `/watch/${GRANT}?cut=${original.id}`
  const bo = await person('vault', RECIPIENT, watch)
  await playerStorage(bo)
  const asks = []
  bo.on('request', r => { if (r.url().startsWith(ORIGIN) && r.url().includes('/api/')) asks.push(new URL(r.url()).pathname) })
  await bo.reload()
  await until('Watch with the size of the video', async () => !await bo.locator('#watch').isDisabled() && (await bo.locator('#status').innerText()).includes('134 kB'), LONG)
  const their = await bo.locator('main button').allInnerTexts()
  check('no member controls, library, or other video on their page', their.join() === 'Watch' &&
    !(await bo.content()).includes('other.webm') && (await bo.locator('button.tile').count()) === 0, their)
  check('the page is served no-store, no referrer, with its own scripts only', await bo.request.get(ORIGIN + watch).then(r =>
    r.headers()['cache-control'] === 'private, no-store' && r.headers()['referrer-policy'] === 'no-referrer' && /script-src 'self'/.test(r.headers()['content-security-policy'])))

  // Another signed-in account, and the member, get the same empty 404 as for an invitation that never was.
  const cy = await person('vault', STRANGER, '/api/me')
  const theirs = await cy.request.get(`${ORIGIN}/api/vault/received/${GRANT}/media`, { maxRedirects: 0 })
  check('a stranger signed in gets the empty 404', theirs.status() === 404 && (await theirs.text()) === '', theirs.status())
  check('and so does the member who made the invitation', (await member.request.get(`${ORIGIN}${watch}`, { maxRedirects: 0 })).status() === 404)
  await cy.close()

  await bo.locator('#watch').click()
  await bo.locator('dialog#keep').getByText('Keep in this browser').click()
  await until('watching the local copy', async () => (await state(bo)).src.startsWith('blob:') && !(await state(bo)).paused, LONG * 2)
  const s0 = await state(bo)
  const theirDrawer = bo.locator('#film .sections'), cutsPath = `/api/vault/received/${GRANT}/cuts`
  await until('a preferred cut starts on the selected section', async () => (await theirDrawer.innerText()).includes('Highlights') &&
    (await state(bo)).t >= 9.9 && (await state(bo)).t < 11.2, LONG)
  check('only the grant is used for cuts', asks.includes(cutsPath) && !asks.includes(path))
  await theirDrawer.locator('.cut-play').click()
  await theirDrawer.locator('.cut-toggle').click()
  check('someone else’s cut is read-only', await theirDrawer.getByText('Make a copy', { exact: true }).isVisible() &&
    !await theirDrawer.getByText('Rename').count() && !await theirDrawer.getByText('Remove').count())
  const theirsCut = await bo.evaluate(path => fetch(path).then(r => r.json()).then(data => data.cuts[0]), cutsPath)
  check('even a direct request cannot change or delete another person’s cut', !theirsCut.mine &&
    await put(bo, cutsPath, { ...theirsCut, name: 'Changed' }) === 409 && await put(bo, cutsPath, { ...theirsCut, remove: true }) === 409)
  bo.once('dialog', d => d.accept('My version'))
  await theirDrawer.getByText('Make a copy', { exact: true }).click()
  await until('a copy belongs to the recipient', async () => (await theirDrawer.innerText()).includes('My version') &&
    await theirDrawer.getByText('Rename').isVisible())
  bo.once('dialog', d => d.accept())
  await theirDrawer.getByText('Remove').last().click()
  await until('the copy changes independently', async () => (await theirDrawer.innerText()).includes('1 section · 0:01.1'))
  const versions = await member.evaluate(path => fetch(path).then(r => r.json()), path)
  check('the owner sees both cuts with independent ranges', versions.cuts.length === 2 && versions.cuts[0].mine &&
    versions.cuts[0].ranges.length === 2 && versions.cuts[1].ranges.length === 1 && !versions.cuts[1].mine)
  bo.once('dialog', d => d.accept())
  await theirDrawer.getByText('Delete cut').click()
  await until('deleting a copy leaves the source', async () => (await theirDrawer.locator('.cut-toggle').innerText()).includes('Highlights'))
  await theirDrawer.locator('.cut-toggle').click()
  check('their own sound, and no Share, Delete or clip', s0.muted === false && s0.volume === 1 && await bo.locator('#film .more').isHidden() &&
    await bo.locator('#film button', { hasText: 'Share this cut' }).count() === 0 && await bo.locator('#film button', { hasText: 'Delete' }).count() === 0)

  await bo.evaluate(() => { const v = document.querySelector('#film video'); v.pause(); v.currentTime = 1.7 })
  await bo.locator('#film button.loop-button').click()
  await bo.evaluate(() => { document.querySelector('#film video').currentTime = 4.3 })
  await bo.locator('#film button.loop-button').click()
  await until('their part is set', async () => (await state(bo)).chip.includes('⟲ 0:01.7 – 0:04.3 · 2.6 s'), LONG)
  await bo.locator('#film button.speed').click()
  await bo.locator('#film button.speed').click()
  const asking = asks.length
  await until('their part plays at half speed', async () => (await state(bo)).rate === 0.5 && !(await state(bo)).paused, LONG)
  check('and it goes round their part', inLoop(await samples(bo, 1200), 1.7, 4.3))
  await bo.locator('#film button.play').click()
  await until('paused', async () => (await state(bo)).paused)
  await bo.locator('#film button.play').click()
  await until('and plays on', async () => !(await state(bo)).paused)

  check('the copy needs no more media', asks.length === asking)
  await closeAll(bo)
  sql(`UPDATE vault.video_grants SET revoked_at = now() WHERE id = '${GRANT}'`)
  await bo.locator('#watch').click()
  await until('access has ended: the video is gone, and nothing can be watched or saved', async () => (await bo.locator('#status').textContent()).includes('Access to this video has ended') &&
    await bo.locator('#film').count() === 0 && await bo.locator('#watch').isDisabled(), LONG * 2)
  check('the refused link is an empty 404', (await bo.request.get(`${ORIGIN}/api/vault/received/${GRANT}/media?use=download`)).status() === 404)
  check('revocation blocks both reading and creating cuts', (await bo.request.get(ORIGIN + cutsPath)).status() === 404 &&
    await put(bo, cutsPath, { id: '', revision: 0, ranges: [], name: 'No access' }) === 404)
  await shot(bo, 'vault-next-watch-ended')

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 240_000)
