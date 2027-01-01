// The blood-web Vault (BLOOD_WEB_PLAN.md, Vault), served by the real server, on a database of its own, in Chromium and WebKit: setting
// up a fingerprint, locking and unlocking, adding a photo and a video as originals, seeing them, and opening each. What only the server
// decides (passkeys, links, the trash, the bucket's parts, clips) is checked by e2e/vault_server.cjs, e2e/multipart.cjs and
// e2e/vault_clips.cjs. A passkey is Chromium's virtual authenticator; WebKit has none, so its page is given a phone in Node that answers
// navigator.credentials, and web/passkey.js is used as it is.
//   node apps/vault/build.mjs && PLAYWRIGHT=… node apps/vault/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const crypto = require('crypto'), fs = require('fs'), path = require('path')
const { HOME, BUILT, has, press, moved } = require('../../../e2e/next.cjs')('vault')
const { run, sql, check, until, held, shot, ready, nap, signOut, serverErrors, PORT, LONG } = require('../../../e2e/harness.cjs')

const RP = 'vault.localhost', ORIGIN = `http://${RP}:${PORT}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64 = b => Buffer.from(b).toString('base64url')

// A phone with one passkey for this site, for WebKit.
function phone() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const id = crypto.randomBytes(16)
  let count = 0
  const data = (flags, n) => { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([sha(RP), Buffer.from([flags]), c]) }
  const client = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: ORIGIN, crossOrigin: false }))
  return {
    create: ({ challenge }) => ({ id: b64(id), clientDataJSON: b64(client('webauthn.create', challenge)), authenticatorData: b64(data(0x45, 0)), publicKey: b64(publicKey.export({ type: 'spki', format: 'der' })) }),
    get({ challenge }) {
      const a = data(0x05, ++count), c = client('webauthn.get', challenge)
      return { id: b64(id), clientDataJSON: b64(c), authenticatorData: b64(a), signature: b64(crypto.sign('sha256', Buffer.concat([a, sha(c)]), privateKey)) }
    },
  }
}

// A fingerprint for page `p`'s browser. Reloads `p`.
async function fingerprint(p) {
  if (process.env.BROWSER !== 'webkit') {
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  } else {
    const mine = phone()
    await p.context().exposeBinding('phone', (_, kind, options) => mine[kind](options))
    await p.context().addInitScript(() => {
      const text = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
      const bytes = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)).buffer
      const ask = (kind, { challenge }) => window.phone(kind, { challenge: text(challenge) })
      Object.defineProperty(navigator, 'credentials', { configurable: true, value: {
        async create({ publicKey }) {
          const r = await ask('create', publicKey)
          return { rawId: bytes(r.id), response: { clientDataJSON: bytes(r.clientDataJSON), getAuthenticatorData: () => bytes(r.authenticatorData), getPublicKey: () => bytes(r.publicKey) } }
        },
        async get({ publicKey }) {
          const r = await ask('get', publicKey)
          return { rawId: bytes(r.id), response: { clientDataJSON: bytes(r.clientDataJSON), authenticatorData: bytes(r.authenticatorData), signature: bytes(r.signature) } }
        },
      } })
    })
  }
  // No share sheet or clipboard, so a link is shown to copy, the same in both browsers.
  await p.context().addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    if (navigator.clipboard) navigator.clipboard.writeText = () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))
  })
  await p.reload()
}

// The tiles: each one's name, and whether its thumbnail has arrived.
const tiles = p => p.evaluate(() => [...document.querySelectorAll('button.tile')].map(b => {
  const img = b.querySelector('img'), r = b.getBoundingClientRect()
  return { name: img?.alt ?? b.querySelector('.name')?.textContent ?? '', shown: !!img && img.complete && img.naturalWidth > 0, badge: b.querySelector('.badge')?.textContent ?? '', w: Math.round(r.width), h: Math.round(r.height) }
}))
const shows = (p, ...names) => async () => { const all = (await tiles(p)).map(t => t.name); return names.every(n => all.includes(n)) }
const open = (p, name) => p.locator(`button.tile:has(img[alt="${name}"])`).click()
// A video's choices (keep.js) come up first: Watch now plays it streamed, as asked for.
const watchNow = p => p.locator('dialog#keep').getByRole('button', { name: 'Watch now', exact: true }).click()
const said = p => p.evaluate(() => document.getElementById('said')?.innerText ?? '')

run(async person => {
  const api = async (p, method, where) => { const r = await p.api(method, where); return { status: r.status(), body: await r.json().catch(() => null) } }

  // Nobody signed in: the page says so, and links to signing in and back here.
  const out = await person('vault', '', HOME)
  await until('signed out', has(out, 'Sign in to open the family vault.'))
  check('sign in comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  const stranger = await person('vault', 'fam@example.com', '/api/me')
  check('someone not in the group is sent to ask', (await (await stranger.request.get(`${ORIGIN}/api/apps`)).json()).ask.includes('/ask?app=vault&who='))
  check('and so is what they ask for', (await stranger.api('GET', '/api/vault')).status() === 403)
  // Signed in at the auth address as someone who is let in: asking there doesn't send them back to be turned away again, for ever.
  await stranger.goto(`http://auth.localhost:${PORT}/login`)
  await stranger.fill('form[action^="/dev-login"] input', 'ana@example.com')
  await stranger.click('form[action^="/dev-login"] button')
  await stranger.waitForURL(u => !u.pathname.startsWith('/login'))
  await stranger.goto(`${stranger.site}${HOME}`)
  const asking = async () => stranger.url().includes('auth.') ? await stranger.innerText('body').catch(() => '') : ''
  await until('two people signed in: it says which, once', async () => (await asking()).includes('Vault has you signed in as fam@example.com') && (await asking()).includes('Sign out of Vault, then sign in as ana@example.com'))
  await nap(1500)
  check('and stays there', stranger.url().includes('/ask?app=vault&who='), stranger.url())

  sql('DELETE FROM vault.uploads; DELETE FROM vault.links; DELETE FROM vault.clips; DELETE FROM vault.items; DELETE FROM vault.passkeys')
  const p = await person('vault', 'ana@example.com', HOME)
  await fingerprint(p)
  await until('locked, it offers to set up a fingerprint first', has(p, 'Locked', 'Set up fingerprint'))
  await shot(p, 'vault-next-setup')
  await press(p, 'Set up fingerprint')
  await until('making a passkey opens the vault', has(p, 'Nothing here yet'))
  check('with only its key kept', sql(`SELECT owner || ' ' || length(public_key) FROM vault.passkeys`) === 'ana@example.com 65')
  await press(p, 'Lock')
  await until('Lock hides the contents', has(p, 'Locked', 'Unlock with fingerprint'))
  await press(p, 'Unlock with fingerprint')
  await until('the same passkey opens it again', has(p, 'Nothing here yet'))

  // Adding a photo and a video at once, as originals, each with a thumbnail made on the device.
  const png = await p.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 1200 })
    canvas.getContext('2d').fillRect(0, 0, 300, 600)
    return canvas.toDataURL().split(',')[1]
  })
  const portrait = { name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
  const bars = { name: 'bars.webm', mimeType: 'video/webm', buffer: fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm')) }
  await press(p, 'Add')
  await until('the form has the keyboard', () => p.evaluate(() => document.activeElement?.closest('dialog.sheet') != null))
  await p.setInputFiles('dialog.sheet input[type=file][multiple]', [portrait, bars])
  await p.click('dialog.sheet [type=submit]')
  await until('both are on the timeline', shows(p, 'portrait.png', 'bars.webm'), LONG)
  check('and it says to take them off the phone', (await said(p)).includes('Added 2.'), await said(p))
  const items = (await api(p, 'GET', '/api/vault')).body.items
  for (const file of [portrait, bars]) {
    const item = items.find(i => i.name === file.name)
    check(`the ${file.name} original is kept as it was, with a thumbnail`, held.get(`local/vault/originals/${item.id}`)?.bytes.equals(file.buffer) && item.has_thumb)
  }
  await until('thumbnails arrive, square', async () => (await tiles(p)).every(t => t.shown && t.w === t.h))
  check('a video says how long it is', (await tiles(p)).find(t => t.name === 'bars.webm').badge === '▶ 0:20')
  await shot(p, 'vault-next-timeline')

  // A photo opens from its original; a video plays in the shared player, from the bucket.
  await open(p, 'portrait.png')
  await until('a photo opens from its original', () => p.evaluate(() => {
    const d = document.getElementById('photos'), img = d.querySelector('img')
    return d.open && img?.src.includes('/vault/originals/') && img.naturalWidth > 0 && d.innerText.includes('Added by Ana')
  }))
  await shot(p, 'vault-next-photo')
  await p.keyboard.press('ArrowLeft')
  await watchNow(p)
  await until('the arrow keys step to the video, which plays streamed from the bucket', () => p.evaluate(() => {
    const v = document.querySelector('#film video')
    return !document.getElementById('photos').open && v && !v.paused && v.currentTime > .3 && v.src.startsWith('http')
  }), LONG)
  await shot(p, 'vault-next-film')
  await p.keyboard.press('Escape')
  await until('closed, the timeline is as it was', async () => !(await p.locator('#film').count()) && await shows(p, 'bars.webm', 'portrait.png')())

  await clip(p)
  await sharing(p)
  await trash(p)
  await sharedIn(p, portrait, person)
  await unfinished(p, bars)

  // The camera: one at a time, as an original, the same way.
  await press(p, 'Take photo or video')
  await p.setInputFiles('dialog.sheet input[type=file][capture=environment]:not([multiple])', { ...portrait, name: 'camera.png' })
  await p.click('dialog.sheet [type=submit]')
  await until('the camera adds an original the same way', shows(p, 'camera.png'))

  // Nothing private is on the device: no cache holds an answer of the vault or a bucket link.
  const kept = await p.evaluate(async () => {
    const urls = []
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(r.url)
    return urls
  })
  check('nothing of the vault is cached', !kept.some(u => /\/api\/vault|\/vault\/(originals|thumbs)|127\.0\.0/.test(u)), kept)

  // A 423 from anything locks the page and forgets what it showed.
  await api(p, 'POST', '/api/vault/lock')
  await open(p, 'portrait.png')
  await until('an unlock that ran out locks the page, showing nothing', async () => await has(p, 'Unlock with fingerprint')() && !(await tiles(p)).length)
  await moved(p)

  // Signing out clears this browser's copies first, then goes on; the page waits for that to land.
  await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), signOut(p)])
  await p.goto(ORIGIN + HOME)
  await until('signed out, it shows nothing of the vault', has(p, 'Sign in to open the family vault.'))
  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
}, 150_000)

