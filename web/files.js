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
  let kept = true
  try {
    // Asks that it not be cleared to make room. Not every browser has it, and it may say no.
    navigator.storage?.persist?.().catch(() => {})
    const bytes = await blob.arrayBuffer() // Safari can't always keep a Blob
    await ask('readwrite', files => files.put({ version, type, bytes }, key))
  } catch (err) { kept = false; trouble('file-keep', key, err) }
  return { status: 200, blob, kept }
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
  const last = await piece(to, file.name, { method: 'POST', body: JSON.stringify({ ...about, name: file.name, kind: file.type, size: file.size }), headers: { 'content-type': 'application/json' } }, ending)
  return { status: last.status, body: last.bytes ? new TextDecoder().decode(last.bytes) : last.why ?? '' }
}
