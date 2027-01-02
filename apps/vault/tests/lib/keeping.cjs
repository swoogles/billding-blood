// What the Vault suites share for keeping a video on this device (keep.js, V13; the replay promise, V14): the choices and the player
// as a person has them, what this browser keeps, a page of the same browser as an earlier one (a reload or a new tab), and what
// the page asked of the bucket and of Vault for a video. Used by save.cjs, replay.cjs, failures.cjs and accounts.cjs.
const fs = require('fs'), path = require('path')
const { check, until, LONG, keeper } = require('../../../../e2e/harness.cjs')

const KEY = id => `local/vault/originals/${id}`
const BARS_FILE = path.join(__dirname, '../../../../e2e/colour-bars.webm')
const BARS = () => fs.readFileSync(BARS_FILE)
// The bucket's origin, as the signed links have it. The keeper is listening only once a test's server is up.
const bucket = () => `http://127.0.0.1:${keeper.address().port}`

// Playwright's WebKit build lacks createWritable. Exercise the player with an in-memory
// directory there; save.cjs checks the real unsupported browser before installing it.
async function playerStorage(p) {
  if (process.env.BROWSER !== 'webkit') return
  function install() {
    const entries = new Map()
    class Handle {
      constructor() { this.file = new Blob() }
      async getFile() { return this.file }
      async createWritable() {
        const parts = []
        return { write: async bytes => parts.push(bytes), close: async () => { this.file = new Blob(parts) }, abort: async () => {} }
      }
    }
    const dir = {
      getDirectoryHandle: async () => dir,
      async getFileHandle(name, { create } = {}) {
        if (!entries.has(name) && !create) throw new DOMException('Missing', 'NotFoundError')
        if (!entries.has(name)) entries.set(name, new Handle())
        return entries.get(name)
      },
      removeEntry: async name => entries.delete(name),
      keys: () => entries.keys(),
    }
    Object.defineProperty(window, 'FileSystemFileHandle', { configurable: true, value: Handle })
    Object.defineProperty(StorageManager.prototype, 'getDirectory', { configurable: true, value: async () => dir })
  }
  await p.context().addInitScript(install)
  await p.evaluate(install)
}

const panel = p => p.locator('dialog#keep')
const choice = (p, name) => panel(p).getByRole('button', { name, exact: true })
const said = p => panel(p).locator('[role=status]').innerText().catch(() => '')
const shown = p => panel(p).isVisible().catch(() => false)
const tile = (p, name) => p.locator('button.tile', { hasText: name }).first().click()
// The player as the page has it: whether it plays from a copy (a blob) and where it is.
const film = p => p.evaluate(() => {
  const v = document.querySelector('#film video')
  return v ? { local: v.src.startsWith('blob:'), paused: v.paused, t: v.currentTime, ready: v.readyState } : null
})
const playing = async p => (await film(p))?.ready > 2 && !(await film(p)).paused && (await film(p)).t > .3
async function playCopy(p) {
  await until('the copy opens or asks before saving', async () => (await film(p))?.local || await choice(p, 'Keep in this browser').isVisible(), LONG)
  if (await shown(p)) await choice(p, 'Keep in this browser').click()
  await until('playback uses a browser copy', async () => (await film(p))?.local && await playing(p), LONG * 2)
}
async function removeCopy(p) {
  await p.locator('#film button.more').click()
  p.once('dialog', d => d.accept())
  await p.locator('#film .more-sheet button', { hasText: 'Remove copy' }).click()
  await until('removing the copy closes the player', async () => !(await film(p)), LONG)
}
// What this browser keeps: the copy files, and the records of them. Nothing is opened that isn't there already.
const kept = p => p.evaluate(async () => {
  let files = 0, records = 0
  try { for await (const _ of (await (await navigator.storage.getDirectory()).getDirectoryHandle('local-media')).keys()) files++ } catch {}
  if ((await indexedDB.databases()).some(d => d.name === 'local-media')) {
    records = await new Promise(done => {
      const r = indexedDB.open('local-media')
      r.onerror = () => done(0)
      r.onsuccess = () => {
        const db = r.result
        try { const q = db.transaction('records').objectStore('records').count(); q.onsuccess = () => { db.close(); done(q.result) } } catch { db.close(); done(0) }
      }
    })
  }
  return { files, records }
})
const nothingKept = async p => JSON.stringify(await kept(p)) === '{"files":0,"records":0}'
// Shuts whatever is open over the page: the choices, then the player.
async function closeAll(p) {
  if (await shown(p)) await choice(p, 'Close').click()
  if (await p.locator('#film').count()) await p.locator('#film header button', { hasText: '✕' }).click()
  await until('nothing is open over the page', async () => !(await p.locator('#film').count()) && !(await shown(p)), LONG)
}

// Every request a page makes that is about a video: to the bucket (its key, the method and any range; preloads and other
// requests included), and for its media from Vault (`/media?use=…`, a stream, a save or a download; the descriptor alone is
// not one of those), with the status each got. Attached before the page goes anywhere.
function traffic(p) {
  const t = { bucket: [], media: [], statuses: [] }
  p.on('request', r => {
    if (r.url().startsWith(bucket())) t.bucket.push(`${r.method()} ${r.headers().range ?? ''} ${new URL(r.url()).pathname}`)
    if (/\/media\?use=/.test(r.url())) t.media.push(r.url().split('?')[1])
  })
  p.on('response', res => { if (/\/media\?use=/.test(res.url())) t.statuses.push([res.url().split('?')[1], res.status()]) })
  return t
}
// Forgets what was seen so far, so that what comes next is all there is.
const quiet = t => { t.bucket.length = 0; t.media.length = 0; t.statuses.length = 0 }
// The video's own bucket requests (its originals' key), and its media from Vault: a stream or a save that reached the bucket.
const videoOf = (t, id) => t.bucket.filter(line => line.endsWith(`/originals/${id}`))

// Chromium's HTTP cache off for page `p`, so that every request it makes is seen, and none is answered from memory. (A signed link
// made in the same second as another is the same URL, which the cache would answer with no request at all.) WebKit has no CDP.
async function noCache(p) {
  if (process.env.BROWSER === 'webkit') return
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
}

// A page of the browser `p` is in, as a reload or a new tab would be: the same storage and cookies, and no HTTP cache for it. Its
// errors count against the suite. Not yet navigated: attach `traffic` first, then `goto`.
async function fresh(p) {
  const q = await p.context().newPage()
  q.who = p.who
  q.site = p.site
  q.api = p.api
  q.on('pageerror', e => check('no page errors', false, `${String(e)}, in a fresh page${e.stack ? `\n${e.stack}` : ''}`))
  await noCache(q)
  return q
}

module.exports = { KEY, BARS_FILE, BARS, bucket, panel, choice, said, shown, tile, film, playing, playCopy, removeCopy, playerStorage, kept, nothingKept, closeAll, traffic, quiet, videoOf, noCache, fresh }
