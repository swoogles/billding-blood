// What the share sheet leaves for Vault (web/parts/share-in.js, apps/vault/public/adapter.js), on a database of its own, in Chromium and
// WebKit. A share over the most an original may be, or more than the device has room for, is refused before anything is kept, and the page
// says why. A normal share is offered and added; one cancelled, or whose send fails, leaves nothing kept once it's dismissed.
// Chromium can reach the share worker, so its cap and free space are stood in (SHARE_MOST, navigator.storage.estimate) for those cases.
// WebKit can't: its worker can't be reached from a test, and it can't keep a file from a page in IndexedDB (preview.cjs says so), so
// there only the page's reasons are checked, and the worker's own cases are not run.
// Each share's outcome reaches the server's log (/api/share-in), and a share the worker was still reading when it stopped is reported once as share-in-died.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/share_in.cjs     (BROWSER=webkit)
const fs = require('fs'), path = require('path')
const { HOME, has, press } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, nap, serverLog } = require('../../../e2e/harness.cjs')
const { fingerprint } = require('./lib/passkey.cjs')

// A one-pixel PNG, for the files the share sheet is given.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const MOST = 20000000000
const WEBKIT = process.env.BROWSER === 'webkit'

const tiles = p => p.evaluate(() => [...document.querySelectorAll('button.tile')].map(b => b.querySelector('img')?.alt ?? b.querySelector('.name')?.textContent ?? ''))
const shows = (p, ...names) => async () => { const all = await tiles(p); return names.every(n => all.includes(n)) }
const offered = p => p.locator('dialog.sheet').innerText().catch(() => '')

// The names the worker has kept for the page to offer, or '' for none: what's left on the device.
const kept = p => p.evaluate(() => new Promise(done => {
  const open = indexedDB.open('shared-in', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('files')
  open.onsuccess = () => {
    const db = open.result, get = db.transaction('files').objectStore('files').get('in')
    get.onsuccess = () => { db.close(); done(get.result?.map(f => f.name).join() ?? '') }
    get.onerror = () => { db.close(); done('error') }
  }
}))

// What the share sheet's outcome for Vault was, as the server logged it (server/trouble.blood, note_share_in).
const logged = outcome => serverLog().includes(`"stage":"share-in","message":"vault, ${outcome}"`)
const reading = p => p.evaluate(() => new Promise(done => {
  const open = indexedDB.open('shared-in', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('files')
  open.onsuccess = () => {
    const db = open.result, get = db.transaction('files').objectStore('files').get('reading')
    get.onsuccess = () => { db.close(); done(get.result ?? null) }
    get.onerror = () => { db.close(); done('error') }
  }
}))

// Shares `names` to the app as the share sheet does: a form POST beside the page, navigated to, which the worker answers with a redirect.
// Gives the address the page is left at.
const share = async (p, names) => {
  const went = p.waitForURL(u => u.searchParams.has('shared'))
  await p.evaluate(({ png, names }) => {
    const form = Object.assign(document.createElement('form'), { method: 'POST', enctype: 'multipart/form-data', action: '/share-in' })
    const input = Object.assign(document.createElement('input'), { type: 'file', name: 'media', multiple: true })
    const files = new DataTransfer()
    for (const name of names) files.items.add(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], name, { type: 'image/png' }))
    input.files = files.files
    form.append(input)
    document.body.append(form)
    form.submit()
  }, { png: PNG, names })
  await went
  return p.url()
}

// The share worker, where a test can reach it (Chromium only).
const worker = async p => {
  if (WEBKIT) return null
  return (await p.context().serviceWorkers()).find(w => w.url().endsWith('sw.js')) ?? null
}

// A page refused at the door says so once, and its address is cleaned, so reloading says nothing.
async function refusal(p, why, words) {
  await p.goto(`${p.site}${HOME}?shared=0&why=${why}`)
  await until(`"${why}" says why, and nothing is offered`, has(p, words))
  check(`"${why}" cleans the address`, new URL(p.url()).search === '', p.url())
  check(`"${why}" offers nothing`, (await offered(p)) === '' && await kept(p) === '')
}

