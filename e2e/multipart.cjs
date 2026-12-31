// Exercise the actual Blood HTTP client and signer without exposing a test route in the server.
const { keeper, held, uploads } = require('./harness.cjs')
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const run = require('node:util').promisify(execFile)

keeper.listen(0, '127.0.0.1', async () => {
  try {
    await run(process.env.BLOOD || 'blood', ['test', 'server/multipart_tests.blood', '-k', 'multipart round trip', '--engine', 'native'], {
      env: { ...process.env, TEST_MULTIPART_PORT: String(keeper.address().port), BLOOD_NO_VERDICT_CACHE: '1' },
      timeout: 120000,
    })
    const file = held.get('multipart-test')
    assert.equal(file?.type, 'video/mp4')
    assert(file.bytes.equals(Buffer.concat([Buffer.alloc(5242880, 7), Buffer.alloc(3, 9)])))
    assert.equal(uploads.size, 0)
    assert(!held.has('discard'))
    console.log('ok   signed parts, pagination, retry, completion and cancellation')
  } catch (err) {
    console.error(err.stderr || err.message)
    process.exitCode = 1
  } finally { keeper.close() }
})
