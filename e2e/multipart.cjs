// Exercise the actual Blood HTTP client and signer without exposing a test route in the server.
const { keeper, held, uploads } = require('./harness.cjs')
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { createHash } = require('node:crypto')
const { once } = require('node:events')
const { readFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright')
const run = require('node:util').promisify(execFile)

const TOTAL_BYTES = 20_000_000_000, LAST_PART = 2385, PART_BYTES = 8 * 1024 * 1024, LAST_BYTES = 1558528
const COMPLETE_DELAY_MS = 6500
const partSize = number => number === LAST_PART ? LAST_BYTES : PART_BYTES

async function largeMultipart() {
  // The simulated object is the largest original, and its parts the size a file is split at: both from the shared limit.
  const limits = readFileSync(require('node:path').join(__dirname, '../vault_limits/limits.blood'), 'utf8')
  assert.equal(Number(/ORIGINAL_MOST: u64 = (\d+)/.exec(limits)[1]), TOTAL_BYTES, 'the simulated object is the largest original')
  assert.equal(Number(/PART_BYTES: u64 = (\d+)/.exec(limits)[1]), PART_BYTES, 'and its parts are the size a file is split at')
  const id = 'test+/large='
  const parts = new Map()
  // Seed in reverse order with one gap after page one. Keep lengths and tags only.
  for (let number = LAST_PART; number >= 1; number--) {
    if (number !== 1001) parts.set(number, { size: partSize(number), tag: `seeded-${number}` })
  }
  const markers = [], written = [], completions = []
  const bucket = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost'), query = url.searchParams
    const answer = (status, body) => res.writeHead(status).end(body)
    if (url.pathname !== '/multipart-large' || query.get('uploadId') !== id) return answer(404)
    if (req.method === 'GET') {
      const marker = Number(query.get('part-number-marker') ?? 0)
      markers.push(marker)
      const remaining = [...parts.keys()].filter(n => n > marker).sort((a, b) => a - b)
      const page = remaining.slice(0, 1000)
      const entries = page.map(number => {
        const { size, tag } = parts.get(number)
        return `<Part><PartNumber>${number}</PartNumber><Size>${size}</Size><ETag>&quot;${tag}&quot;</ETag></Part>`
      }).join('')
      return answer(200, `<ListPartsResult><UploadId>${id}</UploadId><IsTruncated>${remaining.length > page.length}</IsTruncated><NextPartNumberMarker>${page.at(-1) ?? 0}</NextPartNumberMarker>${entries}</ListPartsResult>`)
    }
    if (req.method === 'PUT') {
      const number = Number(query.get('partNumber'))
      if (number < 1 || number > LAST_PART || !Number.isInteger(number)) return answer(400)
      const hash = createHash('sha256')
      let size = 0
      req.on('data', bytes => { size += bytes.length; hash.update(bytes) }).on('end', () => {
        if (size !== partSize(number)) return answer(400)
        parts.set(number, { size, tag: hash.digest('hex') })
        written.push(number)
        answer(200)
      })
      return
    }
    if (req.method !== 'POST') return answer(405)
    let xml = ''
    req.setEncoding('utf8').on('data', text => { xml += text }).on('end', () => {
      const entries = [...xml.replaceAll('&quot;', '"').matchAll(/<Part><PartNumber>(\d+)<\/PartNumber><ETag>"([^"]+)"<\/ETag><\/Part>/g)]
      const complete = entries.length === LAST_PART && entries.every(([, number, tag], i) =>
        Number(number) === i + 1 && tag === parts.get(i + 1)?.tag)
      completions.push(complete)
      // Answers after COMPLETE_DELAY_MS, longer than the 5 s every other bucket call gets: a 20 GB completion is slow like this.
      const late = (status, body) => setTimeout(() => answer(status, body), COMPLETE_DELAY_MS)
      if (!complete) return late(200, '<Error><Code>InvalidPart</Code></Error>')
      late(200, '<CompleteMultipartUploadResult><ETag>"done"</ETag></CompleteMultipartUploadResult>')
    })
  })
  try {
    bucket.listen(0, '127.0.0.1')
    await once(bucket, 'listening')
    await bloodTest('server/vault_uploads_tests.blood', 'twenty GB multipart completion', {
      TEST_LARGE_MULTIPART_PORT: String(bucket.address().port),
    })
    assert.deepEqual(markers, [0, 1000, 2001, 0, 1000, 2000, 0, 1000, 2000])
    assert.deepEqual(written, [1001, LAST_PART])
    // A gap and the disordered manifest never reached the bucket; the stale tag did.
    assert.deepEqual(completions, [false, true])
    assert.equal([...parts.values()].reduce((total, part) => total + part.size, 0), TOTAL_BYTES)
    console.log(`ok   simulated 20 GB: paged listing, missing part, retry and ordered completion (completion answers after ${COMPLETE_DELAY_MS} ms)`)
  } finally { bucket.close() }
}

