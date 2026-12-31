// Vault in a browser: it's kept to the `vault` group, so someone not in it is turned away (and the API refuses
// them). Node plays the phone for the route checks. Chrome's virtual authenticator drives the actual page.
const crypto = require('crypto')
const fs = require('fs'), path = require('path')
const { run, sql, check, until, tree, tap, held, hold, uploads, down, up, serverErrors, serverLog, shot, ready, nap, PORT, LONG } = require('./harness.cjs')

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const RP = 'vault.localhost', ORIGIN = `http://${RP}:${PORT}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64 = b => Buffer.from(b).toString('base64url')

// A phone with one passkey for this site.
function phone() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const id = crypto.randomBytes(16)
  let count = 0
  const data = (flags, n) => { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([sha(RP), Buffer.from([flags]), c]) }
  const client = (type, challenge, origin = ORIGIN) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  return {
    id: b64(id),
    make: (options, origin) => ({ id: b64(id), clientDataJSON: b64(client('webauthn.create', options.challenge, origin)), authenticatorData: b64(data(0x45, 0)), publicKey: b64(publicKey.export({ type: 'spki', format: 'der' })) }),
    prove(options, { flags = 0x05, again = false } = {}) {
      if (!again) count++
      const a = data(flags, count), c = client('webauthn.get', options.challenge)
      return { id: b64(id), clientDataJSON: b64(c), authenticatorData: b64(a), signature: b64(crypto.sign('sha256', Buffer.concat([a, sha(c)]), privateKey)) }
    },
  }
}

async function thumbnails(page, other, api, choose, list, unreadable) {
  check('undecodable originals stay listed without thumbnails', unreadable.every(i => i.has_thumb === false))
  const route = '/api/vault/thumbs'
  const about = { item: unreadable[0].id, kind: 'image/jpeg', size: 256, width: 320, height: 180, seconds: 2 }
  const ticket = (p, changes) => api(p, 'POST', route, { ...about, ...changes })
  check('only the uploader can finish the preview', (await ticket(other)).status === 404)
  check('a preview must be a small JPEG', (await ticket(page, { kind: 'image/png' })).status === 400 &&
    (await ticket(page, { size: 1000001 })).status === 400)
  const { id, receipt, url } = (await ticket(page)).body
  check('a second ticket names only the thumbnail', id === about.item && new URL(url).pathname.endsWith(`/vault/thumbs/${id}.jpg`))
  const finish = data => api(page, 'PUT', `${route}/${id}`, { ...about, ...data })
  check('a receipt and a file are both needed', (await finish({})).status === 400 &&
    (await finish({ receipt })).status === 400 && !(await list(page)).find(i => i.id === id).has_thumb)

  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 1200
    canvas.getContext('2d').fillRect(0, 0, 300, 600)
    return canvas.toDataURL().split(',')[1]
  })
  const photo = { name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
  const video = { name: 'bars.webm', mimeType: 'video/webm', buffer: fs.readFileSync(path.join(__dirname, 'colour-bars.webm')) }
  await choose([photo, video])
  await until('a photo and a video finish together', has(page, photo.name, video.name))
  const items = await list(page)
  for (const [file, width, height, edge] of [[photo, 600, 1200, 480], [video, 320, 180, 320]]) {
    const item = items.find(i => i.name === file.name)
    check(`${item.kind} has a preview and original dimensions`, item.has_thumb && item.width === width && item.height === height)
    check('only the video has a duration', file === photo ? item.seconds == null : Math.abs(item.seconds - 20) < 0.1)
    if (!process.env.BUCKET_NAME) {
      const thumb = held.get(`local/vault/thumbs/${item.id}.jpg`)
      check('a separate JPEG leaves the original intact', thumb?.type === 'image/jpeg' && held.get(`local/vault/originals/${item.id}`).bytes.equals(file.buffer))
      const [w, h] = await page.evaluate(async encoded => {
        const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
        const image = await createImageBitmap(new Blob([bytes]))
        return [image.width, image.height]
      }, thumb.bytes.toString('base64'))
      check('the preview fits 480 without stretching or enlarging', Math.max(w, h) === edge && w * height === h * width)
    }
  }
  await page.route('**/api/vault/thumbs', r => r.fulfill({ status: 400 }))
  await choose([{ ...photo, name: 'no-preview.png' }])
  await until('a refused preview leaves a plain tile', has(page, 'no-preview.png'))
  check('the confirmed original still counts', (await page.innerText('#news')).includes('Added 1.') && !(await list(page))[0].has_thumb)
  await page.unroute('**/api/vault/thumbs')
}

// The timeline: thumbnails side by side under the month, a plain tile where there's none, and a video's length.
async function timeline(page, api) {
  const month = new Date().toLocaleString('en-US', { timeZone: 'America/Denver', month: 'long', year: 'numeric' })
  await until('under this month', has(page, month, 'bars.webm', 'no-preview.png'))
  const tiles = () => page.evaluate(() => [...document.querySelectorAll('#native img.tile')].map(i => ({ alt: i.alt, src: i.src, shown: i.complete && i.naturalWidth > 0, left: i.getBoundingClientRect().left })))
  await until('thumbnails arrive in tiles', async () => (await tiles()).filter(t => t.shown && t.src.includes('/vault/thumbs/')).length >= 2)
  const shown = await tiles()
  await shot(page, 'vault-timeline')
  check('side by side', new Set(shown.map(t => Math.round(t.left))).size > 1, shown)
  check('one with no thumbnail is a plain tile with its name', !shown.some(t => t.alt === 'no-preview.png'))
  check("a video says how long it is", await page.evaluate(() => document.getElementById('access').innerHTML.includes('▶ 0:20')))
  const thumb = async () => (await api(page, 'GET', '/api/vault')).body.items.find(i => i.name === 'bars.webm').thumb
  const [a, b] = [await thumb(), await thumb()]
  const at = link => new URL(link).searchParams.get('X-Amz-Date')
  check('thumbnail links last ten minutes, and stay the same for a while', new URL(a).searchParams.get('X-Amz-Expires') === '600' && (a === b || at(a) !== at(b)))
}

// Tapping one opens it, with when and who, and steps to the ones either side, photo or video.
async function viewer(page) {
  const today = new Date().toLocaleString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', year: 'numeric' })
  const photo = () => page.evaluate(() => {
    const d = document.getElementById('photos')
    return d.open ? { words: d.innerText, src: d.querySelector('img')?.src ?? '', shown: d.querySelector('img')?.naturalWidth > 0 } : null
  })
  await tap(page, 'portrait.png')
  await until('a photo opens from its original, saying when and who', async () => {
    const p = await photo()
    return p?.shown && p.src.includes('/vault/originals/') && p.words.includes('portrait.png') && p.words.includes(`${today} · Added by Ana`) && p.words.includes('Share')
  })
  await page.locator('#photos').getByRole('button', { name: 'Previous' }).click()
  await until('the one before is a video, in the player', async () => !(await photo()) && (await page.locator('#film').innerText()).includes('bars.webm'))
  check('which says when and who too', (await page.locator('#film').innerText()).includes('Added by Ana'))
  await page.locator('#film').getByRole('button', { name: 'Next', exact: true }).click()
  await until('and back to the photo', async () => !(await page.locator('#film').count()) && (await photo())?.words.includes('portrait.png'))
  await page.keyboard.press('ArrowRight')
  await until('the arrow keys step too', async () => (await photo())?.words.includes('hill.jpg'))
  await page.keyboard.press('Escape')
  await until('closed, the timeline is as it was', async () => !(await photo()) && await has(page, 'bars.webm', 'portrait.png')())
}

// Choosing a part to loop, then moving either end while it goes round: by half a second, a tenth, dragging, or the keys.
async function loopEditing(page, film, said) {
  const press = name => page.locator('#film').getByRole('button', { name, exact: true }).click()
  const span = () => page.locator('#film .span').innerText()
  await film('v.pause() ?? (v.currentTime = 6)')
  await press('Loop from here')
  await until('waits for where it ends', async () => (await said()).includes('Loop from 0:06'))
  await film('v.currentTime = 7.2')
  await press('To here')
  await until('the part, its ends and how long, going round at once', async () => await span() === '0:06 – 0:07.2 · 1.2 s' && await film('!v.paused && v.currentTime >= 5.9 && v.currentTime < 7.5'))
  await press('Start a tenth of a second later')
  await until('a tenth of a second at a time', async () => (await span()).startsWith('0:06.1 – 0:07.2'))
  const box = await page.locator('#film .range').boundingBox(), end = await page.locator('#film .range .to').boundingBox()
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, end.y + end.height / 2, { steps: 4 })
  await page.mouse.up()
  await until('dragging the end, and hearing up to it', async () => await span() === '0:06.1 – 0:10 · 3.9 s' && await film('v.currentTime >= 7.9 && v.currentTime < 10.2'))
  await page.locator('#film .range .to').press('ArrowLeft')
  await until('and the keys move it too', async () => (await span()).includes('– 0:09.9'))
  for (let i = 0; i < 10; i++) await press('End half a second earlier')
  await until('never shorter than half a second', async () => await span() === '0:06.1 – 0:06.6 · 0.5 s')
  await press('Stop looping')
  await film('v.currentTime = 6.5')
  await until('stopped, it plays on past the end', () => film('!v.paused && v.currentTime > 7'))
  check('keeping the part', (await span()).startsWith('0:06.1'))
  await press('Loop again')
  await until('and goes round again from its start', () => film('v.currentTime >= 6 && v.currentTime < 6.8'))
  await press('Clear')
  await until('Clear forgets it', async () => (await said()).includes('Loop from here') && !(await page.locator('#film .span').count()))
}

// A part chosen in the player is kept as a clip of its own: asked for once, however often it's asked.
async function saveClip(page, api, film, id) {
  const press = name => page.locator('#film').getByRole('button', { name, exact: true }).click()
  await film('v.pause() ?? (v.currentTime = 6)')
  await press('Loop from here')
  await film('v.currentTime = 7.2')
  await press('To here')
  await press('Save as new clip')
  await until('it says what will be kept, and that the original stays', async () => (await page.locator('#form').innerText()).includes('0:06 – 0:07.2 · 1.2 s of bars.webm') &&
    (await page.locator('#form').innerText()).includes('original stays'))
  await page.locator('#form input').first().fill('The jump')
  await page.click('#form [value=ok]')
  const clip = () => sql(`SELECT id, start_ms, end_ms, name, made_by, state FROM vault.clips WHERE source_id = '${id}'`)
  await until('asked for, to be cut', async () => clip().endsWith('|6000|7200|The jump|ana@example.com|waiting'))
  await until('and it says so', async () => (await page.innerText('#news')).includes('Making the clip'))
  const [clipId] = clip().split('|'), path = `/api/vault/items/${id}/clips`
  const again = await api(page, 'POST', path, { from: 6, to: 7.2 })
  check('asking again is the same clip', again.status === 200 && again.body.id === clipId && sql('SELECT count(*) FROM vault.clips') === '1', again)
  check('half a second at least, within the video, and only of a video', (await api(page, 'POST', path, { from: 6, to: 6.2 })).status === 400 &&
    (await api(page, 'POST', path, { from: 19, to: 25 })).status === 400 && (await api(page, 'POST', `/api/vault/items/${id.slice(0, -1)}0/clips`, { from: 0, to: 1 })).status === 404)
  sql(`UPDATE vault.clips SET state = 'failed', note = 'no', tries = 3 WHERE id = '${clipId}'`)
  check('asking again for one that failed tries it again', (await api(page, 'POST', path, { from: 6, to: 7.2 })).body.state === 'waiting' && sql(`SELECT tries || note FROM vault.clips WHERE id = '${clipId}'`) === '0')
  const listed = (await api(page, 'GET', '/api/vault')).body.clips
  check('listed while it is made, with its name', listed.length === 1 && listed[0].name === 'The jump' && listed[0].state === 'waiting', listed)
  await until('and shown above the timeline', has(page, 'Making clip', 'The jump'))
  await press('Clear')
  check('cancelling one not started forgets it', (await api(page, 'DELETE', `/api/vault/clips/${clipId}`)).status === 204 && !(await api(page, 'GET', '/api/vault')).body.clips.length)
}

// A link shows one item to anyone who has it, signed in or not, and nothing else: until it runs out, someone stops
// sharing it, or the item is deleted. Only the token's hash is kept.
async function sharing(page, api) {
  const { id } = (await api(page, 'GET', '/api/vault')).body.items.find(i => i.name === 'bars.webm')
  const made = page.waitForResponse(r => r.url().endsWith(`/items/${id}/links`))
  await tap(page, 'bars.webm')
  await page.locator('#film').getByRole('button', { name: 'Share', exact: true }).click()
  const { link, until: ends } = await (await made).json()
  const token = new URL(link).pathname.split('/')[2]
  check('a link for a week, holding a token of 32 random bytes', link.startsWith(`${ORIGIN}/s/`) && token.length === 43 && Math.abs(Date.parse(ends) - Date.now() - 7 * 864e5) < 60e3, link)
  check('kept only as its hash', sql(`SELECT count(*) FROM vault.links WHERE token_hash = '${sha(token).toString('hex')}' AND made_by = 'ana@example.com'`) === '1' &&
    sql(`SELECT count(*) FROM vault.links WHERE token_hash LIKE '%${token}%'`) === '0')
  await until('it says who can see it, and until when', async () => (await page.innerText('#news')).includes('Anyone with the link can see bars.webm until'))
  // This browser may not copy, so it shows the link to copy instead.
  check('passing the link on', await page.locator('#form input').inputValue() === link)
  await page.click('#form [value=ok]')

  const anyone = await (await page.context().browser().newContext()).newPage()
  const open = async () => (await anyone.goto(link)).status()
  check('someone not signed in opens it', await open() === 200)
  await until('and the video plays from the bucket', () => anyone.evaluate(() => document.querySelector('video')?.readyState > 0))
  const words = await anyone.innerText('body')
  check('with a download, and nothing else of the vault', words.trim() === 'Download' && !(await anyone.content()).includes('ana@'), words)
  const file = async q => (await anyone.request.get(`${link}/file${q}`, { maxRedirects: 0 })).headers().location ?? ''
  const plain = await file(''), saved = await file('?download=1')
  check('its file a bucket link for five minutes', plain.includes(`/vault/originals/${id}?`) && plain.includes('X-Amz-Expires=300') && !plain.includes('disposition'), plain)
  check('saved as its name when downloaded', saved.includes('response-content-disposition=attachment%3B%20filename%3D%22bars.webm%22'), saved)

  await page.locator('#film').getByRole('button', { name: 'Close' }).click()
  await tap(page, 'Shared links')
  await until('shared links lists it, who shared it and until when', has(page, 'Shared links', 'bars.webm', 'Shared by Ana', 'Until'))
  await tap(page, 'Stop sharing')
  await until('stopping it says so', async () => (await page.innerText('#news')).includes('Stopped sharing') && await has(page, 'Nothing is shared')())
  check('and the link stops', await open() === 404 && (await anyone.innerText('body')).includes('This link has expired'))
  await tap(page, 'Back to the vault')
  await until('back to the timeline', has(page, 'bars.webm', 'Lock'))

  const another = async () => new URL((await api(page, 'POST', `/api/vault/items/${id}/links`)).body.link).pathname.split('/')[2]
  const later = await another()
  sql(`UPDATE vault.links SET expires_at = now() - interval '1 second' WHERE token_hash = '${sha(later).toString('hex')}'`)
  check('a link that ran out stops', (await anyone.goto(`${ORIGIN}/s/${later}`)).status() === 404)
  const gone = await another()
  sql(`UPDATE vault.items SET deleted_at = now() WHERE id = '${id}'`)
  check('and one whose item was deleted', (await anyone.goto(`${ORIGIN}/s/${gone}`)).status() === 404 && (await anyone.request.get(`${ORIGIN}/s/${gone}/file`, { maxRedirects: 0 })).status() === 404)
  sql(`UPDATE vault.items SET deleted_at = NULL WHERE id = '${id}'`)
  check('nor can it be shared', (await api(page, 'POST', `/api/vault/items/00000000-0000-4000-8000-000000000000/links`)).status === 404)
  check('no token or link is logged', ![token, later, gone].some(t => serverLog().includes(t)))
  let refused = 0
  for (let i = 0; i < 130 && !refused; i++) if ((await anyone.request.get(`${ORIGIN}/s/${b64(crypto.randomBytes(32))}`)).status() === 429) refused = i
  check('guessing at links is soon refused', refused > 0 && refused <= 120, refused)
  await anyone.context().close()
  sql('DELETE FROM vault.links')
}

// Deleting puts it in the trash, whose links stop for good, and Restore puts it back. After 30 days it goes for good,
// files and all, when the vault is next opened; a clip cut from it stays.
async function trash(page, api) {
  const { id } = (await api(page, 'GET', '/api/vault')).body.items.find(i => i.name === 'portrait.png')
  const link = new URL((await api(page, 'POST', `/api/vault/items/${id}/links`)).body.link).pathname.split('/')[2]
  await tap(page, 'portrait.png')
  await page.locator('#photos').getByRole('button', { name: 'Delete' }).click()
  await until('deleting it says it can be restored', async () => (await page.innerText('#news')).includes('Moved to the trash'))
  await until('and it leaves the timeline', async () => !(await page.locator('#photos').evaluate(d => d.open)) && !(await tree(page)).includes('portrait.png'))
  check('who deleted it is kept, and its link stopped', sql(`SELECT deleted_by FROM vault.items WHERE id = '${id}'`) === 'ana@example.com' &&
    sql(`SELECT revoked_at IS NOT NULL FROM vault.links WHERE token_hash = '${sha(link).toString('hex')}'`) === 't')
  check('nor can it be deleted twice', (await api(page, 'DELETE', `/api/vault/items/${id}`)).status === 404)
  await tap(page, 'Trash')
  await until('the trash lists it, who deleted it and when it goes', has(page, 'Trash', 'portrait.png', 'Deleted by Ana', 'Gone for good after'))
  await tap(page, 'Restore')
  await until('restoring it says so', async () => (await page.innerText('#news')).includes('Restored') && await has(page, 'The trash is empty')())
  await tap(page, 'Back to the vault')
  await until('and it is back where it was', has(page, 'portrait.png', 'bars.webm'))
  check('with its old link still stopped', sql(`SELECT revoked_at IS NOT NULL FROM vault.links WHERE token_hash = '${sha(link).toString('hex')}'`) === 't')
  check('only what is in the trash can be restored', (await api(page, 'POST', `/api/vault/items/${id}/restore`)).status === 404)

  const [old, recent, clip] = [7, 8, 9].map(k => `00000000-0000-4000-8000-00000000000${k}`)
  for (const i of [old, recent]) {
    held.set(`local/vault/originals/${i}`, { type: 'video/mp4', bytes: Buffer.from('x') })
    held.set(`local/vault/thumbs/${i}.jpg`, { type: 'image/jpeg', bytes: Buffer.from('x') })
  }
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, name, added_by, has_thumb, deleted_at, deleted_by, clip_of) VALUES
    ('${old}', 'video', 'video/mp4', 1, 'old.mp4', 'ana@example.com', true, now() - interval '31 days', 'ana@example.com', NULL),
    ('${recent}', 'video', 'video/mp4', 1, 'recent.mp4', 'ana@example.com', true, now() - interval '29 days', 'ana@example.com', NULL),
    ('${clip}', 'video', 'video/mp4', 1, 'old 0:01–0:02', 'ana@example.com', false, NULL, NULL, '${old}')`)
  // Emptied at most once an hour, and it was opened a moment ago: a server just started hasn't yet.
  await down()
  await up()
  const listed = (await api(page, 'GET', '/api/vault/trash')).body.items.map(i => i.name)
  check('after 30 days it goes for good, row and files', sql(`SELECT count(*) FROM vault.items WHERE id = '${old}'`) === '0' &&
    !held.has(`local/vault/originals/${old}`) && !held.has(`local/vault/thumbs/${old}.jpg`) && !listed.includes('old.mp4'))
  check('but not before', listed.includes('recent.mp4') && held.has(`local/vault/originals/${recent}`))
  check('and a clip cut from it stays', sql(`SELECT count(*) FROM vault.items WHERE id = '${clip}' AND deleted_at IS NULL`) === '1')
  sql(`DELETE FROM vault.items WHERE id IN ('${recent}', '${clip}'); DELETE FROM vault.links`)
}

