// The local copy store (web/local-media.js) on synthetic files, with no server or database: a page of its own, served here.
// Chromium and WebKit (all.cjs). Where Origin Private File System (OPFS) works, which is Chromium, the copy scenarios run.
// WebKit has the API but getDirectory() rejects, so there those scenarios are skipped and the rest still run, including the
// check that an OPFS failure is reported as unsupported. Every scenario also checks that the page sent no request.
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')

const MODULE = fs.readFileSync(path.join(__dirname, '..', 'web', 'local-media.js'), 'utf8')
const PAGE = `<!doctype html><meta charset="utf-8"><title>local media</title>
<button id="go" onclick="window.go && window.go()">go</button>
<script type="module">
import * as LM from '/local-media.js'
import * as T from '/synthetic.js'
Object.assign(window, { LM, T, ready: true })
</script>`

// Helpers that run in the page. Bytes are made here, so nothing real or private is ever sent over the wire.
const SYNTHETIC = `
export const PART = 8 * 1024 * 1024, SIZE = 2 * PART + 17, DAY = 24 * 60 * 60 * 1000
export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const sha = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
// Synthetic bytes: the same for the same salt, and different for another salt.
export function make(salt, size = SIZE) {
  const b = new Uint8Array(size)
  for (let i = 0; i < size; i++) b[i] = (i * 31 + salt) & 255
  return b
}
// The reference by the sendParts scheme, worked out here from the source bytes rather than by the module.
export async function rootOf(bytes) {
  const count = Math.ceil(bytes.length / PART), hashes = new Uint8Array(count * 32)
  for (let n = 0; n < count; n++) hashes.set(await sha(bytes.subarray(n * PART, Math.min((n + 1) * PART, bytes.length))), n * 32)
  return hex(await sha(hashes))
}
// Opaque account keys, as V08 sends them. Never an address.
export const descriptor = (account, item = 'item-1', version = 'v1:item-1') => ({ account, item, version, bytes: SIZE, name: 'synthetic.mp4' })
export const file = (bytes, name = 'synthetic.mp4') => new File([bytes], name, { type: 'video/mp4' })
// A copy of \`bytes\` kept at \`target\`, in slices as a transfer would write it. Returns the state, what was checkpointed and the size.
export async function save(LM, d, target, bytes) {
  const sink = await LM.prepare(d, target), digests = []
  for (let off = 0; off < bytes.length; off += PART) {
    const part = bytes.subarray(off, Math.min(off + PART, bytes.length))
    await sink.write(off, part)
    digests.push(hex(await sha(part)))
  }
  await sink.commit(bytes.length, digests)
  const cp = await sink.checkpoint()
  const result = await sink.finish(await rootOf(bytes))
  return { state: result.state, checkpoint: cp.done, size: result.file?.size ?? null }
}
// A file the user would pick, made in our storage for the test (picker can't be driven here).
export async function handle(name) { return (await navigator.storage.getDirectory()).getFileHandle(name, { create: true }) }
// What's in the module's IndexedDB, read directly: the test checks what is kept, not what the module says.
export function records() {
  return new Promise((done, failed) => {
    const r = indexedDB.open('local-media')
    r.onupgradeneeded = () => r.result.createObjectStore('records', { keyPath: 'key' })
    r.onsuccess = () => {
      const db = r.result, q = db.transaction('records').objectStore('records').getAll()
      q.onsuccess = () => { db.close(); done(q.result) }
      q.onerror = () => { db.close(); failed(q.error) }
    }
    r.onerror = () => failed(r.error)
  })
}
// Every record's partial copies pushed back by \`days\`, so the sweep sees them as idle.
export function age(days) {
  return new Promise((done, failed) => {
    const r = indexedDB.open('local-media')
    r.onsuccess = () => {
      const db = r.result, s = db.transaction('records', 'readwrite').objectStore('records')
      s.openCursor().onsuccess = e => {
        const c = e.target.result
        if (!c) return
        if (c.value.partial) c.update({ ...c.value, active: Date.now() - days * DAY })
        c.continue()
      }
      db.transaction('records').oncomplete = () => { db.close(); done() }
    }
    r.onerror = () => failed(r.error)
  })
}
// Names in our OPFS folder: copies and partials. Empty when there's no folder, or no OPFS to have one in (WebKit rejects).
export async function copies() {
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('local-media')
    const names = []
    for await (const name of dir.keys()) names.push(name)
    return names
  } catch { return [] }
}
// Flips one byte of the (only) copy in place: same size, different content.
export async function flipCopy(index) {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('local-media')
  for await (const name of dir.keys()) {
    const fh = await dir.getFileHandle(name)
    const old = new Uint8Array(await (await fh.getFile()).slice(index, index + 1).arrayBuffer())[0]
    const w = await fh.createWritable({ keepExistingData: true })
    await w.seek(index)
    await w.write(new Uint8Array([old ^ 0xff]))
    await w.close()
  }
}
export async function dropFolder() {
  await (await navigator.storage.getDirectory()).removeEntry('local-media', { recursive: true }).catch(() => {})
}
export function dropDatabase() {
  return new Promise((done, failed) => {
    const r = indexedDB.deleteDatabase('local-media')
    r.onsuccess = () => done()
    r.onerror = () => failed(r.error)
  })
}
`

