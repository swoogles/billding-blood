// The signed test bucket, with synthetic bodies and no production storage.
const assert = require('node:assert/strict')
const { createHash, randomBytes, randomUUID } = require('node:crypto')
const http = require('node:http')
const { bucketStats, resetBucketStats, check, held, hold, keeper, run, sql } = require('./harness.cjs')

const MIME = 'video/mp4'
const PAYLOAD = Buffer.from('0123456789')
const RANGE = 'bytes=2-7'
const EMPTY = { requests: 0, ranges: [], bytes: 0, interrupted: 0, expired: 0 }

async function fixture(site) {
  const id = randomUUID(), key = `local/vault/originals/${id}`
  const token = randomBytes(32).toString('base64url')
  const hash = createHash('sha256').update(token).digest('hex')
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, multipart_complete)
       VALUES ('${id}', 'video', '${MIME}', ${PAYLOAD.length}, 'test.mp4', 'tester@example.com', true);
       INSERT INTO vault.links (token_hash, item_id, made_by, expires_at)
       VALUES ('${hash}', '${id}', 'tester@example.com', now() + interval '1 hour');`)
  held.set(key, { type: MIME, bytes: PAYLOAD })
  // A shared video's file route answers a descriptor with a signed range GET for `save` (an original finished in parts) (server/vault_shares.blood).
  const response = await fetch(`${site}/s/${token}/file?use=save`)
  assert.equal(response.status, 200)
  const { url } = await response.json()
  assert.ok(url, 'fixture gets a signed GET')
  assert.ok(new URL(url).origin === `http://127.0.0.1:${keeper.address().port}`, 'signed GET targets the local bucket')
  return { key, url }
}

function browserRead(page, url) {
  return page.evaluate(async ({ url, range }) => {
    const response = await fetch(url, { cache: 'no-store', headers: { Range: range } })
    return { status: response.status, range: response.headers.get('Content-Range'), body: await response.text() }
  }, { url, range: RANGE })
}

function interruptedRead(url) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers: { Range: RANGE }, agent: false }, response => {
      let body = ''
      const finish = () => resolve({ status: response.statusCode, complete: response.complete, body })
      response.setEncoding('utf8')
      response.on('data', chunk => { body += chunk })
      response.on('end', finish)
      response.on('error', finish)
    }).on('error', () => reject(Error('bucket disconnected before the response headers')))
  })
}

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  const page = await person('vault', undefined, '/__health')
  const shown = await fixture(page.site), hidden = await fixture(page.site)
  assert.ok(new URL(shown.url).origin !== page.site, 'fetch crosses origins')
  assert.deepEqual(await browserRead(page, shown.url), { status: 206, range: 'bytes 2-7/10', body: '234567' })
  assert.deepEqual(bucketStats(shown.key), { ...EMPTY, requests: 1, ranges: [RANGE], bytes: 6 })
  check('cross-origin 206 exposes Content-Range and counts the six body bytes', true)

  hold.hideContentRange.add(hidden.key)
  assert.deepEqual(await browserRead(page, hidden.url), { status: 206, range: null, body: '234567' })
  const raw = await fetch(hidden.url, { headers: { Range: RANGE } })
  assert.equal(raw.headers.get('Content-Range'), 'bytes 2-7/10')
  assert.equal(await raw.text(), '234567')
  assert.deepEqual(bucketStats(hidden.key), { ...EMPTY, requests: 2, ranges: [RANGE, RANGE], bytes: 12 })
  check('without CORS exposure the browser cannot read Content-Range, though it is on the wire', true)

  resetBucketStats(shown.key)
  assert.deepEqual(bucketStats(shown.key), EMPTY)
  assert.equal(bucketStats(hidden.key).requests, 2)
  hold.interruptAfter.set(shown.key, 2)
  assert.deepEqual(await interruptedRead(shown.url), { status: 206, complete: false, body: '23' })
  assert.deepEqual(bucketStats(shown.key), { ...EMPTY, requests: 1, ranges: [RANGE], bytes: 2, interrupted: 1 })
  const resumed = await fetch(shown.url, { headers: { Range: 'bytes=4-7' } })
  assert.equal(resumed.status, 206)
  assert.equal(await resumed.text(), '4567')
  assert.deepEqual(bucketStats(shown.key), { ...EMPTY, requests: 2, ranges: [RANGE, 'bytes=4-7'], bytes: 6, interrupted: 1 })
  check('a forced disconnect counts just its prefix, and retry counts only the remaining range', true)

  resetBucketStats()
  assert.deepEqual(bucketStats(shown.key), EMPTY)
  assert.deepEqual(bucketStats(hidden.key), EMPTY)
  hold.signedAfter = Date.now() + 1
  const expired = await fetch(shown.url, { headers: { Range: RANGE } })
  assert.equal(expired.status, 403)
  assert.equal(await expired.text(), '')
  assert.deepEqual(bucketStats(shown.key), { ...EMPTY, requests: 1, ranges: [RANGE], expired: 1 })
  check('a valid signature refused for expiry counts as a request and a range, with zero bytes', true)
})
