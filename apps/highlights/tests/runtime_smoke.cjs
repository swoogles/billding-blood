// Proves a blood-web runtime and compiler work here: upstream's counter, mounted with nothing server-rendered, counts clicks.
//   git clone https://github.com/anomalyco/blood-web.git && git -C blood-web checkout <sha>
//   (cd blood-web && BLOOD_WASM_LD=<wasm-ld> ~/.blood/toolchains/v0.0.28/blood build counter.bw_call -o target/counter.wasm \
//     --emit cdylib --target wasm32-unknown-unknown --dev --opt s)
//   PLAYWRIGHT=out/browser-tests/node_modules/playwright BROWSER=webkit node apps/highlights/tests/runtime_smoke.cjs blood-web
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), http = require('http'), fs = require('fs'), path = require('path')
const upstream = path.resolve(process.argv[2])
const files = {
  '/': ['text/html', '<!doctype html><meta charset=utf-8><div data-bw-island=counter data-bw-src=counter.wasm></div><script type=module src=blood-boot.min.js></script>'],
  '/counter.wasm': ['application/wasm', fs.readFileSync(path.join(upstream, 'target/counter.wasm'))],
}
for (const f of fs.readdirSync(path.join(upstream, 'js')).filter(f => f.endsWith('.min.js'))) files[`/${f}`] = ['text/javascript', fs.readFileSync(path.join(upstream, 'js', f))]

const server = http.createServer((q, r) => {
  const [type, body] = files[q.url] ?? []
  r.writeHead(body ? 200 : 404, body ? { 'content-type': type } : {}).end(body)
}).listen(0, '127.0.0.1', async () => {
  const browser = await pw[process.env.BROWSER ?? 'chromium'].launch(), page = await browser.newPage(), errors = []
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const before = await page.locator('.counter__val').textContent()
  await page.getByRole('button', { name: 'Increment' }).click()
  await page.getByRole('button', { name: 'Increment' }).click()
  const after = await page.locator('.counter__val').textContent()
  await browser.close(); server.close()
  const good = before === '0' && after === '2' && errors.length === 0
  console.log(good ? 'counter counts clicks' : `counter: ${before} then ${after}; ${errors.join('; ')}`)
  process.exit(good ? 0 : 1)
})