// Photos and videos shared to it from another app arrive as the share sheet sends them, a form POSTed to /share-in,
// which the service worker keeps on the device and opens the vault to offer. Once added, they're forgotten.
async function sharedIn(page) {
  const manifest = await (await page.request.get(`${ORIGIN}/app.webmanifest`)).json()
  check('it offers to take photos and videos from the share sheet', manifest.share_target?.action === '/share-in' && manifest.share_target.method === 'POST' &&
    manifest.share_target.params.files[0].name === 'media', manifest.share_target)
  await ready(page)
  await until('the service worker looks after the page', async () => await page.evaluate(() => !!navigator.serviceWorker.controller) || (await page.reload(), false))
  const landed = await page.evaluate(async () => {
    const form = new FormData()
    for (const name of ['shared-1.jpg', 'shared-2.jpg']) form.append('media', new File([crypto.getRandomValues(new Uint8Array(1500))], name, { type: 'image/jpeg' }))
    const r = await fetch('/share-in', { method: 'POST', body: form })
    // Followed to the page, which comes from the device.
    return r.ok && (await r.text()).includes('data-app="vault"')
  })
  check('kept, it opens the vault to add them', landed)
  await page.goto(`${ORIGIN}/?shared=1`)
  await until('offering them by name', async () => (await page.locator('#form').innerText().catch(() => '')).includes('2 photos and videos from the share sheet: shared-1.jpg, shared-2.jpg'))
  await page.click('#form [value=ok]')
  await until('added as originals', has(page, 'shared-1.jpg', 'shared-2.jpg'))
  check('full size', sql("SELECT string_agg(bytes::text, ',') FROM vault.items WHERE name LIKE 'shared-%'") === '1500,1500')
  await page.reload()
  await until('open again', has(page, 'shared-1.jpg', 'Lock'))
  check('and then forgotten', !(await page.locator('#form').evaluate(d => d.open)) && await page.evaluate(() => new Promise(done => {
    const r = indexedDB.open('shared-in', 1)
    r.onsuccess = () => { const g = r.result.transaction('files').objectStore('files').get('in'); g.onsuccess = () => { done(g.result === undefined); r.result.close() } }
  })))
}