const inFilm = (p, name) => p.locator('#film').getByRole('button', { name, exact: true }).click()
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)

// A looped part of a video is kept as a clip of its own, named in a form over the player, and shown on the timeline while it's made.
async function clip(p) {
  await open(p, 'bars.webm')
  await watchNow(p)
  await until('the player is ready', () => film(p, 'v?.readyState > 0'), LONG)
  await film(p, 'v.pause() ?? (v.currentTime = 6)')
  await inFilm(p, 'Loop: start here')
  await film(p, 'v.currentTime = 7.2')
  await inFilm(p, 'Loop: end here')
  await inFilm(p, 'Save as new clip')
  await until('a form over the player says what will be kept', async () => (await p.locator('dialog.sheet').innerText().catch(() => '')).includes('0:06 – 0:07.2 · 1.2 s of bars.webm'))
  await p.fill('dialog.sheet input[name=name]', 'The jump')
  await shot(p, 'vault-next-clip')
  await p.click('dialog.sheet [type=submit]')
  await until('asked for, to be cut', () => sql(`SELECT start_ms || ' ' || end_ms || ' ' || name FROM vault.clips`) === '6000 7200 The jump')
  await inFilm(p, 'Close')
  await until('shown on the timeline while it is made', has(p, 'Making clip…', 'The jump'))
  sql(`UPDATE vault.clips SET state = 'failed', note = 'The video ended before the part.'`)
  await until('one that failed says why, looking again by itself', has(p, "Clip couldn't be made", 'The video ended before the part.'), 7000)
  await press(p, 'Dismiss')
  await until('and Dismiss forgets it', () => sql('SELECT count(*) FROM vault.clips') === '0')
}

