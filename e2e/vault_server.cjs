// What only Vault's server decides, asked as a phone and a stranger would ask it, with no page: who's let in, passkeys made
// and used only for this address and each challenge once, the unlock being one person's, links that show one item to anyone
// until they stop and that guessing at gets nowhere, and the trash, which stops links and, after 30 days, empties itself.
// The page itself is apps/vault/tests/preview.cjs; the verifying itself is server/passkey_tests.blood.
const crypto = require('crypto')
const { run, sql, check, held, down, up, serverErrors, serverLog, PORT } = require('./harness.cjs')

const RP = 'vault.localhost', ORIGIN = `http://${RP}:${PORT}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64 = b => Buffer.from(b).toString('base64url')
const hash = token => sha(token).toString('hex')
const ITEM = '00000000-0000-4000-8000-000000000001'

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

// Asked with nobody signed in, from address `from`, without following a redirect.
const anyone = async (path, from = '198.51.100.1') => {
  const r = await fetch(ORIGIN + path, { redirect: 'manual', headers: { 'Fly-Client-IP': from } })
  return { status: r.status, location: r.headers.get('location') ?? '', body: await r.text() }
}

run(async person => {
  const api = async (p, method, path, data) => { const r = await p.api(method, path, data); return { status: r.status(), body: await r.json().catch(() => null), headers: r.headers() } }
  sql('DELETE FROM vault.uploads; DELETE FROM vault.links; DELETE FROM vault.clips; DELETE FROM vault.items; DELETE FROM vault.passkeys')

  const stranger = await person('vault', 'fam@example.com', '/api/me')
  for (const [method, path] of [['GET', '/api/vault'], ['POST', '/api/vault/passkeys/options'], ['POST', `/api/vault/items/${ITEM}/links`], ['GET', '/api/vault/trash']]) {
    check(`someone not let in is refused ${method} ${path}`, (await api(stranger, method, path)).status === 403)
  }
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('fam@example.com', 'group:vault', 'test')`)
  const member = stranger

  // Setting a passkey up: only for this address, and each challenge once.
  const first = await api(member, 'GET', '/api/vault')
  check('let in, it starts locked, with no fingerprint set up', first.status === 200 && first.body.locked === true && first.body.has_passkey === false, first)
  check('so there is nothing to unlock with yet', (await api(member, 'POST', '/api/vault/unlock/options')).status === 400)
  const mine = phone()
  const o = (await api(member, 'POST', '/api/vault/passkeys/options')).body
  check('it asks for a passkey for this address, checked with a fingerprint', o.rp.id === RP && o.pubKeyCredParams[0].alg === -7 && o.authenticatorSelection.userVerification === 'required', o)
  check('naming them by a hash, never their email', o.user.id.length === 43 && !o.user.id.includes('fam'))
  check('one made for another address is refused', (await api(member, 'POST', '/api/vault/passkeys', mine.make(o, 'https://evil.example.com'))).status === 403)
  check('and that used its challenge up', (await api(member, 'POST', '/api/vault/passkeys', mine.make(o))).status === 409)
  const kept = await api(member, 'POST', '/api/vault/passkeys', mine.make((await api(member, 'POST', '/api/vault/passkeys/options')).body))
  check('set up, the vault is open', kept.status === 200 && kept.body.locked === false, kept)
  check('with only its key kept', sql(`SELECT owner || ' ' || length(public_key) FROM vault.passkeys`) === 'fam@example.com 65')

  // Locking, and unlocking.
  check('locking', (await api(member, 'POST', '/api/vault/lock')).status === 204)
  check('locks it', (await api(member, 'GET', '/api/vault')).body.locked === true)
  check("another fingerprint can't be added while it's locked", (await api(member, 'POST', '/api/vault/passkeys/options')).status === 423)
  for (const [method, path] of [['POST', '/api/vault/items'], ['PUT', '/api/vault/items/unknown'], ['POST', '/api/vault/thumbs'], ['POST', `/api/vault/items/${ITEM}/links`], ['GET', '/api/vault/links'], ['DELETE', `/api/vault/items/${ITEM}`], ['GET', '/api/vault/trash']]) {
    check(`locked, ${method} ${path} needs unlocking`, (await api(member, method, path)).status === 423)
  }
  const ask = (await api(member, 'POST', '/api/vault/unlock/options')).body
  check('unlocking asks for that passkey, with a fingerprint', ask.rpId === RP && ask.allowCredentials[0].id === mine.id && ask.userVerification === 'required', ask)
  check('a tap without a fingerprint is refused', (await api(member, 'POST', '/api/vault/unlock', mine.prove(ask, { flags: 0x01 }))).status === 403)
  const proof = mine.prove((await api(member, 'POST', '/api/vault/unlock/options')).body)
  const opened = await api(member, 'POST', '/api/vault/unlock', proof)
  check('the fingerprint unlocks it', opened.status === 200 && opened.body.locked === false, opened)
  check('noting it was used', sql(`SELECT sign_count || ' ' || (used_at IS NOT NULL) FROM vault.passkeys`) === '2 true')
  check('the same answer twice is no use', (await api(member, 'POST', '/api/vault/unlock', proof)).status === 409)
  check('nor a copy of the passkey that counts behind it', (await api(member, 'POST', '/api/vault/unlock', mine.prove((await api(member, 'POST', '/api/vault/unlock/options')).body, { again: true }))).status === 403)
  check('nor a passkey that is not theirs', (await api(member, 'POST', '/api/vault/unlock', phone().prove((await api(member, 'POST', '/api/vault/unlock/options')).body))).status === 403)
  check('unlocked, every answer keeps it open another hour', (await api(member, 'GET', '/api/vault')).headers['set-cookie']?.includes('vault-unlock='))

  // Someone else's unlock opens nothing for another person.
  const other = await person('vault', 'ana@example.com', '/api/me')
  await other.context().addCookies([(await member.context().cookies()).find(c => c.name.endsWith('vault-unlock'))])
  const theirs = await api(other, 'GET', '/api/vault')
  check("someone else's unlock doesn't open it for them", theirs.body.locked === true && theirs.body.items.length === 0, theirs.body)

  // A link shows one item to anyone who has it: a page with the item and a download, and nothing else.
  held.set(`local/vault/originals/${ITEM}`, { type: 'video/webm', bytes: Buffer.from('the film') })
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by) VALUES ('${ITEM}', 'video', 'video/webm', 8, 'bars "1".webm', 'fam@example.com')`)
  const share = async () => {
    const made = await api(member, 'POST', `/api/vault/items/${ITEM}/links`)
    return { ...made.body, token: new URL(made.body.link).pathname.split('/')[2] }
  }
  const { link, until: ends, token } = await share()
  check('a link for a week, holding a token of 32 random bytes', link === `${ORIGIN}/s/${token}` && token.length === 43 && Math.abs(Date.parse(ends) - Date.now() - 7 * 864e5) < 60e3, link)
  check('kept only as its hash', sql(`SELECT count(*) FROM vault.links WHERE token_hash = '${hash(token)}' AND made_by = 'fam@example.com'`) === '1' &&
    sql(`SELECT count(*) FROM vault.links WHERE token_hash LIKE '%${token}%'`) === '0')
  const page = await anyone(`/s/${token}`)
  check('someone not signed in opens it', page.status === 200 && page.body.includes(`src="/s/${token}/file"`) && page.body.includes(`href="/s/${token}/file?download=1"`), page.status)
  check('and sees nothing else of the vault', !page.body.includes('fam@') && !page.body.includes('Fam') && !page.body.includes(ITEM) && !page.body.includes('bars'), page.body)
  const plain = await anyone(`/s/${token}/file`), saved = await anyone(`/s/${token}/file?download=1`)
  check('its file is a bucket link for five minutes', plain.status === 302 && plain.location.includes(`/vault/originals/${ITEM}?`) && plain.location.includes('X-Amz-Expires=300') && !plain.location.includes('disposition'), plain.location)
  check('which the bucket answers', Buffer.from(await (await fetch(plain.location)).arrayBuffer()).equals(Buffer.from('the film')))
  check('saved as its name when downloaded', saved.status === 302 && /response-content-disposition=attachment%3B%20filename%3D%22bars.*1.*\.webm%22/.test(saved.location), saved.location)
  check('nor can what is not there be shared', (await api(member, 'POST', '/api/vault/items/00000000-0000-4000-8000-000000000009/links')).status === 404)

  // Until someone stops sharing it, it runs out, or the item is deleted.
  const listed = (await api(member, 'GET', '/api/vault/links')).body.links
  check('shared links lists it, by its hash', listed.length === 1 && listed[0].id === hash(token) && listed[0].name === 'bars "1".webm', listed)
  check('stopping it', (await api(member, 'DELETE', `/api/vault/links/${hash(token)}`)).status === 204)
  const stopped = await anyone(`/s/${token}`)
  check('and the link stops, page and file', stopped.status === 404 && stopped.body.includes('This link has expired') && (await anyone(`/s/${token}/file`)).status === 404)
  const later = (await share()).token
  sql(`UPDATE vault.links SET expires_at = now() - interval '1 second' WHERE token_hash = '${hash(later)}'`)
  check('a link that ran out stops', (await anyone(`/s/${later}`)).status === 404 && (await anyone(`/s/${later}/file`)).status === 404)
  check('and nothing not a token is looked for', (await anyone('/s/not-a-token')).status === 404)

  // The trash: its links stop for good, even once it's restored.
  const gone = (await share()).token
  check('deleting puts it in the trash', (await api(member, 'DELETE', `/api/vault/items/${ITEM}`)).status === 204 &&
    sql(`SELECT deleted_by FROM vault.items WHERE id = '${ITEM}'`) === 'fam@example.com')
  check('whose link stops', (await anyone(`/s/${gone}`)).status === 404 && (await anyone(`/s/${gone}/file`)).status === 404 &&
    sql(`SELECT revoked_at IS NOT NULL FROM vault.links WHERE token_hash = '${hash(gone)}'`) === 't')
  check('nor can it be deleted twice, or shared', (await api(member, 'DELETE', `/api/vault/items/${ITEM}`)).status === 404 &&
    (await api(member, 'POST', `/api/vault/items/${ITEM}/links`)).status === 404)
  check('restored', (await api(member, 'POST', `/api/vault/items/${ITEM}/restore`)).status === 204)
  check('its old link still stopped', (await anyone(`/s/${gone}`)).status === 404)
  check('only what is in the trash can be restored', (await api(member, 'POST', `/api/vault/items/${ITEM}/restore`)).status === 404)
  check('no token or link is logged', ![token, later, gone].some(t => serverLog().includes(t)))

  // Guessing at links gets nowhere: 120 a minute from one address, and that address only.
  let refused = -1
  for (let i = 0; i < 125 && refused < 0; i++) if ((await anyone(`/s/${b64(crypto.randomBytes(32))}`, '203.0.113.7')).status === 429) refused = i
  check('guessing at links is refused after 120 in a minute', refused === 120, refused)
  check('from that address only', (await anyone(`/s/${b64(crypto.randomBytes(32))}`, '203.0.113.8')).status === 404)

  // After 30 days in the trash it goes for good, row and files, when the vault is next opened; a clip cut from it stays.
  const [old, recent, clip] = [7, 8, 9].map(k => `00000000-0000-4000-8000-00000000000${k}`)
  for (const i of [old, recent]) {
    held.set(`local/vault/originals/${i}`, { type: 'video/mp4', bytes: Buffer.from('x') })
    held.set(`local/vault/thumbs/${i}.jpg`, { type: 'image/jpeg', bytes: Buffer.from('x') })
  }
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, has_thumb, deleted_at, deleted_by, clip_of) VALUES
    ('${old}', 'video', 'video/mp4', 1, 'old.mp4', 'ana@example.com', true, now() - interval '31 days', 'ana@example.com', NULL),
    ('${recent}', 'video', 'video/mp4', 1, 'recent.mp4', 'ana@example.com', true, now() - interval '29 days', 'ana@example.com', NULL),
    ('${clip}', 'video', 'video/mp4', 1, 'old 0:01–0:02', 'ana@example.com', false, NULL, NULL, '${old}')`)
  // Emptied at most once an hour, and it was opened a moment ago: a server just started hasn't yet.
  check('opened before it is due, nothing goes', (await api(member, 'GET', '/api/vault/trash')).body.items.some(i => i.name === 'old.mp4'))
  check('nothing went wrong on the server before it stopped', serverErrors().length === 0, serverErrors())
  await down()
  await up()
  const trash = (await api(member, 'GET', '/api/vault/trash')).body.items.map(i => i.name)
  check('after 30 days it goes for good, row and files', sql(`SELECT count(*) FROM vault.items WHERE id = '${old}'`) === '0' &&
    !held.has(`local/vault/originals/${old}`) && !held.has(`local/vault/thumbs/${old}.jpg`) && !trash.includes('old.mp4'), trash)
  check('but not before', trash.includes('recent.mp4') && held.has(`local/vault/originals/${recent}`))
  check('and a clip cut from it stays', sql(`SELECT count(*) FROM vault.items WHERE id = '${clip}' AND deleted_at IS NULL`) === '1')

  sql('DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
})