// A video is played straight from the bucket through short-lived links, never kept on the device, and asked for again
// when its link runs out. Locking takes it away.
async function playback(page, api) {
  const film = f => page.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)
  const said = () => page.innerText('#film')
  const { id } = (await api(page, 'GET', '/api/vault')).body.items.find(i => i.name === 'bars.webm')
  const path = `/api/vault/items/${id}/file`
  const old = await api(page, 'GET', path)
  const url = new URL(old.body.url)
  check('a link to watch the original, for fifteen minutes', old.status === 200 && old.body.seconds === 900 &&
    url.pathname.endsWith(`/vault/originals/${id}`) && url.searchParams.get('X-Amz-Expires') === '900')
  check('none for an item that is not there', (await api(page, 'GET', '/api/vault/items/00000000-0000-4000-8000-000000000000/file')).status === 404)

  // Every link signed so far runs out, so the first one the player is handed fails. Each after says it lasts 31 s,
  // which the player takes as one second before it should ask again.
  const signed = Date.parse(url.searchParams.get('X-Amz-Date').replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))
  await until('a new second', async () => Math.floor(Date.now() / 1000) * 1000 > signed)
  hold.signedAfter = Math.floor(Date.now() / 1000) * 1000
  let asked = 0, given = 0
  await page.route(`**${path}`, async r => {
    given = Date.now()
    if (++asked === 1) return r.fulfill({ json: { url: old.body.url, seconds: 31 } })
    const answer = await r.fetch()
    r.fulfill({ response: answer, json: { ...await answer.json(), seconds: 31 } })
  })
  const due = () => until('the last link is due to be replaced', async () => Date.now() > given + 1500)
  const ranges = hold.ranges
  await tap(page, 'bars.webm')
  await until('an expired link is replaced, and it plays from the bucket', () => film("v.currentTime > .3 && !v.paused && v.src.startsWith('http')"), LONG)
  check('asking for parts of it', asked === 2 && hold.ranges > ranges, { asked, ranges: hold.ranges })
  const words = await said()
  check('with the same controls, and no part to share', words.includes('Loop from here') && words.includes('½×') && !words.includes('Share this part') && words.includes('Share'))
  const kept = await page.evaluate(() => new Promise(done => {
    const r = indexedDB.open('files', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => { const all = r.result.transaction('files').objectStore('files').getAllKeys(); all.onsuccess = () => { done(all.result.map(String)); r.result.close() } }
  }))
  check('and none of it kept on the device', !kept.some(k => k.includes(id)), kept)
  await loopEditing(page, film, said)
  await saveClip(page, api, film, id)

  await due()
  const before = await film('v.src'), times = asked
  await film('v.pause() ?? (v.currentTime = 12)')
  await until('a link about to run out is replaced where they were', () => film(`v.src !== ${JSON.stringify(before)} && v.readyState > 0 && Math.abs(v.currentTime - 12) < .2 && v.paused`), LONG)
  check('asking once more', asked === times + 1, { asked, times })

  await api(page, 'POST', '/api/vault/lock')
  await due()
  await film('v.currentTime = 4')
  await until('locked, it can get no more of it, and lets go of what it had', async () => (await said()).includes('Unlock to watch this.') && await film("!v.getAttribute('src')"))
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await until('coming back to a locked vault closes it', async () => !(await page.locator('#film').count()) && await has(page, 'Locked', 'Unlock with fingerprint')())
  await page.unroute(`**${path}`)
  hold.signedAfter = 0
  await tap(page, 'Unlock with fingerprint')
  await until('unlocked again', has(page, 'bars.webm', 'Lock'))
}

