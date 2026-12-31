// Vault in a browser: it's kept to the `vault` group, so someone not in it is turned away (and the API refuses
// them). Node plays the phone for the route checks. Chrome's virtual authenticator drives the actual page.
const crypto = require('crypto')
const { run, sql, check, until, tree, tap, held, hold, serverErrors, PORT } = require('./harness.cjs')

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const RP = 'vault.localhost', ORIGIN = `http://${RP}:${PORT}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64 = b => Buffer.from(b).toString('base64url')

// A phone with one passkey for this site.
function phone() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const id = crypto.randomBytes(16)
  let count = 0
  const data = (flags, n) => { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([sha(RP), Buffer.from([flags]), c]) }
  const client = (type, challenge, origin = ORIGIN) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  return {
    id: b64(id),
    make: (options, origin) => ({ id: b64(id), clientDataJSON: b64(client('webauthn.create', options.challenge, origin)), authenticatorData: b64(data(0x45, 0)), publicKey: b64(publicKey.export({ type: 'spki', format: 'der' })) }),
    prove(options, { flags = 0x05, again = false } = {}) {
      if (!again) count++
      const a = data(flags, count), c = client('webauthn.get', options.challenge)
      return { id: b64(id), clientDataJSON: b64(c), authenticatorData: b64(a), signature: b64(crypto.sign('sha256', Buffer.concat([a, sha(c)]), privateKey)) }
    },
  }
}

async function originals(page, other, api) {
  const path = '/api/vault/items'
  const photo = { name: 'hill.jpg', mimeType: 'image/jpeg', buffer: crypto.randomBytes(2048) }
  const video = { name: 'river.mov', mimeType: 'video/quicktime', buffer: crypto.randomBytes(3000000) }
  const metadata = { name: photo.name, kind: photo.mimeType, size: photo.buffer.length }
  const ask = changes => api(page, 'POST', path, { ...metadata, ...changes })
  for (const bad of [{ kind: 'text/plain' }, { kind: 'image/' }, { size: 0 }, { size: 4000000001 }]) {
    check(`no ticket for ${JSON.stringify(bad)}`, (await ask(bad)).status === 400)
  }
  check('4 GB is allowed', (await ask({ size: 4000000000 })).status === 200)
  const { id, url, receipt } = (await ask({})).body
  const params = new URL(url).searchParams
  check('ticket signs size and type for ten minutes', params.get('X-Amz-Expires') === '600' &&
    params.get('X-Amz-SignedHeaders') === 'content-length;content-type;host')
  const confirm = (p, changes) => api(p, 'PUT', `${path}/${id}`, { ...metadata, receipt, ...changes })
  check('nothing is added before the bucket has it', (await confirm(page)).status === 400 && sql('SELECT count(*) FROM vault.items') === '0')
  const choose = async files => {
    await tap(page, 'Add')
    await page.setInputFiles('dialog input[type=file][multiple][accept="image/*,video/*"]', files)
    await page.click('dialog [value=ok]')
  }
  hold.slow = 350
  await choose([photo, video])
  if (!process.env.BUCKET_NAME) await until('progress reaches the second original', async () => (await page.innerText('#progress')).includes('2 of 2'))
  await until('both names and attribution appear', has(page, photo.name, video.name, 'Added by Ana'))
  hold.slow = 0
  check('the reminder follows a successful batch', (await page.innerText('#news')).includes("Added 2. Delete them from your phone's gallery"))
  const list = async (p, query = '') => (await api(p, 'GET', `/api/vault${query}`)).body.items
  const items = await list(other)
  check('another unlocked member sees the latest first', items.length === 2 && items[0].kind === 'video' && items[1].kind === 'photo')
  for (const file of [photo, video]) {
    const item = items.find(i => i.name === file.name)
    check('original metadata', item.mime === file.mimeType && item.bytes === file.buffer.length && item.added_by === 'Ana')
    if (!process.env.BUCKET_NAME) check('original bytes unchanged', held.get(`local/vault/originals/${item.id}`)?.bytes.equals(file.buffer))
  }
  if (!process.env.BUCKET_NAME) {
    held.set(`local/vault/originals/${id}`, { bytes: photo.buffer, type: photo.mimeType })
    check('the confirmation belongs to the ticket owner', (await confirm(other)).status === 400)
    check('the signed size cannot change', (await confirm(page, { size: 1 })).status === 400)
    check('confirming twice saves once', (await confirm(page)).status === 204 && (await confirm(page)).status === 204 && (await list(page)).length === 3)
  }
  await choose([{ ...photo, name: 'peak.jpg' }, { name: 'skip.txt', mimeType: 'text/plain', buffer: Buffer.from('skip') }])
  await until('a partial batch reports only confirmed files', async () => (await page.innerText('#news')).includes('Added 1 before stopping'))
  await until('the confirmed file remains visible', has(page, 'peak.jpg'))
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, added_by, taken_at)
    SELECT 'old-' || n, 'photo', 'image/jpeg', 1, 'fam@example.com', '2000-01-01' FROM generate_series(1,201) n;
    UPDATE vault.items SET deleted_at = now() WHERE id = 'old-1'`)
  const first = await list(page), rest = await list(page, `?before=${first.at(-1).id}`)
  const ids = new Set([...first, ...rest].map(i => i.id))
  check('pages of 200 cover tied dates exactly once and omit trash', first.length === 200 &&
    ids.size === first.length + rest.length && !ids.has('old-1') && ids.size === Number(sql('SELECT count(*) FROM vault.items WHERE deleted_at IS NULL')))
  await page.reload()
  await until('reopening lists the originals', has(page, 'peak.jpg'))
  await page.mouse.move(200, 400)
  await page.mouse.wheel(0, 50000)
  await until('the first page offers more', has(page, 'More'))
  await tap(page, 'More')
  await until('the last page extends the first', async () => {
    const words = await tree(page)
    return !words.includes('More') && words.includes('Added by Fam')
  })
}