const SCENES = []
const scene = (what, opfsOnly, run) => SCENES.push({ what, opfsOnly, run })

scene('capabilities are feature checks with five booleans', false, async ({ page, check }) => {
  const caps = await page.evaluate(() => window.LM.capabilities())
  check('capabilities gives open, save, opfs, input and locks as booleans', Object.keys(caps).sort().join() === 'input,locks,open,opfs,save' && Object.values(caps).every(v => typeof v === 'boolean'), caps)
})

scene('no version means no association: unverified, refused, nothing kept', false, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-a', 'item-1', null)
    const resolved = await LM.resolve(d)
    const connected = await LM.connect(d, T.file(new Uint8Array(4)))
    const prepared = await LM.prepare(d, 'opfs').then(() => 'prepared', err => err.result)
    return { resolved: resolved.state, connected: connected.state, file: 'file' in connected, prepared, stored: (await T.records()).length }
  })
  check('resolve and connect say unverified, prepare refuses, and nothing is stored', got.resolved === 'unverified' && got.connected === 'unverified' && !got.file && got.prepared === 'unverified' && got.stored === 0, got)
})

scene('low space is a quota result before anything is written', false, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window
    navigator.storage.estimate = async () => ({ quota: 1000, usage: 990 })
    const prepared = await LM.prepare(T.descriptor('acct-q'), 'opfs').then(() => 'prepared', err => err.result)
    return { prepared, stored: (await T.records()).length, copies: (await T.copies()).length }
  })
  check('prepare on a full store says quota, and keeps and writes nothing', got.prepared === 'quota' && got.stored === 0 && got.copies === 0, got)
})

scene('an OPFS that rejects is unsupported, not a crash', false, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window
    navigator.storage.getDirectory = () => Promise.reject(new DOMException('rejected', 'UnknownError'))
    const prepared = await LM.prepare(T.descriptor('acct-u'), 'opfs').then(() => 'prepared', err => err.result)
    return { prepared, stored: (await T.records()).length }
  })
  check('getDirectory() rejecting is reported as unsupported, and nothing is stored', got.prepared === 'unsupported' && got.stored === 0, got)
})

scene('a quota error while writing is quota, and an abort leaves nothing', true, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-q'), A = T.make(1)
    const original = FileSystemFileHandle.prototype.createWritable
    let calls = 0
    // The first stream is the empty copy; the second is the first slice; the third is the second slice, and the browser is full.
    FileSystemFileHandle.prototype.createWritable = function (...args) {
      return ++calls === 3 ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : original.apply(this, args)
    }
    try {
      const sink = await LM.prepare(d, 'opfs')
      await sink.write(0, A.subarray(0, T.PART))
      const wrote = await sink.write(T.PART, A.subarray(T.PART, 2 * T.PART)).then(() => 'wrote', err => err.result)
      await sink.abort()
      return { wrote, copies: (await T.copies()).length, stored: (await T.records()).length }
    } finally { FileSystemFileHandle.prototype.createWritable = original }
  })
  check('a write that the browser refuses is quota, and abort removes the partial', got.wrote === 'quota' && got.copies === 0 && got.stored === 0, got)
})

scene('a same-size file with one byte changed is not ready', true, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-c'), A = T.make(2), B = A.slice()
    B[9000000] ^= 1
    const saved = await T.save(LM, d, 'opfs', A)
    const substituted = await LM.connect(d, T.file(B))
    const same = await LM.connect(d, T.file(A))
    await T.flipCopy(9000000)
    const flipped = await LM.resolve(d)
    return { saved, substituted: substituted.state, subFile: 'file' in substituted, same: same.state, sameSize: same.file?.size ?? null, flipped: flipped.state, flippedFile: 'file' in flipped }
  })
  check('a save is ready once every slice is checkpointed', got.saved.state === 'ready' && got.saved.checkpoint === 2 * 8 * 1024 * 1024 + 17 && got.saved.size === 2 * 8 * 1024 * 1024 + 17, got)
  check('a same-size file with one byte substituted is changed, with no file', got.substituted === 'changed' && !got.subFile, got)
  check('the original bytes connect as ready, at full size', got.same === 'ready' && got.sameSize === 2 * 8 * 1024 * 1024 + 17, got)
  check('a copy whose byte flipped in place is changed on resolve, with no file', got.flipped === 'changed' && !got.flippedFile, got)
})