async function phoneUpload(page, other, api) {
  const bytes = Buffer.concat([fs.readFileSync(path.join(__dirname, 'colour-bars.webm')), Buffer.alloc(9 * 1024 * 1024)])
  const file = { name: 'trip.webm', mimeType: 'video/webm', buffer: bytes }
  const choose = async (label, chosen = file) => {
    await tap(page, label)
    await page.setInputFiles('dialog input[type=file]', chosen)
    await page.click('dialog [value=ok]')
  }
  const attempts = [0, 0, 0]
  let block = true
  hold.part = n => { attempts[n]++; return block && n === 2 }
  hold.loseReply = 1
  await choose('Add')
  await until('a lost first reply still leads to part two', () => attempts[2] === 1)
  check('only accepted bytes count', (await page.innerText('#progress')).includes(`${Math.floor(838860800 / bytes.length)}% saved`))
  await tap(page, 'Pause')
  await until('paused with the file still selected', has(page, 'Resume'))
  await tap(page, 'Resume')
  await until('resumes at the interrupted part', () => attempts[2] === 2)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await until('returning to the app continues automatically', () => attempts[2] === 3)
  await page.context().setOffline(true)
  await until('waiting for a connection', async () => (await page.innerText('#progress')).includes('Offline'))
  await page.context().setOffline(false)
  await until('reconnecting resumes automatically', () => attempts[2] === 4)
  await page.reload()
  await until('reload offers the unfinished file', has(page, 'Resume', file.name))
  const shared = (await api(other, 'GET', '/api/vault')).body
  check('a different member cannot see the unfinished name', !shared.locked && !shared.pending.length)
  const wrong = Buffer.from(bytes)
  wrong[wrong.length - 1]++
  await choose('Resume', { ...file, buffer: wrong })
  await until('different contents with identical name and length are refused', async () => (await page.innerText('#news')).includes('same file'))
  await until('the original can still resume', has(page, file.name, 'Resume'))
  await api(page, 'POST', '/api/vault/lock')
  check('no pending names while locked', !(await api(page, 'GET', '/api/vault')).body.pending.length)
  await choose('Resume')
  await until('expired unlock hides unfinished uploads', has(page, 'Unlock with fingerprint'))
  await tap(page, 'Unlock with fingerprint')
  await until('unlock restores pending files', has(page, 'Resume', file.name))
  block = false
  await choose('Resume')
  await until('the resumed video is listed', async () => {
    const words = await tree(page)
    return words.includes(file.name) && !words.includes('Unfinished upload')
  })
  const item = (await api(page, 'GET', '/api/vault')).body.items.find(i => i.name === file.name)
  check('one first part, exact original and final thumbnail', attempts[1] === 1 && attempts[2] === 5 && item.has_thumb &&
    held.get(`local/vault/originals/${item.id}`).bytes.equals(bytes) && held.has(`local/vault/thumbs/${item.id}.jpg`), attempts)
  block = true
  await choose('Add')
  await until('another transfer has started', () => attempts[2] === 6)
  await tap(page, 'Cancel')
  await until('cancel removes the pending parts', () => !uploads.size)
  hold.part = null
}