run(async person => {
  const stranger = await person('vault', 'fam@example.com')
  await until('someone not in the group is turned away', () => stranger.url().includes('/ask'))
  check('and so is what they ask for', (await stranger.api('GET', '/api/vault')).status() === 403)

  sql(`DELETE FROM vault.items; DELETE FROM vault.passkeys; INSERT INTO auth.grants (email, target, granted_by) VALUES ('fam@example.com', 'group:vault', 'test')`)
  const member = await person('vault', 'fam@example.com')
  await until('a member sees setup before any contents', has(member, 'Vault', 'Locked', 'Set up fingerprint'))
  const api = async (p, method, path, data) => { const r = await p.api(method, path, data); return { status: r.status(), body: await r.json().catch(() => null) } }

  const first = await api(member, 'GET', '/api/vault')
  check('it starts locked, with no fingerprint set up', first.status === 200 && first.body.locked === true && first.body.has_passkey === false, first)
  check('so there is nothing to unlock with yet', (await api(member, 'POST', '/api/vault/unlock/options')).status === 400)

  // Setting one up.
  const mine = phone()
  const made = await api(member, 'POST', '/api/vault/passkeys/options')
  const o = made.body
  check('a first fingerprint needs only signing in', made.status === 200 && o.rp.id === RP && o.pubKeyCredParams[0].alg === -7 && o.authenticatorSelection.userVerification === 'required', made)
  check('and names them by a hash, never their email', o.user.id.length === 43 && !o.user.id.includes('fam'))
  check('one made for another address is refused', (await api(member, 'POST', '/api/vault/passkeys', mine.make(o, 'https://evil.example.com'))).status === 403)
  check('and that used its challenge up', (await api(member, 'POST', '/api/vault/passkeys', mine.make(o))).status === 409)
  const fresh = (await api(member, 'POST', '/api/vault/passkeys/options')).body
  const kept = await api(member, 'POST', '/api/vault/passkeys', mine.make(fresh))
  check('set up, the vault is open', kept.status === 200 && kept.body.locked === false, kept)
  check('with only its key kept', sql(`SELECT owner || ' ' || length(public_key) FROM vault.passkeys`) === 'fam@example.com 65')
  check('and open it stays', (await api(member, 'GET', '/api/vault')).body.locked === false)

  // Locking, and unlocking.
  check('locking', (await member.api('POST', '/api/vault/lock')).status() === 204)
  const shut = (await api(member, 'GET', '/api/vault')).body
  check('locks it', shut.locked === true && shut.has_passkey === true, shut)
  check("and another fingerprint can't be added while it's locked", (await api(member, 'POST', '/api/vault/passkeys/options')).status === 423)
  // The page still offers setup because the API registered the key in the meantime.
  await tap(member, 'Set up fingerprint')
  await until('423 switches the stale setup page to unlock', has(member, 'Locked', 'Unlock with fingerprint'))
  const ask = (await api(member, 'POST', '/api/vault/unlock/options')).body
  check('unlocking asks for that passkey, with a fingerprint', ask.rpId === RP && ask.allowCredentials[0].id === mine.id && ask.userVerification === 'required', ask)
  check('a tap without a fingerprint is refused', (await api(member, 'POST', '/api/vault/unlock', mine.prove(ask, { flags: 0x01 }))).status === 403)
  const again = (await api(member, 'POST', '/api/vault/unlock/options')).body
  const proof = mine.prove(again)
  const opened = await api(member, 'POST', '/api/vault/unlock', proof)
  check('the fingerprint unlocks it', opened.status === 200 && opened.body.locked === false, opened)
  check('noting it was used', sql(`SELECT sign_count || ' ' || (used_at IS NOT NULL) FROM vault.passkeys`) === '2 true')
  check('the same answer twice is no use', (await api(member, 'POST', '/api/vault/unlock', proof)).status === 409)
  const later = (await api(member, 'POST', '/api/vault/unlock/options')).body
  check('nor a copy of the passkey that counts behind it', (await api(member, 'POST', '/api/vault/unlock', mine.prove(later, { again: true }))).status === 403)
  check('nor a passkey that is not theirs', (await api(member, 'POST', '/api/vault/unlock', phone().prove((await api(member, 'POST', '/api/vault/unlock/options')).body))).status === 403)
  check('unlocked, every answer keeps it open another hour', (await member.api('GET', '/api/vault')).headers()['set-cookie']?.includes('vault-unlock='))

  const admin = await person('vault', 'ana@example.com')
  await until('another account starts with setup', has(admin, 'Set up fingerprint'))
  const cdp = await admin.context().newCDPSession(admin)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } })
  await tap(admin, 'Set up fingerprint')
  await until('creating a passkey opens the vault', has(admin, 'Nothing here yet', 'Lock'))
  await tap(admin, 'Lock')
  await until('Lock hides the contents', has(admin, 'Locked', 'Unlock with fingerprint'))
  check('the server agrees it is locked', (await api(admin, 'POST', '/api/vault/passkeys/options')).status === 423)
  check('locked users cannot start or confirm uploads', (await api(admin, 'POST', '/api/vault/items')).status === 423 &&
    (await api(admin, 'PUT', '/api/vault/items/unknown')).status === 423)
  await tap(admin, 'Unlock with fingerprint')
  await until('the same authenticator opens it again', has(admin, 'Nothing here yet', 'Lock'))
  check('unlock reached the server', (await api(admin, 'GET', '/api/vault')).body.locked === false)
  const refreshed = admin.waitForResponse(r => r.url() === `${ORIGIN}/api/vault`)
  check('only a hidden page is blurred', await admin.evaluate(() => {
    const filter = () => getComputedStyle(document.documentElement).filter
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    const hidden = filter()
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
    return hidden.startsWith('blur(') && filter() === 'none'
  }))
  check('coming back leaves it unlocked', !(await (await refreshed).json()).locked)
  await originals(admin, member, api)

  // Another person's unlock is no use to them, even after opening it here.
  const theirs = (await member.context().cookies()).find(c => c.name.endsWith('vault-unlock'))
  await admin.context().addCookies([theirs])
  check("someone else's unlock doesn't open it for them", (await api(admin, 'GET', '/api/vault')).body.locked === true)
  check('no names leak into the locked listing', (await api(admin, 'GET', '/api/vault')).body.items.length === 0)
  await admin.reload()
  await until('reopening checks the cookie before showing contents', has(admin, 'Locked', 'Unlock with fingerprint'))
  check('nothing went wrong', serverErrors().length === 0, serverErrors())
})
