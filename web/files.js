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

async function piece(url, key) {
  for (let turn = 1; ; turn++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(GIVE_UP) })
      if (r.status < 500) return { status: r.status, type: r.headers.get('content-type') ?? '', bytes: r.ok ? await r.arrayBuffer() : null }
      if (turn >= TRIES) return { status: r.status }
    } catch (err) {
      trouble('file-fetch', key, err)
      if (turn >= TRIES || !navigator.onLine) return { status: 0 }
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