async function resumable(page, other, api, mine) {
  const root = '/api/vault/uploads', chunk = 8 * 1024 * 1024
  const first = crypto.randomBytes(chunk), last = Buffer.from('last frame')
  const identity = { fingerprint: sha(Buffer.concat([sha(first), sha(last)])).toString('hex') }
  const file = { ...identity, name: 'long.mov', kind: 'video/quicktime', size: chunk + last.length }
  const start = () => api(page, 'POST', root, file)
  const started = await start()
  check('multipart starts empty', started.status === 200 && started.body.part_size === chunk && !started.body.received.length, started)
  const { id } = started.body, path = `${root}/${id}`, key = `local/vault/originals/${id}`
  const post = (action, data = identity) => api(page, 'POST', `${path}/${action}`, data)
  check('retrying start reuses one upload', (await start()).body.id === id && uploads.size === 1)
  check('private pending list', (await api(other, 'GET', root)).body.length === 0 && (await api(page, 'GET', root)).body[0].id === id)
  for (const action of ['resume', 'parts/1', 'finish']) {
    check(`another member cannot ${action}`, (await api(other, 'POST', `${path}/${action}`, identity)).status === 404)
  }
  check('another member cannot cancel', (await api(other, 'DELETE', path)).status === 404)
  check('a mismatched file cannot resume', (await post('resume', { fingerprint: '0'.repeat(64) })).status === 400)
  check('no extra part', (await post('parts/3')).status === 400)
  const put = async (n, body) => {
    const { size, url } = (await post(`parts/${n}`)).body
    check('ticket covers only this slice', size === body.length && new URL(url).searchParams.get('X-Amz-Expires') === '600')
    check('direct signed PUT', (await fetch(url, { method: 'PUT', body, headers: { 'Content-Type': 'application/octet-stream' } })).ok)
  }
  await put(1, first)
  check('cannot finish early', (await post('finish')).status === 400)
  check('no errors before restart', !serverErrors().length, serverErrors())
  await down()
  await up()
  const cookie = (await page.context().cookies()).find(c => c.name.endsWith('vault-unlock'))
  await page.context().addCookies([{ ...cookie, expires: Math.floor(Date.now() / 1000) - 10 }])
  for (const [method, url] of [['GET', root], ['POST', root], ['DELETE', path], ...['resume', 'parts/2', 'finish'].map(a => ['POST', `${path}/${a}`])]) {
    check(`expired unlock blocks ${method} ${url}`, (await api(page, method, url, method === 'POST' ? file : undefined)).status === 423)
  }
  const ask = (await api(page, 'POST', '/api/vault/unlock/options')).body
  check('unlock again', (await api(page, 'POST', '/api/vault/unlock', mine.prove(ask))).status === 200)
  check('after restart the bucket remembers part one', (await post('resume')).body.received.join() === '1')
  check('another ticket available for the remaining part', (await post('parts/2')).status === 200)
  await put(2, last)
  // Replay the post-S3, pre-commit state after a lost database transaction.
  sql('CREATE TABLE vault.saved AS SELECT * FROM vault.uploads')
  check('finish', (await post('finish')).status === 204)
  sql(`DELETE FROM vault.items WHERE id = '${id}'; INSERT INTO vault.uploads SELECT * FROM vault.saved; DROP TABLE vault.saved`)
  check('a lost commit recovers and finish is idempotent', (await post('finish')).status === 204 && (await post('finish')).status === 204)
  check('one byte-exact original', held.get(key)?.bytes.equals(Buffer.concat([first, last])) && held.get(key).type === file.kind &&
    sql(`SELECT count(*) FROM vault.items WHERE name = 'long.mov' AND kind = 'video'`) === '1' && !uploads.size)
  const cancel = (await start()).body.id
  check('cancel aborts storage', (await api(page, 'DELETE', `${root}/${cancel}`)).status === 204 && !uploads.size)
  await start()
  sql("UPDATE vault.uploads SET touched_at = now() - interval '8 days'")
  check('stale uploads are reclaimed', !(await api(page, 'GET', root)).body.length && !uploads.size)
}

