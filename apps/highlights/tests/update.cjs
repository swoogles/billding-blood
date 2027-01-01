// A release reaches a device whole or not at all: if a file of the next one doesn't come, the one kept goes on working, and the next
// is taken on a later visit, once all of it comes. Runs on a copy of the built preview (node apps/highlights/build.mjs first).
//   PLAYWRIGHT=out/browser-tests/node_modules/playwright node apps/highlights/tests/update.cjs        BROWSER=webkit as Safari would
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs'), path = require('path'), os = require('os')
const { gzipSync } = require('zlib')
const { serve } = require('../serve.cjs')

const SITE = path.join(__dirname, '../../../out/highlights-preview/site')
let bad = 0
const nap = ms => new Promise(r => setTimeout(r, ms))
const check = (what, ok, got) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : JSON.stringify(got)?.slice(0, 300)) }
async function until(what, f, ms = 8000) {
  const began = Date.now()
  let v
  while (Date.now() - began < ms) { try { if ((v = await f())) return check(what, true) } catch (e) { v = String(e) } await nap(50) }
  check(what, false, v)
}

;(async () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'highlights-update-'))
  fs.cpSync(SITE, dir, { recursive: true })
  const put = (name, text) => { fs.writeFileSync(`${dir}/${name}`, text); fs.writeFileSync(`${dir}/${name}.gz`, gzipSync(text)) }
  const site = await serve(dir)
  const browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const p = await (await browser.newContext({ viewport: { width: 390, height: 760 } })).newPage()
  const says = async words => (await p.locator('body').ariaSnapshot()).includes(words)
  // The releases kept: not the data cache, which comes and goes with what the page asks for.
  const kept = () => p.evaluate(async () => (await caches.keys()).filter(k => k !== 'highlights-data').sort().join(' '))
  // Whether the worker has finished with the release it was offered, kept or not: none is installing or waiting.
  const settled = () => p.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration()
    return !!r?.active && !r.installing && !r.waiting
  })
  try {
    const all = JSON.parse(fs.readFileSync(`${dir}/highlights.json`, 'utf8'))
    await p.goto(`${site.url}/`)
    await until('the first release opens', () => says(all[0].title))
    await until('and is kept', async () => await p.evaluate(() => !!navigator.serviceWorker.controller) && await settled() && (await kept()).startsWith('highlights-'))
    const first = await kept()

    // The next release has one fewer highlight, and its code doesn't come.
    const sw = fs.readFileSync(`${dir}/sw.js`, 'utf8')
    put('highlights.json', JSON.stringify(all.slice(1)))
    put('sw.js', sw.replace(/const VERSION = '[0-9a-f]+'/, "const VERSION = 'next'"))
    fs.renameSync(`${dir}/highlights.wasm`, `${dir}/highlights.wasm.away`)
    fs.renameSync(`${dir}/highlights.wasm.gz`, `${dir}/highlights.wasm.gz.away`)
    await p.reload()
    await until('a visit while the next one is incomplete opens the one kept', () => says(all[0].title))
    // Asked again, so the worker has surely tried the next one, and wait until that try is over.
    await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update().catch(() => {}))
    await until('the next one is tried, and not kept', async () => await settled() && !(await kept()).includes('highlights-next'))
    check('and the one kept is still the only one', await kept() === first, { first, now: await kept() })
    await p.reload()
    await until('and opens again, whole', async () => await says(all[0].title) && await says(all[0].file))

    // Its code comes after all: the open reader, looked at again, takes the whole release and reloads onto it by itself.
    fs.renameSync(`${dir}/highlights.wasm.away`, `${dir}/highlights.wasm`)
    fs.renameSync(`${dir}/highlights.wasm.gz.away`, `${dir}/highlights.wasm.gz`)
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await until('once all of it comes, the next release is kept in place of the last', async () => await kept() === 'highlights-next')
    await until('and the open reader reloads onto it', async () => await says(all[1].title) && !(await says(all[0].title)))
    // The Account menu says it came just now, and looks again when asked.
    await p.getByRole('button', { name: 'Account' }).click()
    await until('the menu says it was updated just now', async () => /Updated just now/.test(await p.locator('#account').innerText()))
    await p.locator('#account').getByRole('button', { name: 'Check for updates' }).click()
    await until('and, asked, that it is up to date', async () => /Up to date/.test(await p.locator('#account').innerText()) && /checked just now/.test(await p.locator('#account').innerText()))
  } catch (e) {
    bad++
    console.log('stopped:', e)
  }
  await browser.close()
  await site.close()
  fs.rmSync(dir, { recursive: true, force: true })
  console.log(bad ? `${bad} FAILED` : 'all good')
  process.exit(bad ? 1 : 0)
})()
