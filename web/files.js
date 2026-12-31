// Large files kept whole on the device, such as a song: what localStorage has no room for. They're fetched a piece at a
// time, so a bad signal loses only the piece it was on, and the server never holds more than one.
const TRIES = 4, GIVE_UP = 30_000

let opening = null
function store() {
  return opening ??= new Promise((done, failed) => {
    const r = indexedDB.open('files', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => done(r.result)
    r.onerror = () => { opening = null; failed(r.error) }
  })
}
async function ask(mode, what) {
  const db = await store()
  return new Promise((done, failed) => {
    const t = db.transaction('files', mode), r = what(t.objectStore('files'))
    t.oncomplete = () => done(r.result)
    t.onerror = t.onabort = () => failed(t.error)
  })
}
const trouble = (stage, key, err) => console.error(JSON.stringify({ stage, key, detail: String(err) }))

// What's kept as `key`, as { version, blob }, or null.
export async function keptFile(key) {
  try {
    const found = await ask('readonly', files => files.get(key))
    return found ? { version: found.version, blob: new Blob([found.bytes], { type: found.type }) } : null
  } catch (err) { trouble('file-read', key, err); return null }
}

// Forgets them all.
export async function forgetFiles() {
  try { await ask('readwrite', files => files.clear()) } catch (err) { trouble('file-forget', '', err) }
}

// Account-scoped snapshots share the file store's sign-out cleanup. Use array
// keys to keep them separate from songs and videos, which use string keys.
export function snapshot(owner, path, body) {
  const key = ['snapshot', owner, path]
  if (body === undefined) return ask('readonly', files => files.get(key))
  return ask('readwrite', files => body === null ? files.delete(key) : files.put(body, key))
}

// Run a synchronous read/modify/write under one IndexedDB transaction. Never
// resolve on request success: quota failures can still abort the commit.
export async function updateRecord(key, change) {
  const db = await store()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    const files = tx.objectStore('files'), read = files.get(key)
    let value, failure
    read.onsuccess = () => {
      try {
        value = change(read.result)
        if (value !== undefined) files.put(value, key)
      } catch (error) { failure = error; tx.abort() }
    }
    tx.oncomplete = () => resolve(value)
    tx.onabort = () => reject(failure ?? tx.error)
  })
}

export function readRecord(key) { return ask('readonly', files => files.get(key)) }
export function recordKeys() { return ask('readonly', files => files.getAllKeys()) }

async function piece(url, key, init = {}, { tries = TRIES, giveUp = GIVE_UP } = {}) {
  for (let turn = 1; ; turn++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(giveUp) })
      if (r.status < 500) return { status: r.status, type: r.headers.get('content-type') ?? '', bytes: r.ok ? await r.arrayBuffer() : null, why: r.ok ? '' : await r.text() }
      if (turn >= tries) return { status: r.status, why: await r.text() }
    } catch (err) {
      trouble('file-fetch', key, err)
      if (turn >= tries || !navigator.onLine) return { status: 0 }
    }
    await new Promise(go => setTimeout(go, turn * 1000))
  }
}

// Fetches a file (as kit/sound.blood's Track says) and keeps it, saying how many percent there is so far. Gives
// { status, blob, kept }: `kept` is false when the device wouldn't.
export async function fetchFile({ key, version, path, size }, soFar) {
  const pieces = []
  let have = 0, type = ''
  while (have < size) {
    const got = await piece(`${path}?version=${encodeURIComponent(version)}&from=${have}`, key)
    if (got.status !== 200) return { status: got.status }
    if (!got.bytes.byteLength) { trouble('file-short', key, `${have} of ${size} bytes`); return { status: 502 } }
    pieces.push(got.bytes)
    have += got.bytes.byteLength
    type = got.type
    soFar(Math.floor(100 * have / size))
  }
  const blob = new Blob(pieces, { type })
  // Safari can't always keep a Blob.
  return { status: 200, blob, kept: await keepFile(key, version, type, await blob.arrayBuffer()) }
}

async function keepFile(key, version, type, bytes) {
  try {
    // Asks that it not be cleared to make room. Not every browser has it, and it may say no.
    navigator.storage?.persist?.().catch(() => {})
    await ask('readwrite', files => files.put({ version, type, bytes }, key))
    return true
  } catch (err) { trouble('file-keep', key, err); return false }
}

