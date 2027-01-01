// What this browser keeps of Vault is one account's alone, and a lock lets go of what's playing (V13's keep.js and web/film.js owed
// both, VAULT_VIDEO_PLAN.md, V13). Locking while a video plays releases its player and every object URL it made. The island is told
// by its own relist, which a clip being made sets to every five seconds, so the lock is heard at once. Then an account's copies are
// never shown to the next one: Vault won't change accounts on a browser without a sign-out (it asks for one first), and a sign-out
// clears every copy this browser keeps (V13), so the account that signs in after sees none. Chromium keeps copies; WebKit checks the
// lock (streamed, so there's no object URL to let go of) and has no copies to switch between.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/accounts.cjs     (BROWSER=webkit)
const crypto = require('crypto')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, held, serverErrors, signOut, LONG } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')
const { KEY, BARS, choice, said, tile, film, playing, kept, nothingKept, closeAll, traffic, noCache } = require('./lib/keeping.cjs')

const WEBKIT = process.env.BROWSER === 'webkit'
const ITEM = '00000000-0000-4000-8000-0000000000a1', CLIP = crypto.randomUUID()
const MEMBER = 'ana@example.com', RECIPIENT = 'bo@example.com'
const GRANT = crypto.randomUUID()

// Signs `p` in as `email` from the app's own sign-in, as a person does (harness.cjs's run does the same for a new page), and to `at`.
async function signInAs(p, email, at = HOME) {
  await p.goto(`${p.site}/auth/signin?return=${encodeURIComponent(at)}`)
  await p.fill('form[action^="/dev-login"] input', email)
  await p.click('form[action^="/dev-login"] button')
  await p.waitForURL(u => u.host.startsWith('vault'))
}

run(async person => {
  sql('DELETE FROM vault.video_grants; DELETE FROM vault.clips; DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  held.set(KEY(ITEM), { type: 'video/webm', bytes: BARS() })
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, width, height, seconds, multipart_complete) VALUES
    ('${ITEM}', 'video', 'video/webm', ${BARS().length}, 'bars.webm', '${MEMBER}', 320, 240, 20, true);
    INSERT INTO vault.video_grants (id, item_id, recipient, made_by, made_at, expires_at) VALUES
    ('${GRANT}', '${ITEM}', '${RECIPIENT}', '${MEMBER}', now(), now() + interval '1 hour');
    INSERT INTO vault.clips (id, source_id, start_ms, end_ms, name, made_by, state) VALUES
    ('${CLIP}', '${ITEM}', 1000, 2000, 'Held', '${MEMBER}', 'making')`)

  // Every object URL made on the page, and each one let go of, so that a lock can be seen to have let them all go.
  const member = await person('vault', MEMBER, HOME)
  await member.context().addInitScript(() => {
    const made = [], let_go = []
    window.__urls = { made, let_go }
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL
    URL.createObjectURL = (o) => { const u = create.call(URL, o); made.push(u); return u }
    URL.revokeObjectURL = (u) => { let_go.push(u); return revoke.call(URL, u) }
  })
  const t = traffic(member)
  await noCache(member)
  await fingerprint(member)
  await until('locked, it offers to set up a fingerprint first', has(member, 'Locked', 'Set up fingerprint'))
  await press(member, 'Set up fingerprint')
  await until('the timeline has the video, with its clip being made', has(member, 'bars.webm', 'Making clip'), LONG * 2)

  if (!WEBKIT) {
    // Kept here, so that what plays is the copy: a file, with an object URL of its own.
    await tile(member, 'bars.webm')
    await until('its choices come up', () => choice(member, 'Keep in this browser').isVisible(), LONG)
    await choice(member, 'Keep in this browser').click()
    await until('kept in this browser', async () => (await said(member)).includes('Kept in this browser'), LONG * 2)
    await closeAll(member)
    check('one copy kept, for Ana alone', JSON.stringify(await kept(member)) === '{"files":1,"records":1}', await kept(member))
  }

  // Played: from the copy in Chromium, streamed in WebKit.
  await tile(member, 'bars.webm')
  if (WEBKIT) await choice(member, 'Watch now').click()
  await until('it plays', async () => (await film(member)) && await playing(member), LONG * 2)
  await member.evaluate(() => { window.__video = document.querySelector('#film video') })
  check(WEBKIT ? 'it plays, streamed' : 'it plays from its copy', (await film(member)).local === !WEBKIT, await film(member))
  const before = t.media.length

  // Locked from the server. The page is told by its relist, which the clip keeps at five seconds: the player is let go of, and so is
  // every object URL it made.
  const locked = await member.api('POST', '/api/vault/lock')
  check('the vault is locked on the server', locked.status() === 204, locked.status())
  await until('locking releases the player: nothing plays, and the page says it is locked', async () =>
    !(await member.locator('#film').count()) && await has(member, 'Locked', 'Unlock with fingerprint')(), LONG * 3)
  const released = await member.evaluate(() => ({
    connected: window.__video?.isConnected ?? false, src: window.__video?.getAttribute('src') ?? '', paused: window.__video?.paused ?? true,
    made: window.__urls.made, let_go: window.__urls.let_go,
  }))
  check('its video is off the page, with no source, and paused', !released.connected && released.src === '' && released.paused, released)
  check(WEBKIT ? 'no object URL was made, so none is left' : 'every object URL it made is let go of', WEBKIT ? released.made.length === 0 :
    released.made.length >= 1 && released.made.every(u => released.let_go.includes(u)), released)
  check('nothing was streamed or asked of the bucket once locked', t.media.length === before && (await member.locator('video').count()) === 0)

  await press(member, 'Unlock with fingerprint')
  await until('unlocked: the timeline is back', has(member, 'bars.webm'), LONG * 2)

  if (!WEBKIT) {
    // Ana signs out, which clears every copy this browser keeps (V13). Bo signs in on the same browser, and sees none of Ana's: the
    // choices offer to keep it, and there's nothing to play.
    check('before signing out, Ana\'s copy is kept', JSON.stringify(await kept(member)) === '{"files":1,"records":1}', await kept(member))
    await Promise.all([member.waitForNavigation({ waitUntil: 'domcontentloaded' }), signOut(member)])
    check('signing out clears every copy this browser kept', await nothingKept(member), await kept(member))

    await signInAs(member, RECIPIENT, `/watch/${GRANT}`)
    await until("Bo's page offers Save", async () => (await member.locator('#save').textContent()).includes('Save to device'), LONG * 2)
    await member.locator('#save').click()
    await until("Bo's choices come up", () => choice(member, 'Keep in this browser').isVisible(), LONG)
    check("Bo has none of Ana's copies: nothing to play, and the choices say it isn't kept", await choice(member, 'Play saved copy').count() === 0 &&
      (await said(member)).includes('Not kept in this browser') && await nothingKept(member), await said(member))
    await closeAll(member)
  }

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 240_000)