run(async person => {
  // The one file the cap is checked against is the app's own, as tools/site.mjs and tools/blood_web.mjs put it in the worker.
  const app = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../web/apps/vault/app.json'), 'utf8'))
  const blood = fs.readFileSync(path.join(__dirname, '../client/vault.blood'), 'utf8')
  const limits = fs.readFileSync(path.join(__dirname, '../../../vault_limits/limits.blood'), 'utf8')
  check('the worker cap is the one Blood keeps originals to, which the server and the page share',
    app.shareMost === MOST && new RegExp(`ORIGINAL_MOST: u64 = ${MOST}\\b`).test(limits) && blood.includes('MOST: u64 = vault.limits.ORIGINAL_MOST'), { shareMost: app.shareMost })

  sql('DELETE FROM vault.uploads; DELETE FROM vault.links; DELETE FROM vault.clips; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  const p = await person('vault', 'ana@example.com', HOME)
  await fingerprint(p)
  await until('locked, it offers to set up a fingerprint first', has(p, 'Locked', 'Set up fingerprint'))
  await press(p, 'Set up fingerprint')
  await until('the vault opens', has(p, 'Nothing here yet'))
  // WebKit registers no worker where the stand-in phone is (preview.cjs), so there is none to wait for.
  if (!WEBKIT) await until('its worker looks after the page', () => p.evaluate(() => !!navigator.serviceWorker.controller))

  // Each reason the page can be sent back with says so (both browsers).
  await refusal(p, 'big', 'Not added: one is over 20 GB')
  await refusal(p, 'room', "doesn't have room to keep them first")
  await refusal(p, 'carry', "can't carry a file this big here. Open Vault and use Add")
  await refusal(p, 'failed', "couldn't be kept on this device")

  const w = await worker(p)
  if (!w) console.log('WebKit: the share worker is out of reach from a test, and it can\'t keep a file from a page here: its own cases are not run.')
  else {
    // The worker served to the page has the cap from app.json in it.
    const script = await (await p.request.get(w.url())).text()
    check('the worker has the cap built into it', script.includes(`var SHARE_MOST = ${MOST}`), w.url())

    // Over the cap: refused before anything is kept, and the page says why.
    await w.evaluate(() => { self.SHARE_MOST = 10 })
    const big = await share(p, ['big.png'])
    check('over the cap is refused, and nothing is kept', big.includes('shared=0&why=big') && (await kept(p)) === '', { big, kept: await kept(p) })
    await until('its outcome is logged as big', () => logged('big'))
    await w.evaluate(() => { self.SHARE_MOST = 20000000000 })
    await p.goto(big)
    await until('it says why', has(p, 'Not added: one is over 20 GB'))

    // Low on room: refused before anything is kept, even when it's under the cap.
    const w2 = await worker(p)
    await w2.evaluate(() => { navigator.storage.estimate = async () => ({ quota: 1024, usage: 0 }) })
    const room = await share(p, ['room.png'])
    check('low on room is refused, and nothing is kept', room.includes('shared=0&why=room') && (await kept(p)) === '', { room, kept: await kept(p) })
    await w2.evaluate(() => { delete navigator.storage.estimate })
    await p.goto(room)
    await until('it says why', has(p, "doesn't have room"))
    await until('its outcome is logged as room', () => logged('room'))

    // A file that reads in empty, as Chromium's form data does for one past about 2.1 GB: refused as carry, and nothing is kept. The
    // worker's form data is stood in for, and put back after.
    await w2.evaluate(() => {
      self.realFormData ??= Request.prototype.formData
      Request.prototype.formData = async function () {
        const got = await self.realFormData.call(this), empty = new FormData()
        for (const [key, value] of got) empty.append(key, value instanceof File ? new File([], value.name, { type: value.type }) : value)
        return empty
      }
    })
    const torn = await share(p, ['torn.png'])
    check('a file that reads in empty is refused as carry, and nothing is kept', torn.includes('shared=0&why=carry') && (await kept(p)) === '', { torn, kept: await kept(p) })
    await until('its outcome is logged as carry', () => logged('carry'))
    await w2.evaluate(() => { Request.prototype.formData = self.realFormData })
    await p.goto(torn)
    await until('it says why', has(p, "can't carry a file this big here. Open Vault and use Add instead."))

    // A normal share is offered by name, and added.
    const normal = await share(p, ['shared-1.png', 'shared-2.png'])
    check('a normal share is kept and offered', normal.includes('shared=1') && (await kept(p)) === 'shared-1.png,shared-2.png', { normal, kept: await kept(p) })
    await until('its outcome is logged as kept', () => logged('kept'))
    check('and no reading marker is left behind', (await reading(p)) === null)
    await p.goto(`${p.site}${HOME}?shared=1`)
    await until('offering them by name', async () => (await offered(p)).includes('shared-1.png, shared-2.png'))
    await p.click('dialog.sheet [type=submit]')
    await until('added as originals', shows(p, 'shared-1.png', 'shared-2.png'))
    check('and nothing is kept once added', (await kept(p)) === '')

    // Cancelled: nothing is kept after it's dismissed.
    await share(p, ['cancel.png'])
    await until('offering it', async () => (await offered(p)).includes('cancel.png'))
    await p.keyboard.press('Escape')
    await until('dismissed', async () => !(await p.locator('dialog.sheet').count()))
    check('a cancelled share leaves nothing kept', (await kept(p)) === '')
    await p.reload()
    await nap(500)
    check('and is not offered again', !(await p.locator('dialog.sheet').count()) && !(await offered(p)).includes('cancel.png'))

    // A send that fails: nothing is kept once it's over, and it isn't offered again.
    await share(p, ['failed.png'])
    await until('offering it', async () => (await offered(p)).includes('failed.png'))
    await p.route('**/api/vault/items', route => route.request().method() === 'POST' ? route.fulfill({ status: 500, body: 'Nope.' }) : route.fallback())
    await p.click('dialog.sheet [type=submit]')
    // A 500 is tried again a few times, over some seconds, before it's said to have stopped.
    await until('it says the send stopped', has(p, 'before stopping'), 30000)
    await p.unroute('**/api/vault/items')
    check('a failed send leaves nothing kept', (await kept(p)) === '')
    await p.reload()
    await nap(500)
    check('and is not offered again', !(await p.locator('dialog.sheet').count()) && !(await tiles(p)).includes('failed.png'))
  }

  // A share the worker was still reading when it stopped: its marker is left behind. The next load lets it go, and reports it once.
  await p.evaluate(() => new Promise((done, failed) => {
    const open = indexedDB.open('shared-in', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onsuccess = () => {
      const db = open.result, t = db.transaction('files', 'readwrite')
      t.objectStore('files').put({ at: Date.now() - 180_000, bytes: 123456 }, 'reading')
      t.oncomplete = () => { db.close(); done() }
      t.onerror = () => failed(t.error)
    }
  }))
  await p.goto(`${p.site}${HOME}`)
  await until('the lost share is reported once, as share-in-died', () => sql("SELECT times FROM auth.breakages WHERE app = 'vault' AND stage = 'share-in-died'") === '1', 30000)
  check('with its size, and an admin is told', sql("SELECT detail || ' ' || CASE WHEN told_at IS NOT NULL THEN 'told' ELSE 'not told' END FROM auth.breakages WHERE app = 'vault' AND stage = 'share-in-died'") === '123456 bytes told')
  check('and its marker is let go', (await reading(p)) === null)

  // The same with no size (Chromium gives the worker no Content-Length): the report says "size unknown", not "0 bytes". Its row is
  // cleared first, since one report a day is kept for each kind of breakage.
  sql("DELETE FROM auth.breakages WHERE app = 'vault' AND stage = 'share-in-died'")
  await p.evaluate(() => new Promise((done, failed) => {
    const open = indexedDB.open('shared-in', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onsuccess = () => {
      const db = open.result, t = db.transaction('files', 'readwrite')
      t.objectStore('files').put({ at: Date.now() - 180_000, bytes: null }, 'reading')
      t.oncomplete = () => { db.close(); done() }
      t.onerror = () => failed(t.error)
    }
  }))
  await p.goto(`${p.site}${HOME}`)
  await until('the lost share with no size is reported once, as share-in-died', () => sql("SELECT times FROM auth.breakages WHERE app = 'vault' AND stage = 'share-in-died'") === '1', 30000)
  check('with its size unknown, and an admin is told', sql("SELECT detail || ' ' || CASE WHEN told_at IS NOT NULL THEN 'told' ELSE 'not told' END FROM auth.breakages WHERE app = 'vault' AND stage = 'share-in-died'") === 'size unknown told')
  check('and its marker is let go again', (await reading(p)) === null)
}, 180_000)