scene('without OPFS nothing is trusted, so a picked file is unverified', false, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-n'), A = T.make(3), B = A.slice()
    B[9000000] ^= 1
    const a = await LM.connect(d, T.file(A)), b = await LM.connect(d, T.file(B))
    return { a: a.state, aFile: 'file' in a, b: b.state, bFile: 'file' in b, stored: (await T.records()).length }
  })
  check('picked files with no trusted reference are unverified, given no file, and nothing is stored', got.a === 'unverified' && got.b === 'unverified' && !got.aFile && !got.bFile && got.stored === 0, got)
})

scene('a denied permission never prompts, and a gesture asks once; removing keeps the user file', true, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-p'), A = T.make(4)
    const h = await T.handle('picked.mp4')
    const saved = await T.save(LM, d, h, A)
    window.perm = 'prompt'
    window.asked = 0
    FileSystemHandle.prototype.queryPermission = async () => window.perm
    FileSystemHandle.prototype.requestPermission = async () => { window.asked++; return 'denied' }
    const resolved = await LM.resolve(d)
    const askedResolve = window.asked
    // Playwright's evaluate counts as a gesture, and a gesture stays active for a few seconds: wait it out, so this is a call with none.
    await new Promise(r => setTimeout(r, 5500))
    const idle = !navigator.userActivation.isActive
    const quiet = await LM.connect(d, h)
    window.go = async () => { window.picked = await LM.connect(d, h) }
    return { saved: saved.state, resolved: resolved.state, askedResolve, quiet: quiet.state, idle, askedQuiet: window.asked }
  })
  check('a handle that needs permission reports permission on resolve, without asking', got.resolved === 'permission' && got.askedResolve === 0, got)
  check('without a gesture, connect reports permission and asks nothing', got.idle && got.quiet === 'permission' && got.askedQuiet === 0, got)
  await page.evaluate(() => { window.asked = 0 })
  await page.click('#go')
  await page.waitForFunction(() => window.picked)
  const clicked = await page.evaluate(() => ({ state: window.picked.state, asked: window.asked }))
  check('a gesture asks once, and a refusal reports permission', clicked.state === 'permission' && clicked.asked === 1, clicked)
  const after = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-p')
    window.perm = 'granted'
    const ready = await LM.resolve(d)
    await LM.remove(d)
    return { ready: ready.state, size: (await (await T.handle('picked.mp4')).getFile()).size, stored: (await T.records()).length }
  })
  check('granted, it is ready; remove forgets it and leaves the user file alone', after.ready === 'ready' && after.size === 2 * 8 * 1024 * 1024 + 17 && after.stored === 0, after)
})

scene('cleared storage is missing, not an error', false, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-s')
    await T.dropDatabase()
    const afterDb = await LM.resolve(d)
    return { afterDb: afterDb.state, stored: (await T.records()).length }
  })
  check('with storage cleared, resolve says missing and keeps nothing', got.afterDb === 'missing' && got.stored === 0, got)
})

scene('cleared storage removes copies, and a lost folder reads as missing', true, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-s'), A = T.make(5)
    const saved = await T.save(LM, d, 'opfs', A)
    await T.dropDatabase()
    const afterDb = await LM.resolve(d)
    const again = await T.save(LM, d, 'opfs', A)
    await T.dropFolder()
    const afterFolder = await LM.resolve(d)
    return { saved: saved.state, afterDb: afterDb.state, again: again.state, afterFolder: afterFolder.state, stored: (await T.records()).length }
  })
  check('after storage is cleared, a fresh save works and a lost folder reads as missing with no record', got.saved === 'ready' && got.afterDb === 'missing' && got.again === 'ready' && got.afterFolder === 'missing' && got.stored === 0, got)
})

scene('sign-out clears one account and not another', true, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, A = T.make(6), a = T.descriptor('acct-a'), b = T.descriptor('acct-b')
    await T.save(LM, a, 'opfs', A)
    await T.save(LM, b, 'opfs', A)
    const before = { a: (await LM.resolve(a)).state, b: (await LM.resolve(b)).state, other: (await LM.resolve(T.descriptor('acct-c'))).state }
    await LM.clearAccount('acct-a')
    return { before, afterA: (await LM.resolve(a)).state, afterB: (await LM.resolve(b)).state, copies: (await T.copies()).length, accounts: (await T.records()).map(r => r.account) }
  })
  check('a different account never sees the copy', got.before.other === 'missing' && got.before.a === 'ready' && got.before.b === 'ready', got)
  check('clearAccount forgets and deletes that account only', got.afterA === 'missing' && got.afterB === 'ready' && got.copies === 1 && JSON.stringify(got.accounts) === '["acct-b"]', got)
})

