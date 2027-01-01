// The most an original may be, as the page has it (apps/vault/client's MOST, from vault.limits): 20 GB, said on the Add form, and
// sent whole. The island's JSON carries it as a number (u64 from JSON), and the page's sender refuses one byte more before any
// upload starts. A file of 20 GB is never made: its slices are stand-ins, as e2e/multipart.cjs does, and the begin is answered
// by the page's own route, so nothing is uploaded. Chromium and WebKit.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/limits.cjs     (BROWSER=webkit)
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')

const TWENTY = 20000000000
// What the island sends for `most`, as its JSON says it (apps/vault/client's Sending): a number with no exponent.
const ISLAND_JSON = `{"handle":"photos-1","about":"{}","most":${TWENTY}}`

run(async person => {
  sql('DELETE FROM vault.uploads; DELETE FROM vault.links; DELETE FROM vault.clips; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  const p = await person('vault', 'ana@example.com', HOME)
  await fingerprint(p)
  await until('locked, it offers to set up a fingerprint first', has(p, 'Locked', 'Set up fingerprint'))
  await press(p, 'Set up fingerprint')
  await until('the vault opens', has(p, 'Nothing here yet'))

  // The island says the limit in its own words.
  await press(p, 'Add')
  await until('the Add form says the limit', has(p, 'Originals up to 20 GB each, kept full size.'))

  // The page's sender, given the island's own `most`: one byte over is refused before any begin, and 20 GB is begun at its size.
  const begun = []
  await p.route('**/api/vault/uploads', route => {
    if (route.request().method() !== 'POST') return route.fallback()
    begun.push(JSON.parse(route.request().postData()))
    // Stop after the begin: the sender gives up on this answer, and nothing is sent.
    return route.fulfill({ status: 400, body: 'Stopped by the test.' })
  })
  // Each file's slices are one-byte stand-ins that claim their full size (as e2e/multipart.cjs does), so nothing of 20 GB is made.
  const sent = await p.evaluate(async json => {
    const { sendChosen } = await import('/next/sending.js')
    const { most } = JSON.parse(json)
    const blank = () => {}
    const file = (name, size) => ({
      name, type: 'video/webm', size,
      slice(start, end) {
        const marker = new Blob([String(start)])
        return Object.defineProperty(marker, 'size', { value: Math.min(end, size) - start })
      },
    })
    const options = { path: '/api/vault/items', about: {}, most, multipart: '/api/vault/uploads', afterUpload: blank, progress: blank, done: blank }
    const over = await sendChosen([file('over.webm', most + 1)], options)
    const at = await sendChosen([file('twenty.webm', most)], options)
    return { over, at }
  }, ISLAND_JSON)
  await p.unroute('**/api/vault/uploads')

  check('one byte over the island\'s most is refused, before any begin', sent.over.status === 400 && sent.over.body.includes('over 20 GB') &&
    begun.length === 1, { over: sent.over, begun })
  check('20 GB is begun as a multipart upload, its size whole', begun[0].name === 'twenty.webm' && begun[0].size === TWENTY, begun[0])
  check('and the page sent nothing more once its begin was answered', sent.at.status === 400 && sent.at.body === 'Stopped by the test.', sent.at)
}, 180_000)
