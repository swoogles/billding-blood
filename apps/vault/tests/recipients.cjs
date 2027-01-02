// Sharing a video with people by email (V07, on for everyone since V12): two invitations, each passed on only once confirmed; a refused
// address that keeps what was typed and then retries; cancelling, which takes an invitation back; revoking one of two from Shared links;
// and the public link only by its own explicit choice.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/recipients.cjs     (BROWSER=webkit)
const crypto = require('crypto'), fs = require('fs'), path = require('path')
const { HOME, press, has } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, shot, signOut, serverErrors, PORT, LONG } = require('../../../e2e/harness.cjs')

const RP = 'vault.localhost', ORIGIN = `http://${RP}:${PORT}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64 = b => Buffer.from(b).toString('base64url')

// A phone with one passkey for this site, for WebKit (as preview.cjs has it).
function phone() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const id = crypto.randomBytes(16)
  let count = 0
  const data = (flags, n) => { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([sha(RP), Buffer.from([flags]), c]) }
  const client = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: ORIGIN, crossOrigin: false }))
  return {
    create: ({ challenge }) => ({ id: b64(id), clientDataJSON: b64(client('webauthn.create', challenge)), authenticatorData: b64(data(0x45, 0)), publicKey: b64(publicKey.export({ type: 'spki', format: 'der' })) }),
    get({ challenge }) {
      const a = data(0x05, ++count), c = client('webauthn.get', challenge)
      return { id: b64(id), clientDataJSON: b64(c), authenticatorData: b64(a), signature: b64(crypto.sign('sha256', Buffer.concat([a, sha(c)]), privateKey)) }
    },
  }
}

// A fingerprint for page `p`'s browser. Reloads `p`.
async function fingerprint(p) {
  if (process.env.BROWSER !== 'webkit') {
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  } else {
    const mine = phone()
    await p.context().exposeBinding('phone', (_, kind, options) => mine[kind](options))
    await p.context().addInitScript(() => {
      const text = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
      const bytes = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)).buffer
      const ask = (kind, { challenge }) => window.phone(kind, { challenge: text(challenge) })
      Object.defineProperty(navigator, 'credentials', { configurable: true, value: {
        async create({ publicKey }) {
          const r = await ask('create', publicKey)
          return { rawId: bytes(r.id), response: { clientDataJSON: bytes(r.clientDataJSON), getAuthenticatorData: () => bytes(r.authenticatorData), getPublicKey: () => bytes(r.publicKey) } }
        },
        async get({ publicKey }) {
          const r = await ask('get', publicKey)
          return { rawId: bytes(r.id), response: { clientDataJSON: bytes(r.clientDataJSON), authenticatorData: bytes(r.authenticatorData), signature: bytes(r.signature) } }
        },
      } })
    })
  }
  // No share sheet or clipboard, so a link is shown to copy, the same in both browsers.
  await p.context().addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    if (navigator.clipboard) navigator.clipboard.writeText = () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))
  })
  await p.reload()
}

const tiles = p => p.evaluate(() => [...document.querySelectorAll('button.tile')].map(b => b.querySelector('img')?.alt ?? b.querySelector('.name')?.textContent ?? ''))
const shows = (p, ...names) => async () => { const all = await tiles(p); return names.every(n => all.includes(n)) }
const open = (p, name) => p.locator(`button.tile:has(img[alt="${name}"]), button.tile:has(.name:text-is("${name}"))`).click()
const { playCopy } = require('./lib/keeping.cjs')
const sheet = p => p.locator('dialog.sheet').allInnerTexts().then(t => t.join('\n'))
const inFilm = (p, name) => p.locator('#film').getByRole('button', { name, exact: true }).click()
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)
const count = q => Number(sql(q))

// Opens the video's Share form, from its player's More.
async function shareForm(p) {
  await open(p, 'bars.webm')
  await playCopy(p)
  await until('the player is ready', () => film(p, 'v?.readyState > 0'), LONG)
  await inFilm(p, 'More')
  await inFilm(p, 'Share')
  await until('Share asks who to share with, not for a public link', async () => (await sheet(p)).includes('Email address'))
}

run(async person => {
  sql('DELETE FROM vault.uploads; DELETE FROM vault.links; DELETE FROM vault.clips; DELETE FROM vault.video_grants; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  const p = await person('vault', 'ana@example.com', HOME)
  await fingerprint(p)
  await until('locked, it offers to set up a fingerprint first', has(p, 'Locked', 'Set up fingerprint'))
  await press(p, 'Set up fingerprint')
  await until('making a passkey opens the vault', has(p, 'Nothing here yet'))

  const bars = { name: 'bars.webm', mimeType: 'video/webm', buffer: fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm')) }
  await press(p, 'Add')
  await until('the form has the keyboard', () => p.evaluate(() => document.activeElement?.closest('dialog.sheet') != null))
  await p.setInputFiles('dialog.sheet input[type=file][multiple]', [bars])
  await p.click('dialog.sheet [type=submit]')
  await until('the video is on the timeline', shows(p, 'bars.webm'), LONG)
  const item = sql(`SELECT id FROM vault.items WHERE name = 'bars.webm'`)
  check('even a small video finishes as a sealed upload', sql(`SELECT multipart_complete FROM vault.items WHERE id = '${item}'`) === 't')

  // A refused address says why, keeps what was typed, and a second try goes through. Nothing is made for the first.
  await require('./lib/keeping.cjs').playerStorage(p)
  await shareForm(p)
  check('no public link is offered by default', await p.locator('dialog.sheet input[name=link]').count() === 0 && count('SELECT count(*) FROM vault.links') === 0)
  await p.fill('dialog.sheet input[name=email]', 'not-an-address')
  await p.click('dialog.sheet [type=submit]')
  await until('the address is refused, and says why', async () => (await sheet(p)).includes('Enter a valid email address.'))
  check('with the address still typed', await p.locator('dialog.sheet input[name=email]').inputValue() === 'not-an-address')
  check('and nothing made', count('SELECT count(*) FROM vault.video_grants') === 0)
  await p.fill('dialog.sheet input[name=email]', 'bo@example.com')
  await p.click('dialog.sheet [type=submit]')
  await until('confirmed: who, until when, and the warning', async () => {
    const t = await sheet(p)
    return t.includes('Shared with bo@example.com') && t.includes('Access ends') && t.includes('Anyone you share with can keep and forward a copy they save, even after access ends.')
  })
  await shot(p, 'vault-next-invite')
  // Passing it on shows the link (the phone can't share here), as an invitation's, not a public one.
  await p.click('dialog.sheet [type=submit]')
  await until('the invitation link is shown to copy', async () => (await p.locator('dialog.sheet input[name=link]').inputValue().catch(() => '')).endsWith(`/watch/${sql(`SELECT id FROM vault.video_grants WHERE recipient = 'bo@example.com'`)}`))
  check('the invitation is not a public link', count('SELECT count(*) FROM vault.links') === 0)
  const link = await p.locator('dialog.sheet input[name=link]').inputValue()
  check('the member, not the recipient, gets nothing from it', (await p.request.get(link, { maxRedirects: 0 })).status() === 404)
  await p.click('dialog.sheet [type=submit]')

  // A second recipient, the same way.
  await inFilm(p, 'More')
  await inFilm(p, 'Share')
  await p.fill('dialog.sheet input[name=email]', 'cy@example.com')
  await p.click('dialog.sheet [type=submit]')
  await until('confirmed for cy', async () => (await sheet(p)).includes('Shared with cy@example.com'))
  await p.click('dialog.sheet [type=submit]')
  await until('its link is shown', async () => (await p.locator('dialog.sheet input[name=link]').inputValue().catch(() => '')).includes('/watch/'))
  await p.click('dialog.sheet [type=submit]')
  check('two invitations, one each', count('SELECT count(*) FROM vault.video_grants WHERE revoked_at IS NULL') === 2)

  // Cancel at the address takes nothing; cancel after it's made takes that invitation back, and no other.
  await inFilm(p, 'More')
  await inFilm(p, 'Share')
  await p.fill('dialog.sheet input[name=email]', 'ee@example.com')
  await p.locator('dialog.sheet').getByRole('button', { name: 'Cancel', exact: true }).click()
  await until('cancelled: the form is gone', async () => !(await sheet(p)).includes('Email address'))
  check('and nothing was made for it', count(`SELECT count(*) FROM vault.video_grants WHERE recipient = 'ee@example.com'`) === 0)
  await inFilm(p, 'More')
  await inFilm(p, 'Share')
  await p.fill('dialog.sheet input[name=email]', 'dd@example.com')
  await p.click('dialog.sheet [type=submit]')
  await until('made for dd', async () => (await sheet(p)).includes('Shared with dd@example.com'))
  await p.locator('dialog.sheet').getByRole('button', { name: 'Cancel', exact: true }).click()
  await until('taken back', async () => count(`SELECT count(*) FROM vault.video_grants WHERE recipient = 'dd@example.com' AND revoked_at IS NOT NULL`) === 1)
  check('and only that one', count('SELECT count(*) FROM vault.video_grants WHERE revoked_at IS NULL') === 2)
  await inFilm(p, 'Close')

  // Shared links lists both; revoking bo takes just bo's.
  await press(p, 'Shared links')
  await until('both invitations are listed, with who and until when', async () => {
    const t = await p.locator('main').innerText()
    return t.includes('Shared with bo@example.com') && t.includes('Shared with cy@example.com') && t.includes('Until')
  })
  await shot(p, 'vault-next-invitations')
  await p.locator('article', { hasText: 'bo@example.com' }).getByRole('button', { name: 'Revoke invitation', exact: true }).click()
  await until('bo is revoked, and only bo', async () => !(await p.locator('main').innerText()).includes('bo@example.com') && (await p.locator('main').innerText()).includes('cy@example.com'), LONG)
  check('bo’s invitation is revoked in the vault', count(`SELECT count(*) FROM vault.video_grants WHERE recipient = 'bo@example.com' AND revoked_at IS NOT NULL`) === 1)
  check('cy’s is still working', count(`SELECT count(*) FROM vault.video_grants WHERE recipient = 'cy@example.com' AND revoked_at IS NULL`) === 1)
  check('and the public links are still none', count('SELECT count(*) FROM vault.links') === 0)
  await press(p, 'Back to the vault')

  // The public link is only made by its own choice, and it's listed beside the invitations as it always was.
  await shareForm(p)
  check('the public link is not made by opening the form', count('SELECT count(*) FROM vault.links') === 0)
  await until('Share shows who can already watch the full video', async () => {
    const t = await sheet(p)
    return t.includes('cy@example.com') && !t.includes('bo@example.com') && t.includes('all current and future cuts')
  })
  await p.click('dialog.sheet button:has-text("Anyone with the link")')
  await until('then it is, and shown to copy', async () => await p.locator('dialog.sheet input[name=link]').count() === 1)
  check('one public link, made by that choice', count('SELECT count(*) FROM vault.links') === 1)
  const shared = await p.locator('dialog.sheet input[name=link]').inputValue()
  // A cut created later is available under the same link, with no account or editing controls.
  const cut = sql(`INSERT INTO vault.sections (item_id, owner, name, revision, ranges)
    VALUES ('${item}', 'ana@example.com', 'Later cut', 1, '[{"from":1,"to":4}]') RETURNING id`)
  const visitor = await p.context().browser().newContext()
  const page = await visitor.newPage()
  await page.goto(`${shared}?cut=${cut}`)
  await require('./lib/keeping.cjs').playerStorage(page)
  await page.locator('#watch').click()
  await playCopy(page)
  await until('a public viewer can find the new cut', async () => (await page.locator('.sections').innerText()).includes('Later cut'), LONG)
  await page.locator('.cut-toggle').click()
  check('a public viewer can only play', await page.locator('.section-list').getByText('▶ 1. 0:01 – 0:04').isVisible() &&
    !(await page.locator('.sections').innerText()).includes('Make a copy'))
  const publicList = await (await visitor.request.get(`${shared}/cuts`)).json()
  check('the public list omits owner identities', publicList.cuts.length === 1 && !publicList.cuts[0].mine && !publicList.cuts[0].author)
  await p.click('dialog.sheet [type=submit]')
  await inFilm(p, 'Close')
  await press(p, 'Shared links')
  await until('the public link is listed too', has(p, 'Shared by', 'Stop sharing', 'Shared with cy@example.com'))
  await press(p, 'Back to the vault')
  const badge = p.locator('button.access')
  await until('the tile distinguishes public access and an invitation', async () => (await badge.textContent()) === 'Public + 1')
  await badge.click()
  const access = p.locator('dialog.sheet .access-list')
  await until('both are manageable without playing the video', async () => (await access.innerText()).includes('cy@example.com') &&
    (await access.innerText()).includes('Anyone with the link') && !(await p.locator('#film').count()))
  await access.getByText('Stop link').click()
  await until('stopping the public link leaves the named invitation', async () => (await badge.textContent()) === 'Shared · 1' &&
    (await access.innerText()).includes('cy@example.com') && !(await access.innerText()).includes('Anyone with the link'))
  check('stopping a public link also stops access to cuts', (await visitor.request.get(`${shared}/cuts`)).status() === 404)
  await visitor.close()
  await access.getByRole('button', { name: 'Revoke', exact: true }).click()
  await until('revoking the last invitation removes the badge', async () => (await access.innerText()).includes('Vault members only') &&
    !(await badge.count()) && count('SELECT count(*) FROM vault.video_grants WHERE revoked_at IS NULL') === 0)
  await p.locator('dialog.sheet [data-cancel]').click()

  // Signing out clears this browser's copies first, then goes on; the page waits for that to land.
  await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), signOut(p)])
  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 150_000)