scene('partial copies idle for a week are swept, recent ones are not', true, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, A = T.make(7), old = T.descriptor('acct-w', 'old'), fresh = T.descriptor('acct-w', 'fresh')
    const sink = await LM.prepare(old, 'opfs')
    await sink.write(0, A.subarray(0, T.PART))
    await sink.commit(T.PART, [T.hex(await crypto.subtle.digest('SHA-256', A.subarray(0, T.PART)).then(b => new Uint8Array(b)))])
    await T.age(8)
    const sinkNew = await LM.prepare(fresh, 'opfs')
    await sinkNew.write(0, A.subarray(0, T.PART))
    await sinkNew.commit(T.PART, [T.hex(await crypto.subtle.digest('SHA-256', A.subarray(0, T.PART)).then(b => new Uint8Array(b)))])
    const oldState = await LM.resolve(old)
    return { oldState: oldState.state, items: (await T.records()).map(r => r.item), copies: (await T.copies()).length }
  })
  check('the week-old partial is gone and the fresh one remains', got.oldState === 'missing' && JSON.stringify(got.items) === '["fresh"]' && got.copies === 1, got)
})

scene('a run with no network, and no email or signed link in what is kept', true, async ({ page, check }) => {
  const got = await page.evaluate(async () => {
    const { LM, T } = window, d = T.descriptor('acct-n2', 'item-n'), A = T.make(8)
    await T.save(LM, d, 'opfs', A)
    const resolved = await LM.resolve(d)
    const connected = await LM.connect(d, T.file(A))
    await LM.remove(d)
    return { resolved: resolved.state, connected: connected.state, stored: JSON.stringify(await T.records()) }
  })
  check('the whole run resolves, connects and removes', got.resolved === 'ready' && got.connected === 'ready', got)
  check('what is kept holds no email address or signed link', !/@|X-Amz|Signature|https?:/.test(got.stored), got.stored.slice(0, 200))
})

async function main() {
  const name = process.env.BROWSER ?? 'chromium'
  let bad = 0
  const check = (what, ok, got) => {
    if (ok) console.log(`ok   ${what}`)
    else { bad++; console.log(`FAIL ${what}`, got === undefined ? '' : JSON.stringify(got).slice(0, 400)) }
  }
  for (const [label, text] of [
    ['fetch(', 'fetch('], ['XMLHttpRequest', 'XMLHttpRequest'], ['sendBeacon', 'sendBeacon'], ['WebSocket', 'WebSocket'], ['EventSource', 'EventSource'], ['Worker', 'Worker'],
  ]) check(`web/local-media.js does not use ${label}`, !MODULE.includes(text))

  const server = http.createServer((req, res) => {
    const body = { '/': PAGE, '/local-media.js': MODULE, '/synthetic.js': SYNTHETIC }[req.url]
    if (!body) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': req.url === '/' ? 'text/html' : 'text/javascript' }).end(body)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const browser = await pw[name].launch()
  try {
    for (const s of SCENES) {
      const ctx = await browser.newContext()
      const page = await ctx.newPage()
      const seen = [], errors = []
      page.on('request', r => { if (!r.url().endsWith('/favicon.ico')) seen.push(r.url()) })
      page.on('pageerror', e => errors.push(String(e)))
      await page.goto(base + '/')
      await page.waitForFunction(() => window.ready === true)
      const opfs = await page.evaluate(() => navigator.storage.getDirectory().then(() => true, () => false))
      if (s.opfsOnly && !opfs) {
        console.log(`skip ${s.what} (OPFS rejects getDirectory() in ${name})`)
        await ctx.close()
        continue
      }
      const mark = seen.length
      try {
        await s.run({ page, check, opfs })
      } catch (err) {
        bad++
        console.log(`FAIL ${s.what}: ${String(err.message ?? err).slice(0, 300)}`)
      }
      check(`${s.what}: no request left the page while the module worked`, seen.length === mark, seen.slice(mark))
      check(`${s.what}: no page error`, errors.length === 0, errors)
      await ctx.close()
    }
  } finally {
    await browser.close()
    server.close()
  }
  console.log(bad ? `${bad} FAILED` : 'all good')
  process.exit(bad ? 1 : 0)
}

main().catch(err => { console.log('FAIL', err); process.exit(1) })