// A public link is made by its own choice in the share form (a video is shared with people first, V07). With no share sheet or
// clipboard here, it's shown to copy. Shared links lists it, and stops it.
async function sharing(p) {
  await open(p, 'bars.webm')
  await watchNow(p)
  const made = p.waitForResponse(r => r.url().endsWith('/links') && r.request().method() === 'POST')
  await inFilm(p, 'More')
  await inFilm(p, 'Share')
  await p.click('dialog.sheet button:has-text("Anyone with the link")')
  const { link } = await (await made).json()
  await until('the link is shown to copy, over the player', async () => await p.locator('dialog.sheet input[name=link]').inputValue().catch(() => '') === link)
  check('a drop of Blood leads to how it stays secret', (await p.locator('#shine').getAttribute('href') ?? '').includes('?show=a-page-that-cant-log-its-secret'))
  await shot(p, 'vault-next-share')
  await p.click('dialog.sheet [type=submit]')
  check('anyone with it can open it', (await (await p.context().browser().newContext()).request.get(link)).status() === 200)
  await inFilm(p, 'Close')
  await press(p, 'Shared links')
  await until('Shared links lists it', has(p, 'Shared links', 'bars.webm', 'Shared by'))
  await press(p, 'Stop sharing')
  await until('stopping it says so', has(p, 'Nothing is shared'))
  check('and the link stops', (await p.request.get(link)).status() === 404)
  await press(p, 'Back to the vault')
  await until('back to the timeline', shows(p, 'bars.webm'))
}