// The same for a file that `path` leads to in the bucket, which comes in one go.
export async function fetchWhole({ key, version, path }, soFar, stop) {
  for (let turn = 1; ; turn++) {
    if (stop?.aborted) return { status: 0 }
    const got = await take(path, soFar, stop)
    if (stop?.aborted) return { status: 0 }
    if (got.status === 200) return { status: 200, blob: new Blob([got.bytes], { type: got.type }), kept: await keepFile(key, version, got.type, got.bytes) }
    trouble('file-whole', key, `answered ${got.status}`)
    if (turn >= TRIES || !navigator.onLine || (got.status >= 400 && got.status < 500)) return { status: got.status }
    await new Promise(go => setTimeout(go, turn * 1000))
  }
}

// Sends a file to `path` a piece at a time, as PUTs to <path>/<an id for this one>?from=<where the piece goes>, then a
// POST there with `about`. Sending any of them twice must be harmless; `ending` is how patient to be with the POST, as
// { tries, giveUp }, when that's not so or it's slow. Gives the last answer, as { status, body }.
const PIECE = 1 << 20
export async function sendFile(path, file, about, soFar, ending) {
  const to = `${path}/${crypto.randomUUID?.() ?? `${Date.now()}-${Math.floor(Math.random() * 1e9)}`}`
  for (let at = 0; at < file.size; at += PIECE) {
    soFar(Math.floor(100 * at / file.size))
    const sent = await piece(`${to}?from=${at}`, file.name, { method: 'PUT', body: await file.slice(at, at + PIECE).arrayBuffer(), headers: { 'content-type': 'application/octet-stream' } })
    if (sent.status >= 300 || !sent.status) return { status: sent.status, body: sent.why ?? '' }
  }
  soFar(100)
  return said(await piece(to, file.name, { method: 'POST', ...asJson({ ...about, name: file.name, kind: file.type, size: file.size }) }, ending))
}
const asJson = it => ({ body: JSON.stringify(it), headers: { 'content-type': 'application/json' } })
const said = last => ({ status: last.status, body: last.bytes ? new TextDecoder().decode(last.bytes) : last.why ?? '' })

// Sends a file straight to where it's kept, so the server never carries it. A POST to `path` with `about` gives a Ticket
// (server/bucket.blood), and a PUT to <path>/<its id> says the file is there. Asking either twice must be harmless. Gives the last
// answer, as { status, body }, plus the ticket id on success. `soFar` hears how many percent have gone.
export async function sendStraight(path, file, about = {}, soFar = () => {}) {
  const kind = file.type || 'application/octet-stream'
  const metadata = { ...about, name: file.name ?? '', kind, size: file.size }
  const ticket = said(await piece(path, 'upload', { method: 'POST', ...asJson(metadata) }))
  if (ticket.status !== 200) return ticket
  const { id, url, receipt } = JSON.parse(ticket.body)
  for (let turn = 1; ; turn++) {
    const sent = await put(url, file, kind, soFar)
    if (sent >= 200 && sent < 300) break
    trouble('file-straight', 'upload', `the bucket answered ${sent}`) // never log the file name or link
    if (turn >= TRIES || (sent >= 400 && sent < 500)) return { status: sent ? 502 : 0, body: sent ? "That couldn't be saved. Try again." : '' }
    await new Promise(go => setTimeout(go, turn * 2000))
  }
  if (receipt) metadata.receipt = receipt
  const answer = said(await piece(`${path}/${id}`, 'upload', { method: 'PUT', ...asJson(metadata) }))
  if (answer.status >= 200 && answer.status < 300) answer.id = id
  return answer
}

// Sends or fetches in one go. The status is how the bucket answered, or 0 when it didn't. A big file takes as long as it takes, so this gives up only once no more of
// it goes for a while. `fetch` can't say how much has gone.
const STALLED = 60_000
const put = (url, file, kind, soFar) => patient(x => { x.open('PUT', url); x.setRequestHeader('content-type', kind); return x.upload }, file, soFar).then(x => x.status)
const take = (path, soFar, stop) => patient(x => { x.open('GET', path); x.responseType = 'arraybuffer'; return x }, null, soFar, stop)
  .then(x => ({ status: x.status, bytes: x.response, type: x.getResponseHeader('content-type') ?? '' }))
function patient(open, body, soFar, stop) {
  return new Promise(done => {
    const x = new XMLHttpRequest()
    let alarm
    const wait = () => { clearTimeout(alarm); alarm = setTimeout(() => x.abort(), STALLED) }
    open(x).onprogress = e => { wait(); if (e.total) soFar(Math.floor(100 * e.loaded / e.total)) }
    x.onloadend = () => { clearTimeout(alarm); done(x) }
    stop?.addEventListener('abort', () => x.abort())
    wait()
    x.send(body)
  })
}
