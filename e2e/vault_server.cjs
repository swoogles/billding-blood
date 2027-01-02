// What only Vault's server decides, asked as a phone and a stranger would ask it, with no page: who's let in, passkeys made
// and used only for this address and each challenge once, the unlock being one person's, links that show one item to anyone
// until they stop and that guessing at gets nowhere, and the trash, which stops links and, after 30 days, empties itself.
// The page itself is apps/vault/tests/preview.cjs; the verifying itself is server/passkey_tests.blood.
const crypto = require('crypto')
const { execFile, execFileSync, spawn } = require('child_process')
const { mkdtempSync, rmSync } = require('fs')
const { homedir } = require('os')
const { join } = require('path')
const { promisify, isDeepStrictEqual } = require('util')
const { url } = require('./copies.cjs')
const { run, sql, check, until, held, hold, down, up, serverErrors, serverLog, mail, nap, uploads, DB, PORT } = require('./harness.cjs')

const RP = 'vault.localhost', ORIGIN = `http://${RP}:${PORT}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64 = b => Buffer.from(b).toString('base64url')
const hash = token => sha(token).toString('hex')
const ITEM = '00000000-0000-4000-8000-000000000001'
const SECOND = '00000000-0000-4000-8000-000000000002'
const PHOTO = '00000000-0000-4000-8000-000000000003'
const MEMBER = 'fam@example.com', FIRST_RECIPIENT = 'first@example.com', SECOND_RECIPIENT = 'second@example.com'
const FIRST_ALIAS = ` ${FIRST_RECIPIENT.toUpperCase()} `
// The account a browser keeps its copies under: the dev key this server uses, over "vault-local:" and the address.
const account = email => crypto.createHmac('sha256', 'only for localhost with dev login').update(`vault-local:${email}`).digest('base64url')
// A video's bytes for a single part, and the fingerprint the device would send for them: SHA-256 of the part's digest.
const FILE = Buffer.from('0123456789abcdefg'), fingerprint = bytes => sha(sha(bytes)).toString('hex')

// Call the same server helpers without adding routes to the app.
const fixture = mkdtempSync(join(__dirname, '../out/vault-grants-'))
process.on('exit', () => rmSync(fixture, { recursive: true, force: true }))
const driver = join(fixture, 'grants')
execFileSync(process.env.BLOOD || join(homedir(), '.blood/bin/blood'), ['build', 'billding.grant_fixture.main', '--dev', '-o', driver], { stdio: 'inherit' })
const grantEnv = { ...process.env, DATABASE_URL: url(DB) }
const grant = (...args) => JSON.parse(execFileSync(driver, args, { env: grantEnv, encoding: 'utf8', timeout: 5000 }))
const make = (item, recipient) => grant('make', item, recipient, MEMBER)
const receive = (invite, account) => grant('receive', invite.id, account)
const grantId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function raceGrants() {
  const lock = spawn('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', DB], { stdio: ['pipe', 'ignore', 'inherit'] })
  lock.stdin.on('error', () => {}) // If psql exits early the lock wait below reports it.
  lock.stdin.write(`BEGIN;\nSELECT id FROM vault.items WHERE id = '${SECOND}' FOR UPDATE /* grant race */;\n`)
  try {
    await until('fixture locks the second video', () => sql(`
      SELECT count(*) FROM pg_stat_activity
      WHERE datname = current_database() AND state = 'idle in transaction' AND query LIKE '%/* grant race */%'`) === '1')
    const racing = Promise.all([FIRST_RECIPIENT, FIRST_ALIAS].map(async email => {
      const { stdout } = await promisify(execFile)(driver, ['make', SECOND, email, MEMBER], { env: grantEnv, timeout: 10000 })
      return JSON.parse(stdout)
    }))
    racing.catch(() => {}) // The callers may fail before they reach the barrier.
    await until('both duplicate creates wait for the video row', () => sql(`
      SELECT count(*) FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
        AND query LIKE '%FROM vault.items%FOR UPDATE%'`) === '2')
    lock.stdin.end('COMMIT;\n')
    const [first, duplicate] = await racing
    check('concurrent creates return the same invitation', grantId.test(first?.id) && isDeepStrictEqual(first, duplicate))
    check('one row was created by the race', sql(`SELECT count(*) FROM vault.video_grants WHERE item_id = '${SECOND}'`) === '1')
    return first
  } finally {
    if (!lock.stdin.writableEnded) lock.stdin.end('ROLLBACK;\n')
  }
}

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
  // The same, with the answer's body as text, for refusals that have none.
  const raw = async (p, path) => { const r = await p.api('GET', path); return { status: r.status(), text: await r.text(), headers: r.headers() } }
  sql('DELETE FROM vault.uploads; DELETE FROM vault.video_grants; DELETE FROM vault.links; DELETE FROM vault.clips; DELETE FROM vault.items; DELETE FROM vault.passkeys')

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
  for (const [method, path] of [['POST', '/api/vault/items'], ['PUT', '/api/vault/items/unknown'], ['POST', '/api/vault/thumbs'], ['POST', `/api/vault/items/${ITEM}/links`], ['GET', '/api/vault/links'], ['GET', `/api/vault/items/${ITEM}/media`], ['DELETE', `/api/vault/items/${ITEM}`], ['GET', '/api/vault/trash']]) {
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
  held.set(`local/vault/originals/${SECOND}`, { type: 'video/mp4', bytes: FILE })
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by) VALUES ('${ITEM}', 'video', 'video/webm', 8, 'bars "1".webm', 'fam@example.com')`)
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, width, height, seconds) VALUES
    ('${SECOND}', 'video', 'video/mp4', 17, 'second.mp4', '${MEMBER}', 640, 480, 4.5),
    ('${PHOTO}', 'photo', 'image/jpeg', 1, 'still.jpg', '${MEMBER}', NULL, NULL, NULL)`)
  check('grants require a live video and a valid recipient',
    make(PHOTO, FIRST_RECIPIENT) === 404 && make(crypto.randomUUID(), FIRST_RECIPIENT) === 404 && make(ITEM, 'invalid') === 400)
  const a = make(ITEM, FIRST_ALIAS)
  check('a grant names the canonical recipient and expires in seven days',
    grantId.test(a.id) && a.item === ITEM && a.recipient === FIRST_RECIPIENT && a.name === 'bars "1".webm' &&
    Math.abs(Date.parse(a.until) - Date.now() - 7 * 864e5) < 60e3 &&
    sql(`SELECT made_by FROM vault.video_grants WHERE id = '${a.id}'`) === MEMBER)
  const earlier = sql(`UPDATE vault.video_grants SET expires_at = now() + interval '1 day' WHERE id = '${a.id}'
    RETURNING to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)
  check('a duplicate keeps the original ID, recipient and expiry', isDeepStrictEqual({ ...a, until: earlier }, make(ITEM, FIRST_RECIPIENT)))
  const b = make(ITEM, SECOND_RECIPIENT)
  const otherVideo = await raceGrants()
  check('management lists grants soonest expiry first', grant('list')[0]?.id === a.id)
  check('the named recipient sees metadata for just the invitation video', isDeepStrictEqual(receive(otherVideo, FIRST_RECIPIENT), {
    item: SECOND, name: 'second.mp4', mime: 'video/mp4', bytes: 17, width: 640, height: 480, duration: 4.5,
    multipart_complete: false, until: otherVideo.until,
  }))
  check('the other recipient, the member, and an outsider cannot use the first grant',
    [SECOND_RECIPIENT, MEMBER, 'outsider@example.com'].every(account => receive(a, account) === null))
  sql(`UPDATE vault.video_grants SET expires_at = now() - interval '1 second' WHERE id = '${a.id}'`)
  check('only the first grant expires', receive(a, FIRST_RECIPIENT) === null &&
    receive(b, SECOND_RECIPIENT)?.item === ITEM && receive(otherVideo, FIRST_RECIPIENT)?.item === SECOND)
  check('the active list leaves out the expired grant', isDeepStrictEqual(grant('list').map(g => g.id).sort(), [b.id, otherVideo.id].sort()))
  const reissued = make(ITEM, FIRST_RECIPIENT)
  check('reissue retires the expired grant and gives it a new ID', reissued.id !== a.id && receive(reissued, FIRST_RECIPIENT)?.item === ITEM &&
    sql(`SELECT revoked_at IS NOT NULL FROM vault.video_grants WHERE id = '${a.id}'`) === 't')
  check('revoking one grant leaves the other intact', grant('revoke', b.id) === 204 && grant('revoke', b.id) === 404 &&
    receive(b, SECOND_RECIPIENT) === null && receive(reissued, FIRST_RECIPIENT)?.item === ITEM)
  const newB = make(ITEM, SECOND_RECIPIENT)
  check('one recipient can get a new grant after revoking', newB.id !== b.id && receive(newB, SECOND_RECIPIENT)?.item === ITEM)
  const share = async () => {
    const made = await api(member, 'POST', `/api/vault/items/${ITEM}/links`)
    return { ...made.body, token: new URL(made.body.link).pathname.split('/')[2] }
  }
  const { link, until: ends, token } = await share()
  check('a link for a week, holding a token of 32 random bytes', link === `${ORIGIN}/s/${token}` && token.length === 43 && Math.abs(Date.parse(ends) - Date.now() - 7 * 864e5) < 60e3, link)
  check('kept only as its hash', sql(`SELECT count(*) FROM vault.links WHERE token_hash = '${hash(token)}' AND made_by = 'fam@example.com'`) === '1' &&
    sql(`SELECT count(*) FROM vault.links WHERE token_hash LIKE '%${token}%'`) === '0')
  const page = await anyone(`/s/${token}`)
  check('public video opens without preloading', page.status === 200 && page.body.includes('/next/watch.js') && !page.body.includes('<video'), page.status)
  check('and sees nothing else of the vault', !page.body.includes('fam@') && !page.body.includes('Fam') && !page.body.includes(ITEM) && !page.body.includes('bars'), page.body)
  const plain = await anyone(`/s/${token}/file`), saved = await anyone(`/s/${token}/file?use=download`)
  check('public metadata has no link or account address', plain.status === 200 && !JSON.parse(plain.body).url && !plain.body.includes('@'))
  const url = JSON.parse(saved.body).url
  check('the public download lasts five minutes', url.includes('X-Amz-Expires=300') && (await fetch(url)).status === 200)
  check('nor can what is not there be shared', (await api(member, 'POST', '/api/vault/items/00000000-0000-4000-8000-000000000009/links')).status === 404)

  // Playing and saving: opening an item gives its metadata only. A link comes on an explicit ask, five minutes at most.
  const itemMedia = (id, query = '') => `/api/vault/items/${id}/media${query}`
  const shown = await api(member, 'GET', itemMedia(ITEM))
  check('a member opens an item to its metadata, with its account and no link', shown.status === 200 && isDeepStrictEqual(shown.body, {
    account: account(MEMBER), item: ITEM, version: null, bytes: 8, mime: 'video/webm', name: 'bars--1-.webm',
    width: null, height: null, duration: null, until: null, url: null, seconds: null,
  }), shown.body)
  check('which is not sent where a browser would keep it', shown.headers['cache-control'] === 'private, no-store' && shown.headers['referrer-policy'] === 'no-referrer')
  const whole = await api(member, 'GET', itemMedia(ITEM, '?use=download'))
  check('a whole download, for five minutes', whole.status === 200 && whole.body.seconds === 300 && whole.body.url.includes(`/vault/originals/${ITEM}?`), whole.body)
  const ranged = await fetch(whole.body.url, { headers: { Range: 'bytes=2-4' } })
  check('a range through it gets the bytes asked for, as 206', ranged.status === 206 && (await ranged.text()) === 'e f' && ranged.headers.get('content-range') === 'bytes 2-4/8', ranged.status)
  const saved1 = await raw(member, itemMedia(ITEM, '?use=save'))
  check('saving needs a version, which a direct upload has none of: 409', saved1.status === 409, saved1.text)
  check('a download link saves as its name', whole.body.url.includes('response-content-disposition=attachment%3B%20filename%3D%22bars--1-.webm%22') &&
    (await fetch(whole.body.url)).status === 200, whole.body)
  for (const query of ['?use=file', '?use=Stream', '?use=stream']) check(`an unknown use, ${query}, is refused`, (await raw(member, itemMedia(ITEM, query))).status === 400)
  check('nothing to show is a 404', (await api(member, 'GET', itemMedia('00000000-0000-4000-8000-000000000009'))).status === 404)

  // A link asked for again is a fresh one: one signed before a point the bucket refuses doesn't work, and one after it does.
  hold.signedAfter = Date.now()
  await nap(1100)
  const fresh = await api(member, 'GET', itemMedia(ITEM, '?use=download'))
  check('a link signed before the bucket cut-off is refused', (await fetch(whole.body.url, { headers: { Range: 'bytes=0-1' } })).status === 403)
  check('and a fresh one after it works', (await fetch(fresh.body.url, { headers: { Range: 'bytes=0-1' } })).status === 206)
  hold.signedAfter = 0

  // Uploads: a direct one is never final, so it has no version. A multipart one is, and its version names its bytes.
  const direct = (await api(member, 'POST', '/api/vault/items', { name: 'direct.webm', kind: 'video/webm', size: 17 })).body
  check('a direct upload is stored by its ticket', (await fetch(direct.url, { method: 'PUT', headers: { 'content-type': 'video/webm' }, body: FILE })).status === 200)
  check('and confirmed', (await api(member, 'PUT', `/api/vault/items/${direct.id}`, { name: 'direct.webm', kind: 'video/webm', size: 17, receipt: direct.receipt })).status === 204)
  check('which records it as not multipart complete, so it has no version', sql(`SELECT multipart_complete FROM vault.items WHERE id = '${direct.id}'`) === 'f' &&
    (await api(member, 'GET', itemMedia(direct.id))).body.version === null && (await raw(member, itemMedia(direct.id, '?use=save'))).status === 409)
  const multi = (await api(member, 'POST', '/api/vault/uploads', { name: 'multi.webm', kind: 'video/webm', size: 17, fingerprint: fingerprint(FILE) })).body.id
  const slice = (await api(member, 'POST', `/api/vault/uploads/${multi}/parts/1`, { fingerprint: fingerprint(FILE) })).body
  check('a multipart upload sends its one part', (await fetch(slice.url, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: FILE })).status === 200)
  check('and completes', (await api(member, 'POST', `/api/vault/uploads/${multi}/finish`, { fingerprint: fingerprint(FILE) })).status === 204)
  check('which records it as multipart complete', sql(`SELECT multipart_complete FROM vault.items WHERE id = '${multi}'`) === 't')
  const versioned = await api(member, 'GET', itemMedia(multi, '?use=save'))
  check('so its version names it, and a save gets a link', (await api(member, 'GET', itemMedia(multi))).body.version === `v1:${multi}` &&
    versioned.status === 200 && versioned.body.url.includes(`/vault/originals/${multi}?`), versioned.body)
  // A finish the device gives up on, while the bucket completes late (longer than the old 5 s), then retried: one item, once.
  const lagging = (await api(member, 'POST', '/api/vault/uploads', { name: 'lagging.webm', kind: 'video/webm', size: 17, fingerprint: fingerprint(FILE) })).body.id
  const laggingSlice = (await api(member, 'POST', `/api/vault/uploads/${lagging}/parts/1`, { fingerprint: fingerprint(FILE) })).body
  check('a lagging upload sends its one part', (await fetch(laggingSlice.url, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: FILE })).status === 200)
  hold.completeDelay = 6000
  const gaveUp = await member.api('POST', `/api/vault/uploads/${lagging}/finish`, { fingerprint: fingerprint(FILE) }, 1000).then(() => null, err => err)
  check('the device gives up on the finish', gaveUp instanceof Error)
  const answer = await member.api('POST', `/api/vault/uploads/${lagging}/finish`, { fingerprint: fingerprint(FILE) }, 30000)
  const retried = { status: answer.status(), body: await answer.json().catch(() => null) }
  hold.completeDelay = 0
  check('its retry waits for the completion, then answers 204', retried.status === 204, retried.body)
  check('the object is there once, as one item, and the upload is gone', held.has(`local/vault/originals/${lagging}`) &&
    sql(`SELECT count(*) FROM vault.items WHERE id = '${lagging}'`) === '1' && sql(`SELECT count(*) FROM vault.uploads WHERE id = '${lagging}'`) === '0')
  check('which records it as multipart complete', sql(`SELECT multipart_complete FROM vault.items WHERE id = '${lagging}'`) === 't')
  check('the links never show their signature in the log', !serverLog().includes('X-Amz-Signature'))

  // Timing (migrations/vault/V8): a device that sends it gets a row with no name in it, one more session per begin or resume, and its
  // finish logs one line, once. A check over two minutes is warned about when the upload begins. Finishes above, from older devices, leave the timing empty.
  const lines = () => serverLog().split('\n').filter(l => l.includes('"stage":"vault-upload"')).length
  const linesBefore = lines()
  check('an older finish leaves its timing empty, but its row is counted', sql(`SELECT checked_ms IS NULL, sessions FROM vault.upload_stats WHERE upload = '${multi}'`) === 't|1')
  const timed = (await api(member, 'POST', '/api/vault/uploads', { name: 'timed-secret-name.webm', kind: 'video/webm', size: 17, fingerprint: fingerprint(FILE), checked_ms: 130000 })).body.id
  check('a check over two minutes is warned about as the upload begins, with no name', serverLog().includes('"stage":"vault-upload-slow-check"') && !serverLog().includes('timed-secret-name'))
  const timedSlice = (await api(member, 'POST', `/api/vault/uploads/${timed}/parts/1`, { fingerprint: fingerprint(FILE) })).body
  check('a timed upload sends its one part', (await fetch(timedSlice.url, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: FILE })).status === 200)
  check('a resume counts another session, and keeps its check', (await api(member, 'POST', `/api/vault/uploads/${timed}/resume`, { fingerprint: fingerprint(FILE), checked_ms: 99 })).status === 200 &&
    sql(`SELECT sessions, checked_ms FROM vault.upload_stats WHERE upload = '${timed}'`) === '2|99')
  const timing = { checked_ms: 4321, ticket_ms: 50, put_ms: 120, parts: 1 }
  check('a finish with its timing completes', (await api(member, 'POST', `/api/vault/uploads/${timed}/finish`, { fingerprint: fingerprint(FILE), timing })).status === 204)
  check('which fills its row, and holds no name', sql(`SELECT checked_ms, ticket_ms, put_ms, parts, bytes, sessions, finished_at IS NOT NULL FROM vault.upload_stats WHERE upload = '${timed}'`) === '4321|50|120|1|17|2|t' &&
    !sql(`SELECT row_to_json(s)::text FROM vault.upload_stats s WHERE upload = '${timed}'`).includes('timed-secret-name'))
  check('and logs one line for it, with no name', lines() === linesBefore + 1 && !serverLog().includes('timed-secret-name'), lines() - linesBefore)
  check('a finish sent again changes nothing and logs nothing', (await api(member, 'POST', `/api/vault/uploads/${timed}/finish`, { fingerprint: fingerprint(FILE), timing })).status === 204 &&
    lines() === linesBefore + 1)

  // A kept save reports how it went (web/media-transfer.js): one `vault-save` line with its size and speed, and nothing stored.
  const saves = () => serverLog().split('\n').filter(l => l.includes('"stage":"vault-save"')).length
  const savesBefore = saves()
  const report = { bytes: 1000000000, seconds: 80, slices: 120, resumed: true }
  check('a save report is accepted, and logged with its size, speed, slices and resume', (await api(member, 'POST', '/api/vault/save-stats', report)).status === 204 &&
    serverLog().includes('1000 MB in 80 s, 12.5 MB/s, 120 slices, resumed') && saves() === savesBefore + 1)
  check('a save report with no time is refused, and logs nothing', (await api(member, 'POST', '/api/vault/save-stats', { ...report, seconds: 0 })).status === 400 && saves() === savesBefore + 1)

  // Sizes. An original is one byte to 20 GB, kept full size (vault.limits, V5 of the vault migrations). A pending upload begun
  // under the old 4 GB check resumes and finishes after the migration. Nothing here moves bytes: the stand-in bucket holds none.
  // Each begins its own upload: a fingerprint is one upload per owner, so the sizes here are told apart by their name.
  const began = (size, name = `size-${size}.webm`, bytes = Buffer.from(name)) => api(member, 'POST', '/api/vault/uploads', { name, kind: 'video/webm', size, fingerprint: fingerprint(bytes) })
  check('an empty original is refused', (await began(0)).status === 400)
  const older = await began(17, 'older.webm', FILE)
  check('a pending upload begun under the old 4 GB check', older.status === 200 && sql(`SELECT bytes FROM vault.uploads WHERE id = '${older.body.id}'`) === '17')
  sql('ALTER TABLE vault.uploads DROP CONSTRAINT uploads_bytes_check, ADD CONSTRAINT uploads_bytes_check CHECK (bytes BETWEEN 1 AND 4000000000)')
  // Run as the migration runner runs it: in the vault schema.
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-q', '-f', join(__dirname, '../migrations/vault/V5__larger_originals.sql'), DB], { env: { ...process.env, PGOPTIONS: '-c search_path=vault' } })
  const limit = sql("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'uploads_bytes_check'")
  check('the migration allows 20 GB, and keeps what was there', limit.includes("bytes <= '20000000000'::bigint") && limit.includes('bytes >= 1') && !limit.includes('4000000000') &&
    sql(`SELECT count(*) FROM vault.uploads WHERE id = '${older.body.id}' AND bytes = 17`) === '1')
  const resumed = await api(member, 'POST', `/api/vault/uploads/${older.body.id}/resume`, { fingerprint: fingerprint(FILE) })
  check('the pending upload resumes after the migration', resumed.status === 200, resumed.body)
  const olderSlice = (await api(member, 'POST', `/api/vault/uploads/${older.body.id}/parts/1`, { fingerprint: fingerprint(FILE) })).body
  check('and its part goes up', (await fetch(olderSlice.url, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: FILE })).status === 200)
  check('and finishes as one item, with the upload gone', (await api(member, 'POST', `/api/vault/uploads/${older.body.id}/finish`, { fingerprint: fingerprint(FILE) })).status === 204 &&
    sql(`SELECT count(*) FROM vault.items WHERE id = '${older.body.id}' AND bytes = 17`) === '1' && sql(`SELECT count(*) FROM vault.uploads WHERE id = '${older.body.id}'`) === '0')

  const started = uploads.size
  const fourGb = await began(4000000001)
  check('one byte more than the old 4 GB is accepted', fourGb.status === 200)
  const twenty = await began(20000000000)
  check('20 GB is accepted, as a multipart upload, its size whole in JSON', twenty.status === 200 && typeof twenty.body.id === 'string' &&
    sql(`SELECT bytes FROM vault.uploads WHERE id = '${twenty.body.id}'`) === '20000000000', twenty.body)
  check('which the bucket is told to start, for both', uploads.size === started + 2)
  const beyond = await began(20000000001)
  check('one byte more is refused before any upload starts', beyond.status === 400 && uploads.size === started + 2, beyond.body)

  // Batches (POST …/parts): up to 64 links at once, each for 600 s as the single route's are. Zero or 65 parts, a repeat, or a part
  // the upload doesn't have are refused; a stranger's or a finished upload is refused as the single route refuses it. The bucket is
  // never asked to list parts or start an upload for a batch.
  const twentyFingerprint = fingerprint(Buffer.from('size-20000000000.webm'))
  const askLinks = (who, id, parts, print = twentyFingerprint) => api(who, 'POST', `/api/vault/uploads/${id}/parts`, { fingerprint: print, parts })
  const seq = n => Array.from({ length: n }, (_, i) => i + 1)
  const batchStarted = uploads.size
  const most = await askLinks(member, twenty.body.id, seq(64))
  check('a batch of 64 parts gets 64 links, each the part it was asked for, in order', most.status === 200 && most.body.links.length === 64 &&
    most.body.links.every((link, i) => link.n === i + 1 && link.size === 8388608 && link.url.includes(`partNumber=${i + 1}&`)), most.status)
  check('each link lasts 600 s, as the single route\'s does', most.body.links.every(link => new URL(link.url).searchParams.get('X-Amz-Expires') === '600'))
  const one = await api(member, 'POST', `/api/vault/uploads/${twenty.body.id}/parts/1`, { fingerprint: twentyFingerprint })
  check('and the single route still gives its link for 600 s', one.status === 200 && new URL(one.body.url).searchParams.get('X-Amz-Expires') === '600')
  const last = await askLinks(member, twenty.body.id, [2385])
  check('the last of 2,385 parts is the short one', last.status === 200 && last.body.links[0].n === 2385 && last.body.links[0].size === 1558528, last.body)
  check('zero parts, 65, a repeat, and one past the end are refused', (await askLinks(member, twenty.body.id, [])).status === 400 &&
    (await askLinks(member, twenty.body.id, seq(65))).status === 400 && (await askLinks(member, twenty.body.id, [3, 3])).status === 400 &&
    (await askLinks(member, twenty.body.id, [2386])).status === 400)
  check('a batch with another file\'s fingerprint is refused', (await askLinks(member, twenty.body.id, [1], fingerprint(FILE))).status === 400)
  check('no refused or answered batch starts an upload', uploads.size === batchStarted)
  const stolen = await askLinks(other, twenty.body.id, [1])
  const stolenSingle = await api(other, 'POST', `/api/vault/uploads/${twenty.body.id}/parts/1`, { fingerprint: twentyFingerprint })
  check('a stranger gets no links for another\'s upload, refused as the single route refuses', stolen.status === stolenSingle.status && stolen.status !== 200 && !stolen.body?.links, { stolen: stolen.status, single: stolenSingle.status })
  const done = await askLinks(member, multi, [1], fingerprint(FILE))
  const doneSingle = await api(member, 'POST', `/api/vault/uploads/${multi}/parts/1`, { fingerprint: fingerprint(FILE) })
  check('a finished upload gets no links, refused as the single route refuses it', done.status === doneSingle.status && done.status !== 200 && !done.body?.links, { done: done.status, single: doneSingle.status })
  check('and nothing of it is kept', sql(`SELECT count(*) FROM vault.uploads WHERE bytes = 20000000001`) === '0')
  // A single PUT is the whole file in one request: refused over 8 MiB, with the reason; accepted at it.
  const single = await member.api('POST', '/api/vault/items', { name: 'tall.webm', kind: 'video/webm', size: 8388609 })
  const why = await single.text()
  check('a single PUT ticket over 8 MiB is refused, and says to send it in parts', single.status() === 400 && why.includes('goes in parts'), { status: single.status(), why })
  const atLimit = await api(member, 'POST', '/api/vault/items', { name: 'edge.webm', kind: 'video/webm', size: 8388608 })
  check('a single PUT ticket at 8 MiB is still given', atLimit.status === 200 && typeof atLimit.body.url === 'string', atLimit.body)
  for (const id of [fourGb.body.id, twenty.body.id]) {
    check('the sizes test cancels its uploads', (await api(member, 'DELETE', `/api/vault/uploads/${id}`)).status === 204)
  }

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
  check('trash revokes all grants for just that video', receive(reissued, FIRST_RECIPIENT) === null && receive(newB, SECOND_RECIPIENT) === null &&
    receive(otherVideo, FIRST_RECIPIENT)?.item === SECOND && make(ITEM, FIRST_RECIPIENT) === 404 &&
    sql(`SELECT count(*) FROM vault.video_grants WHERE item_id = '${ITEM}' AND revoked_at IS NULL`) === '0')
  check('nor can it be deleted twice, or shared', (await api(member, 'DELETE', `/api/vault/items/${ITEM}`)).status === 404 &&
    (await api(member, 'POST', `/api/vault/items/${ITEM}/links`)).status === 404)
  check('restored', (await api(member, 'POST', `/api/vault/items/${ITEM}/restore`)).status === 204)
  check('its old link still stopped', (await anyone(`/s/${gone}`)).status === 404)
  check('restoring does not revive any grants', receive(reissued, FIRST_RECIPIENT) === null && receive(newB, SECOND_RECIPIENT) === null &&
    isDeepStrictEqual(grant('list').map(g => g.id), [otherVideo.id]))
  const restored = make(ITEM, FIRST_RECIPIENT)
  check('a restored video can be shared again with a new invitation', restored.id !== reissued.id && receive(restored, FIRST_RECIPIENT)?.item === ITEM)
  check('only what is in the trash can be restored', (await api(member, 'POST', `/api/vault/items/${ITEM}/restore`)).status === 404)
  check('no token or link is logged', ![token, later, gone].some(t => serverLog().includes(t)))

  // Invitations over HTTP: members manage them behind the unlock, and only the named account, signed in on this host,
  // gets anything from one. Everyone else, an admin too, gets the same empty 404.
  const invited = await api(member, 'POST', `/api/vault/items/${SECOND}/grants`, { email: SECOND_RECIPIENT })
  const watch = `/watch/${invited.body?.id}`, media = (id, query = '') => `/api/vault/received/${id}/media${query}`
  check('a member invites someone to one video, with a link to pass on', invited.status === 200 && invited.body.recipient === SECOND_RECIPIENT &&
    invited.body.item === SECOND && invited.body.link === ORIGIN + watch && invited.headers['cache-control'] === 'private, no-store', invited)
  check('not an address, or not a video, is refused', (await api(member, 'POST', `/api/vault/items/${SECOND}/grants`, { email: 'nope' })).status === 400 &&
    (await api(member, 'POST', `/api/vault/items/${PHOTO}/grants`, { email: SECOND_RECIPIENT })).status === 404)
  const working = (await api(member, 'GET', '/api/vault/grants')).body.grants
  check('the member sees each invitation still working', working.some(g => g.id === invited.body.id && g.link === invited.body.link) &&
    working.some(g => g.id === otherVideo.id), working)
  check('locked, invitations need unlocking too', await (async () => {
    const locked = await person('vault', MEMBER, '/api/me')
    return (await api(locked, 'GET', '/api/vault/grants')).status === 423 && (await api(locked, 'POST', `/api/vault/items/${SECOND}/grants`, { email: SECOND_RECIPIENT })).status === 423
  })())

  const out = await fetch(ORIGIN + watch, { redirect: 'manual' })
  check('signed out, an invitation goes to sign in and comes back to it', out.status === 303 &&
    out.headers.get('location') === `/auth/signin?return=${encodeURIComponent(watch)}` &&
    out.headers.get('cache-control') === 'private, no-store' && out.headers.get('referrer-policy') === 'no-referrer', out.headers.get('location'))
  check('and never anywhere the request says', (await anyone('/watch/not-a-grant')).location === '/auth/signin?return=%2F')
  check('signed out, its data is 401', (await anyone(media(invited.body.id))).status === 401)
  const guest = await person('vault', SECOND_RECIPIENT, watch)
  check('signed in as the recipient, they land on it', guest.url().endsWith(watch) && (await guest.content()).includes('second.mp4'))
  const theirs2 = await api(guest, 'GET', media(invited.body.id))
  check('and get that video and nothing more', theirs2.status === 200 && isDeepStrictEqual(theirs2.body, {
    account: account(SECOND_RECIPIENT), item: SECOND, version: null, bytes: 17, mime: 'video/mp4', name: 'second.mp4',
    width: 640, height: 480, duration: 4.5, until: invited.body.until, url: null, seconds: null,
  }) && theirs2.headers['cache-control'] === 'private, no-store' && theirs2.headers['referrer-policy'] === 'no-referrer', theirs2)
  const page2 = await guest.request.get(ORIGIN + watch)
  check('the page may not be framed, indexed or load from elsewhere', /frame-ancestors 'none'/.test(page2.headers()['content-security-policy']) &&
    /script-src 'self'/.test(page2.headers()['content-security-policy']) && page2.headers()['x-robots-tag'] === 'noindex')
  for (const [method, path, data] of [['GET', '/api/vault'], ['GET', '/api/vault/grants'], ['POST', `/api/vault/items/${SECOND}/links`],
    ['POST', `/api/vault/items/${SECOND}/clips`, { from: 0, to: 1 }], ['POST', `/api/vault/items/${SECOND}/grants`, { email: 'x@example.com' }], ['DELETE', `/api/vault/items/${SECOND}`]]) {
    check(`the recipient cannot ${method} ${path}`, (await api(guest, method, path, data)).status === 403)
  }
  const refusedAlike = async (p, path) => { const r = await p.api('GET', path); return r.status() === 404 && (await r.text()) === '' }
  check('a forwarded invitation shows them nothing', await refusedAlike(guest, media(otherVideo.id)) && await refusedAlike(guest, `/watch/${otherVideo.id}`))
  check('nor the member who made it, nor an admin', await refusedAlike(member, media(invited.body.id)) && await refusedAlike(other, media(invited.body.id)) &&
    await refusedAlike(other, watch))
  check('nor anything not an invitation', await refusedAlike(guest, '/watch/not-a-grant') && await refusedAlike(guest, media(crypto.randomUUID())))
  sql(`UPDATE vault.video_grants SET expires_at = now() - interval '1 second' WHERE id = '${invited.body.id}'`)
  check('an expired invitation shows nothing', await refusedAlike(guest, media(invited.body.id)) && await refusedAlike(guest, watch))
  const again = (await api(member, 'POST', `/api/vault/items/${SECOND}/grants`, { email: SECOND_RECIPIENT })).body
  check('invited again, a new invitation works', again.id !== invited.body.id && (await api(guest, 'GET', media(again.id))).status === 200)
  check('stopping one invitation', (await api(member, 'DELETE', `/api/vault/grants/${again.id}`)).status === 204 &&
    (await api(member, 'DELETE', `/api/vault/grants/${again.id}`)).status === 404)
  check('stops it at once, page and data', await refusedAlike(guest, media(again.id)) && await refusedAlike(guest, `/watch/${again.id}`))

  // A recipient's links: the same shape as a member's, but capped by their grant, and none once it has ended or been stopped.
  const live = (await api(member, 'POST', `/api/vault/items/${SECOND}/grants`, { email: SECOND_RECIPIENT })).body
  const metadata = await api(guest, 'GET', media(live.id))
  check('a recipient opens their video to its metadata, with the grant end and no link', metadata.status === 200 && isDeepStrictEqual(metadata.body, {
    account: account(SECOND_RECIPIENT), item: SECOND, version: null, bytes: 17, mime: 'video/mp4', name: 'second.mp4',
    width: 640, height: 480, duration: 4.5, until: live.until, url: null, seconds: null,
  }), metadata.body)
  const whole2 = await api(guest, 'GET', media(live.id, '?use=download'))
  check('a whole download for five minutes, as the grant has longer', whole2.status === 200 && whole2.body.seconds === 300 && whole2.body.url.includes(`/vault/originals/${SECOND}?`), whole2.body)
  const rangeTo = await fetch(whole2.body.url, { headers: { Range: 'bytes=0-3' } })
  check('a range through it gets the bytes asked for, as 206', rangeTo.status === 206 && (await rangeTo.text()) === '0123' && rangeTo.headers.get('content-range') === 'bytes 0-3/17')
  check('a download link saves as the name, with the attachment signed in',
    whole2.body.url.includes('response-content-disposition=attachment%3B%20filename%3D%22second.mp4%22') && (await fetch(whole2.body.url)).status === 200)
  check('the recipient cannot request a stream', (await raw(guest, media(live.id, '?use=stream'))).status === 400)
  const noSave = await raw(guest, media(live.id, '?use=save'))
  check('a save without a version is 409 with no body', noSave.status === 409 && noSave.text === '')
  check('an unknown use is 400 with no body', (await raw(guest, media(live.id, '?use=file'))).status === 400)
  sql(`UPDATE vault.video_grants SET expires_at = now() + interval '90.5 seconds' WHERE id = '${live.id}'`)
  const capped = await api(guest, 'GET', media(live.id, '?use=download'))
  check('a link lasts no longer than the grant has left, in whole seconds', capped.status === 200 && capped.body.seconds >= 88 && capped.body.seconds <= 90, capped.body)
  sql(`UPDATE vault.video_grants SET expires_at = now() + interval '0.5 seconds' WHERE id = '${live.id}'`)
  const under = await raw(guest, media(live.id, '?use=download'))
  check('a grant under a second from its end gets no link', under.status === 404 && under.text === '')
  sql(`UPDATE vault.video_grants SET expires_at = now() - interval '1 second' WHERE id = '${live.id}'`)
  const late = await raw(guest, media(live.id, '?use=download'))
  check('a link asked for after the grant ran out is refused', late.status === 404 && late.text === '' && (await raw(guest, media(live.id, '?use=save'))).status === 404)
  const renewed = (await api(member, 'POST', `/api/vault/items/${SECOND}/grants`, { email: SECOND_RECIPIENT })).body
  check('invited again, a new grant gets links again', renewed.id !== live.id && (await api(guest, 'GET', media(renewed.id, '?use=download'))).status === 200)
  check('stopping it, the next link is refused at once', (await api(member, 'DELETE', `/api/vault/grants/${renewed.id}`)).status === 204 &&
    (await raw(guest, media(renewed.id, '?use=download'))).status === 404)
  check('and a link for an invitation that never was gets none', (await raw(guest, media(crypto.randomUUID(), '?use=download'))).status === 404)
  const onMulti = (await api(member, 'POST', `/api/vault/items/${multi}/grants`, { email: SECOND_RECIPIENT })).body
  const versionedFor = await api(guest, 'GET', media(onMulti.id))
  check('a recipient of a completed multipart upload sees its version, and can save', versionedFor.body.version === `v1:${multi}` &&
    (await api(guest, 'GET', media(onMulti.id, '?use=save'))).status === 200)
  check('stopping that one', (await api(member, 'DELETE', `/api/vault/grants/${onMulti.id}`)).status === 204)
  check('the links never show their signature, and no invitation is logged', !serverLog().includes('X-Amz-Signature') &&
    ![live.id, renewed.id, onMulti.id].some(id => serverLog().includes(id)))

  // Someone not let into Vault is emailed a sign-in link only on their way to an invitation of theirs that's working.
  const THIRD = 'third@example.com'
  const third = (await api(member, 'POST', `/api/vault/items/${SECOND}/grants`, { email: THIRD })).body
  const mailedTo = async (email, at) => {
    const p = await person('vault', undefined, at), before = mail.length
    const form = p.locator('form[action^="/email/send"]')
    await form.locator('input[name=email]').fill(email)
    await form.locator('button').click()
    await until('the same answer either way', async () => (await p.content()).includes('Check your email'))
    await nap(300)
    await p.close()
    return mail.slice(before).some(m => m.to.includes(email))
  }
  check('the invited person is emailed a link to sign in', await mailedTo(THIRD, `/watch/${third.id}`))
  check('not someone else on their way to it', !await mailedTo('outsider@example.com', `/watch/${third.id}`))
  check('nor the invited person on their way anywhere else in Vault', !await mailedTo(THIRD, '/auth/signin?return=%2F'))
  await api(member, 'DELETE', `/api/vault/grants/${third.id}`)
  check('nor once the invitation is stopped', !await mailedTo(THIRD, `/watch/${third.id}`))
  check('no invitation is logged', ![invited.body.id, again.id, third.id].some(id => serverLog().includes(id)))

  let tooMany = -1
  for (let i = 0; i < 125 && tooMany < 0; i++) if ((await anyone(`/watch/${crypto.randomUUID()}`, '203.0.113.9')).status === 429) tooMany = i
  check('opening invitations is refused after 120 in a minute from one address', tooMany === 120, tooMany)
  const firstOne = await person('vault', FIRST_RECIPIENT, '/api/me')
  check('the first recipient can open the restored video', (await api(firstOne, 'GET', media(restored.id))).status === 200)

  // Guessing at links gets nowhere: 120 a minute from one address, and that address only.
  let refused = -1
  for (let i = 0; i < 125 && refused < 0; i++) if ((await anyone(`/s/${b64(crypto.randomBytes(32))}`, '203.0.113.7')).status === 429) refused = i
  check('guessing at links is refused after 120 in a minute', refused === 120, refused)
  check('from that address only', (await anyone(`/s/${b64(crypto.randomBytes(32))}`, '203.0.113.8')).status === 404)

  // After 30 days in the trash it goes for good, row and files, when the vault is next opened; a clip cut from it stays.
  check('trash the restored video again before purging it', (await api(member, 'DELETE', `/api/vault/items/${ITEM}`)).status === 204)
  check('and its invitation shows nothing', await refusedAlike(firstOne, media(restored.id)) && await refusedAlike(firstOne, `/watch/${restored.id}`))
  sql(`UPDATE vault.items SET deleted_at = now() - interval '31 days' WHERE id = '${ITEM}'`)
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
  check('purge deletes all grants for the deleted video',
    sql(`SELECT count(*) FROM vault.items WHERE id = '${ITEM}'`) === '0' &&
    sql(`SELECT count(*) FROM vault.video_grants WHERE item_id = '${ITEM}'`) === '0' &&
    receive(otherVideo, FIRST_RECIPIENT)?.item === SECOND)
  check('but not before', trash.includes('recent.mp4') && held.has(`local/vault/originals/${recent}`))
  check('and a clip cut from it stays', sql(`SELECT count(*) FROM vault.items WHERE id = '${clip}' AND deleted_at IS NULL`) === '1')

  sql('DELETE FROM vault.links; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
})