// Delete puts it in the trash, from the viewer; Restore puts it back. Next steps through on the way.
async function trash(p) {
  await open(p, 'bars.webm')
  await watchNow(p)
  await inFilm(p, 'More')
  await inFilm(p, 'Next')
  await until('Next steps to the photo', () => p.evaluate(() => document.getElementById('photos').open && document.getElementById('photos').innerText.includes('portrait.png')))
  await p.locator('#photos').getByRole('button', { name: 'Delete' }).click()
  await until('deleting it closes it and takes it off the timeline', async () => !(await p.evaluate(() => document.getElementById('photos').open)) && !(await shows(p, 'portrait.png')()))
  await press(p, 'Trash')
  await until('the trash lists it', has(p, 'Trash', 'portrait.png', 'Deleted by'))
  await shot(p, 'vault-next-trash')
  await press(p, 'Restore')
  await until('Restore empties it', has(p, 'The trash is empty'))
  await press(p, 'Back to the vault')
  await until('and it is back', shows(p, 'portrait.png', 'bars.webm'))
}

// The share sheet POSTs its files beside the page, where the page's worker keeps them on the device and opens the vault, which offers
// them once it's open. The worker is checked on a page of its own: WebKit registers none where the stand-in phone is.
async function sharedIn(p, portrait, person) {
  const action = (await (await p.request.get(`${p.site}/app.webmanifest`)).json()).share_target?.action
  check('it takes photos and videos from the share sheet', action === '/share-in', action)
  const keep = async (page, worker) => page.evaluate(async ({ to, png, worker }) => {
    const form = new FormData()
    const files = ['shared-1.png', 'shared-2.png'].map(name => new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], name, { type: 'image/png' }))
    const db = await new Promise(done => {
      const open = indexedDB.open('shared-in', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('files')
      open.onsuccess = () => done(open.result)
    })
    let page = true
    if (worker) {
      for (const f of files) form.append('media', f)
      page = (await (await fetch(to, { method: 'POST', body: form })).text()).includes('data-bw-island="vault"')
    } else await new Promise(done => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(files, 'in'); t.oncomplete = done })
    const kept = await new Promise(done => { const g = db.transaction('files').objectStore('files').get('in'); g.onsuccess = () => done(g.result?.map(f => f.name).join()) })
    db.close()
    return { page, kept }
  }, { to: action, png: portrait.buffer.toString('base64'), worker })
  const q = await person('vault', 'ana@example.com', HOME)
  await ready(q)
  await q.reload()
  await until('its own worker looks after the page', () => q.evaluate(() => !!navigator.serviceWorker.controller))
  const got = await keep(q, true)
  check('the worker keeps them on the device, and opens the vault', got.page && got.kept === 'shared-1.png,shared-2.png', got)
  await q.close()
  // Playwright's WebKit can't keep a file in IndexedDB from a page ("BlobURLs are not yet supported"), so it's offered only in Chromium.
  if (process.env.BROWSER === 'webkit') return
  await keep(p, false)
  await p.goto(`${p.site}${HOME}?shared=1`)
  await until('offering them by name', async () => (await p.locator('dialog.sheet').innerText().catch(() => '')).includes('shared-1.png, shared-2.png'))
  await shot(p, 'vault-next-shared-in')
  await p.click('dialog.sheet [type=submit]')
  await until('added as originals', shows(p, 'shared-1.png', 'shared-2.png'))
  await p.reload()
  await until('and then forgotten', async () => await shows(p, 'shared-1.png')() && !(await p.locator('dialog.sheet').count()))
}

// Over 8 MiB, it goes in parts, and one left unfinished by a reload resumes with the same file.
async function unfinished(p, bars) {
  const { hold } = require('../../../e2e/harness.cjs')
  const file = { ...bars, name: 'trip.webm', buffer: Buffer.concat([bars.buffer, Buffer.alloc(9 * 1024 * 1024)]) }
  let block = true, second = 0
  hold.part = n => { if (n === 2) second++; return block && n === 2 }
  await press(p, 'Add')
  await p.setInputFiles('dialog.sheet input[type=file]', file)
  await p.click('dialog.sheet [type=submit]')
  await until('sent in parts, which can be paused', async () => second > 0 && await has(p, 'Pause')())
  await p.reload()
  await until('reopened, it offers the unfinished file', has(p, 'Unfinished upload', 'trip.webm'))
  await shot(p, 'vault-next-unfinished')
  block = false
  await press(p, 'Resume')
  await p.setInputFiles('dialog.sheet input[type=file]', file)
  await p.click('dialog.sheet [type=submit]')
  await until('resumed, it is listed', async () => await shows(p, 'trip.webm')() && !(await has(p, 'Unfinished upload')()), LONG)
  hold.part = null
}