async function originals(page, other, api) {
  const path = '/api/vault/items'
  const photo = { name: 'hill.jpg', mimeType: 'image/jpeg', buffer: crypto.randomBytes(2048) }
  const video = { name: 'river.mov', mimeType: 'video/quicktime', buffer: crypto.randomBytes(3000000) }
  const metadata = { name: photo.name, kind: photo.mimeType, size: photo.buffer.length }
  const ask = changes => api(page, 'POST', path, { ...metadata, ...changes })
  for (const bad of [{ kind: 'text/plain' }, { kind: 'image/' }, { size: 0 }, { size: 4000000001 }]) {
    check(`no ticket for ${JSON.stringify(bad)}`, (await ask(bad)).status === 400)
  }
  check('4 GB is allowed', (await ask({ size: 4000000000 })).status === 200)
  const { id, url, receipt } = (await ask({})).body
  const params = new URL(url).searchParams
  check('ticket signs size and type for ten minutes', params.get('X-Amz-Expires') === '600' &&
    params.get('X-Amz-SignedHeaders') === 'content-length;content-type;host')
  const confirm = (p, changes) => api(p, 'PUT', `${path}/${id}`, { ...metadata, receipt, ...changes })
  check('nothing is added before the bucket has it', (await confirm(page)).status === 400 && sql('SELECT count(*) FROM vault.items') === '0')
  const choose = async files => {
    await tap(page, 'Add')
    await page.setInputFiles('dialog input[type=file][multiple][accept="image/*,video/*"]', files)
    await page.click('dialog [value=ok]')
  }
  hold.slow = 350
  await choose([photo, video])
  if (!process.env.BUCKET_NAME) await until('progress reaches the second original', async () => (await page.innerText('#progress')).includes('2 of 2'))
  await until('both names appear', has(page, photo.name, video.name))
  hold.slow = 0
  check('the reminder follows a successful batch', (await page.innerText('#news')).includes("Added 2. Delete them from your phone's gallery"))
  const list = async (p, query = '') => (await api(p, 'GET', `/api/vault${query}`)).body.items
  const items = await list(other)
  check('another unlocked member sees the latest first', items.length === 2 && items[0].kind === 'video' && items[1].kind === 'photo')
  for (const file of [photo, video]) {
    const item = items.find(i => i.name === file.name)
    check('original metadata', item.mime === file.mimeType && item.bytes === file.buffer.length && item.added_by === 'Ana')
    if (!process.env.BUCKET_NAME) check('original bytes unchanged', held.get(`local/vault/originals/${item.id}`)?.bytes.equals(file.buffer))
  }
  if (!process.env.BUCKET_NAME) {
    held.set(`local/vault/originals/${id}`, { bytes: photo.buffer, type: photo.mimeType })
    check('the confirmation belongs to the ticket owner', (await confirm(other)).status === 400)
    check('the signed size cannot change', (await confirm(page, { size: 1 })).status === 400)
    check('confirming twice saves once', (await confirm(page)).status === 204 && (await confirm(page)).status === 204 && (await list(page)).length === 3)
  }
  await thumbnails(page, other, api, choose, list, items)
  await timeline(page, api)
  await viewer(page)
  if (!process.env.BUCKET_NAME) await playback(page, api)
  if (!process.env.BUCKET_NAME) await sharing(page, api)
  if (!process.env.BUCKET_NAME) await trash(page, api)
  await tap(page, 'Take photo or video')
  await page.setInputFiles('#form input[type=file][capture=environment]:not([multiple])', { ...photo, name: 'camera.jpg' })
  await page.click('#form [value=ok]')
  await until('the camera adds an original the same way', has(page, 'camera.jpg'))
  await sharedIn(page)
  await choose([{ ...photo, name: 'peak.jpg' }, { name: 'skip.txt', mimeType: 'text/plain', buffer: Buffer.from('skip') }])
  await until('a partial batch reports only confirmed files', async () => (await page.innerText('#news')).includes('Added 1 before stopping'))
  await until('the confirmed file remains visible', has(page, 'peak.jpg'))
  sql(`INSERT INTO vault.items (id, kind, mime, bytes, added_by, taken_at)
    SELECT 'old-' || n, 'photo', 'image/jpeg', 1, 'fam@example.com', '2000-01-01' FROM generate_series(1,201) n;
    UPDATE vault.items SET deleted_at = now() WHERE id = 'old-1'`)
  const first = await list(page), rest = await list(page, `?before=${first.at(-1).id}`)
  const ids = new Set([...first, ...rest].map(i => i.id))
  check('pages of 200 cover tied dates exactly once and omit trash', first.length === 200 &&
    ids.size === first.length + rest.length && !ids.has('old-1') && ids.size === Number(sql('SELECT count(*) FROM vault.items WHERE deleted_at IS NULL')))
  await page.reload()
  await until('reopening lists the originals', has(page, 'peak.jpg'))
  await page.mouse.move(200, 400)
  await page.mouse.wheel(0, 50000)
  await until('the first page offers more', has(page, 'More'))
  const second = page.waitForResponse(r => r.url().includes('/api/vault?before='))
  await tap(page, 'More')
  await second
  await page.mouse.wheel(0, 50000)
  await until('the last page extends the first, to the end', async () => {
    const words = await tree(page)
    return !words.includes('More') && words.includes('photo')
  })
  const again = page.waitForResponse(r => r.url().includes('/api/vault?upto='))
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const relisted = await (await again).json()
  check('looking again brings every page loaded, each once', !relisted.more && relisted.items.length === new Set(relisted.items.map(i => i.id)).size &&
    relisted.items.length === Number(sql('SELECT count(*) FROM vault.items WHERE deleted_at IS NULL')))
  await page.mouse.wheel(0, -100000)
  await until('back at the top', has(page, 'Add'))
}