async function browserResume() {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const origin = 'http://127.0.0.1:18000'
    const source = readFileSync(require.resolve('../web/files.js'), 'utf8')
    const received = new Set(Array.from({ length: LAST_PART }, (_, i) => i + 1))
    received.delete(1001)
    received.delete(LAST_PART)
    const writes = [], calls = []
    await page.route(`${origin}/**`, route => {
      const req = route.request(), path = new URL(req.url()).pathname
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<title>Multipart test</title>' })
      if (path === '/files.js') return route.fulfill({ contentType: 'text/javascript', body: source })
      calls.push(`${req.method()} ${path}`)
      if (path === '/uploads/test/resume') {
        return route.fulfill({ json: { id: 'test', part_size: PART_BYTES, received: [...received] } })
      }
      // A batch of links, one for each part asked for (the server answers for them all, as it does).
      if (path === '/uploads/test/parts' && req.method() === 'POST') {
        const { parts } = req.postDataJSON()
        return route.fulfill({ json: { links: parts.map(n => ({ n, url: `${origin}/bucket/${n}`, size: partSize(n) })) } })
      }
      const ticket = /^\/uploads\/test\/parts\/(\d+)$/.exec(path)
      if (ticket) {
        return route.fulfill({ json: { url: `${origin}/bucket/${ticket[1]}`, size: partSize(Number(ticket[1])) } })
      }
      const put = /^\/bucket\/(\d+)$/.exec(path)
      if (put) {
        const number = Number(put[1])
        writes.push(req.postData())
        received.add(number)
        // The write commits but the gateway loses the reply. Resume should skip this part.
        return route.fulfill({ status: number === 1001 ? 502 : 200 })
      }
      return route.fulfill({ status: path === '/uploads/test/finish' && received.size === LAST_PART ? 204 : 400 })
    })
    await page.goto(origin)
    const result = await page.evaluate(async size => {
      const { sendParts, FINISH_MS } = await import('/files.js')
      const slices = []
      const file = {
        size,
        slice(start, end) {
          slices.push([start, end])
          // Hash/send an offset marker instead of video bytes while reporting the logical slice length.
          const marker = new Blob([String(start)])
          return Object.defineProperty(marker, 'size', { value: Math.min(end, size) - start })
        },
      }
      const deadline = new Promise((_, reject) => {
        AbortSignal.timeout(15_000).addEventListener('abort', () => reject(new Error('20 GB upload did not finish')))
      })
      const answer = await Promise.race([sendParts('/uploads', file, 'test', () => {}, () => {}), deadline])
      return { answer, slices, finishMs: FINISH_MS }
    }, TOTAL_BYTES)
    assert.equal(result.answer.status, 204, result.answer.body)
    // The server's worst case for 20 GB: three ListParts pages of 20 s, then a completion of 120 s (multipart.blood).
    assert(result.finishMs >= 3 * 20_000 + 120_000, `finish waits ${result.finishMs} ms, less than the server's`)
    assert.deepEqual(result.slices.slice(0, LAST_PART),
      Array.from({ length: LAST_PART }, (_, i) => [i * PART_BYTES, (i + 1) * PART_BYTES]))
    // Parts go PARALLEL at a time, so the two missing ones may reach the bucket in either order. Each is written once: a part
    // that reached the bucket is never sent again, even when its reply was lost or it was aborted.
    assert.deepEqual(writes.sort(), ['19998441472', '8388608000'])
    assert.equal(calls[0], 'POST /uploads/test/resume')
    assert.equal(calls.at(-1), 'POST /uploads/test/finish')
    // The lost reply fails the pass, which retries once: a second resume asks what's missing before the finish.
    assert(calls.filter(call => call === 'POST /uploads/test/resume').length >= 2, calls.join(', '))
    console.log('ok   browser slices beyond 4 GiB and skips a committed part after a lost reply')
  } finally { await browser.close() }
}

const bloodTest = (file, name, env) => run(process.env.BLOOD || 'blood', ['test', file, '-k', name, '--engine', 'native'], {
  env: { ...process.env, ...env, BLOOD_NO_VERDICT_CACHE: '1' },
  timeout: 120000,
})

keeper.listen(0, '127.0.0.1', async () => {
  try {
    await bloodTest('server/multipart_tests.blood', 'multipart round trip', {
      TEST_MULTIPART_PORT: String(keeper.address().port),
    })
    const file = held.get('multipart-test')
    assert.equal(file?.type, 'video/mp4')
    assert(file.bytes.equals(Buffer.concat([Buffer.alloc(5242880, 7), Buffer.alloc(3, 9)])))
    assert.equal(uploads.size, 0)
    assert(!held.has('discard'))
    console.log('ok   signed parts, pagination, retry, completion and cancellation')
    await largeMultipart()
    await browserResume()
  } catch (err) {
    console.error(err.stderr || err.stdout || err.message)
    process.exitCode = 1
  } finally { keeper.close() }
})