run(async person => {
  const stranger = await person('vault', 'fam@example.com')
  await until('someone not in the group is turned away', () => stranger.url().includes('/ask'))
  check('and so is what they ask for', (await stranger.api('GET', '/api/vault')).status() === 403)
  // Signed in at the auth address as someone who is let in: asking there doesn't send them back to be turned away again, for ever.
  await stranger.goto(`http://auth.localhost:${PORT}/login`)
  await stranger.fill('form[action^="/dev-login"] input', 'ana@example.com')
  await stranger.click('form[action^="/dev-login"] button')
  await stranger.waitForURL(u => !u.pathname.startsWith('/login'))
  // As if a while later: the page sends someone to ask once in a while at most.
  await stranger.addInitScript(() => { if (location.hostname.startsWith('vault.') && !sessionStorage.getItem('cleared')) { sessionStorage.clear(); sessionStorage.setItem('cleared', '1') } })
  await stranger.goto(`${stranger.site}/`)
  const page = async () => stranger.url().includes('auth.') ? await stranger.innerText('body').catch(() => '') : ''
  await until('two people signed in: it says which, once', async () => (await page()).includes('Vault has you signed in as fam@example.com') && (await page()).includes('Sign out of Vault, then sign in as ana@example.com'))
  await nap(1500)
  check('and stays there', stranger.url().includes('/ask?app=vault&who='), stranger.url())

  sql(`DELETE FROM vault.uploads; DELETE FROM vault.items; DELETE FROM vault.passkeys; INSERT INTO auth.grants (email, target, granted_by) VALUES ('fam@example.com', 'group:vault', 'test')`)
  const member = await person('vault', 'fam@example.com')
  await until('a member sees setup before any contents', has(member, 'Vault', 'Locked', 'Set up fingerprint'))
  const api = async (p, method, path, data) => { const r = await p.api(method, path, data); return { status: r.status(), body: await r.json().catch(() => null) } }

  const first = await api(member, 'GET', '/api/vault')
  check('it starts locked, with no fingerprint set up', first.status === 200 && first.body.locked === true && first.body.has_passkey === false, first)
  check('so there is nothing to unlock with yet', (await api(member, 'POST', '/api/vault/unlock/options')).status === 400)

  // Setting one up.
  const mine = phone()
  const made = await api(member, 'POST', '/api/vault/passkeys/options')
  const o = made.body
  check('a first fingerprint needs only signing in', made.status === 200 && o.rp.id === RP && o.pubKeyCredParams[0].alg === -7 && o.authenticatorSelection.userVerification === 'required', made)
  check('and names them by a hash, never their email', o.user.id.length === 43 && !o.user.id.includes('fam'))
  check('one made for another address is refused', (await api(member, 'POST', '/api/vault/passkeys', mine.make(o, 'https://evil.example.com'))).status === 403)
  check('and that used its challenge up', (await api(member, 'POST', '/api/vault/passkeys', mine.make(o))).status === 409)
  const fresh = (await api(member, 'POST', '/api/vault/passkeys/options')).body
  const kept = await api(member, 'POST', '/api/vault/passkeys', mine.make(fresh))
  check('set up, the vault is open', kept.status === 200 && kept.body.locked === false, kept)
  check('with only its key kept', sql(`SELECT owner || ' ' || length(public_key) FROM vault.passkeys`) === 'fam@example.com 65')
  check('and open it stays', (await api(member, 'GET', '/api/vault')).body.locked === false)

  // Locking, and unlocking.
  check('locking', (await member.api('POST', '/api/vault/lock')).status() === 204)
  const shut = (await api(member, 'GET', '/api/vault')).body
  check('locks it', shut.locked === true && shut.has_passkey === true, shut)
  check("and another fingerprint can't be added while it's locked", (await api(member, 'POST', '/api/vault/passkeys/options')).status === 423)
  // The page still offers setup because the API registered the key in the meantime.
  await tap(member, 'Set up fingerprint')
  await until('423 switches the stale setup page to unlock', has(member, 'Locked', 'Unlock with fingerprint'))
  const ask = (await api(member, 'POST', '/api/vault/unlock/options')).body
  check('unlocking asks for that passkey, with a fingerprint', ask.rpId === RP && ask.allowCredentials[0].id === mine.id && ask.userVerification === 'required', ask)
  check('a tap without a fingerprint is refused', (await api(member, 'POST', '/api/vault/unlock', mine.prove(ask, { flags: 0x01 }))).status === 403)
  const again = (await api(member, 'POST', '/api/vault/unlock/options')).body
  const proof = mine.prove(again)
  const opened = await api(member, 'POST', '/api/vault/unlock', proof)
  check('the fingerprint unlocks it', opened.status === 200 && opened.body.locked === false, opened)
  check('noting it was used', sql(`SELECT sign_count || ' ' || (used_at IS NOT NULL) FROM vault.passkeys`) === '2 true')
  check('the same answer twice is no use', (await api(member, 'POST', '/api/vault/unlock', proof)).status === 409)
  const later = (await api(member, 'POST', '/api/vault/unlock/options')).body
  check('nor a copy of the passkey that counts behind it', (await api(member, 'POST', '/api/vault/unlock', mine.prove(later, { again: true }))).status === 403)
  check('nor a passkey that is not theirs', (await api(member, 'POST', '/api/vault/unlock', phone().prove((await api(member, 'POST', '/api/vault/unlock/options')).body))).status === 403)
  check('unlocked, every answer keeps it open another hour', (await member.api('GET', '/api/vault')).headers()['set-cookie']?.includes('vault-unlock='))

  const admin = await person('vault', 'ana@example.com')
  await until('another account starts with setup', has(admin, 'Set up fingerprint'))
  const cdp = await admin.context().newCDPSession(admin)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } })
  await tap(admin, 'Set up fingerprint')
  await until('creating a passkey opens the vault', has(admin, 'Nothing here yet', 'Lock'))
  await tap(admin, 'Lock')
  await until('Lock hides the contents', has(admin, 'Locked', 'Unlock with fingerprint'))
  check('the server agrees it is locked', (await api(admin, 'POST', '/api/vault/passkeys/options')).status === 423)
  check('locked users cannot start or confirm uploads', (await api(admin, 'POST', '/api/vault/items')).status === 423 &&
    (await api(admin, 'PUT', '/api/vault/items/unknown')).status === 423)
  check('both thumbnail routes require unlocking', (await api(admin, 'POST', '/api/vault/thumbs')).status === 423 &&
    (await api(admin, 'PUT', '/api/vault/thumbs/unknown')).status === 423)
  await tap(admin, 'Unlock with fingerprint')
  await until('the same authenticator opens it again', has(admin, 'Nothing here yet', 'Lock'))
  check('unlock reached the server', (await api(admin, 'GET', '/api/vault')).body.locked === false)
  const refreshed = admin.waitForResponse(r => r.url() === `${ORIGIN}/api/vault`)
  check('only a hidden page is blurred', await admin.evaluate(() => {
    const filter = () => getComputedStyle(document.documentElement).filter
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    const hidden = filter()
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
    return hidden.startsWith('blur(') && filter() === 'none'
  }))
  check('coming back leaves it unlocked', !(await (await refreshed).json()).locked)
  await originals(admin, member, api)
  if (!process.env.BUCKET_NAME) {
    await phoneUpload(admin, member, api)
    await resumable(member, admin, api, mine)
  }

  // Another person's unlock is no use to them, even after opening it here.
  const theirs = (await member.context().cookies()).find(c => c.name.endsWith('vault-unlock'))
  await admin.context().addCookies([theirs])
  check("someone else's unlock doesn't open it for them", (await api(admin, 'GET', '/api/vault')).body.locked === true)
  check('no names leak into the locked listing', (await api(admin, 'GET', '/api/vault')).body.items.length === 0)
  await admin.reload()
  await until('reopening checks the cookie before showing contents', has(admin, 'Locked', 'Unlock with fingerprint'))
  check('nothing went wrong', serverErrors().length === 0, serverErrors())
})
