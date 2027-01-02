// Large files kept whole on the device, such as a song: what localStorage has no room for. They're fetched a piece at a
// time, so a bad signal loses only the piece it was on, and the server never holds more than one.
const TRIES = 4, GIVE_UP = 30_000

let opening = null
function store() {
  return opening ??= new Promise((done, failed) => {
    const r = indexedDB.open('files', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => { done(r.result); keepAsked() }
    r.onerror = () => { opening = null; failed(r.error) }
  })
}
// Asks that what's kept not be cleared to make room. Not every browser has it, and it may say
// no: Chrome says yes to a site used often, so it's asked again on each visit until it does.
function keepAsked() {
  navigator.storage?.persisted?.().then(yes => yes || navigator.storage.persist()).catch(() => {})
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

// Fetches a file (as dance_ui/sound.blood's Track says) and keeps it, saying how many percent there is so far. Gives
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
    keepAsked()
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
const put = (url, file, kind, soFar, stop) => patient(x => { x.open('PUT', url); x.setRequestHeader('content-type', kind); return x.upload }, file, soFar, stop).then(x => x.status)
const take = (path, soFar, stop) => patient(x => { x.open('GET', path); x.responseType = 'arraybuffer'; return x }, null, soFar, stop)
  .then(x => ({ status: x.status, bytes: x.response, type: x.getResponseHeader('content-type') ?? '' }))
function patient(open, body, soFar, stop) {
  return new Promise(done => {
    const x = new XMLHttpRequest()
    let alarm
    const wait = () => { clearTimeout(alarm); alarm = setTimeout(() => x.abort(), STALLED) }
    open(x).onprogress = e => { wait(); if (e.total) soFar(Math.floor(100 * e.loaded / e.total)) }
    const abort = () => x.abort()
    x.onloadend = () => { clearTimeout(alarm); stop?.removeEventListener('abort', abort); done(x) }
    stop?.addEventListener('abort', abort)
    wait()
    x.send(body)
  })
}

// Hash one slice at a time. Only the 32-byte digests accumulate, even for a multi-GB video.
export const PART_BYTES = 8 * 1024 * 1024
// How many parts are in flight at once. Each is counted only once its bucket PUT has answered 2xx.
export const PARALLEL = 4
// Links for parts come in batches of up to LINK_BATCH (server/vault_uploads.blood). A link the server signed lasts LINK_LIFE, and
// one with under LINK_LEFT left is asked for again before it's used.
export const LINK_BATCH = 64, LINK_LEFT = 60_000, LINK_LIFE = 600_000
// A finish lists the parts (a page of 1,000 each, for 20 GB three) and completes the object: up to about 180 s on the
// server (multipart.blood), so the device waits longer than that. Shorter, and it would retry while the server still works.
export const FINISH_MS = 240_000
let control
export function controlUpload(action) { control?.(action) }

export async function sendParts(root, file, resume, show, state) {
  const count = Math.ceil(file.size / PART_BYTES)
  const slice = n => file.slice((n - 1) * PART_BYTES, n * PART_BYTES)
  let id = resume, paused = false, cancelled = false, wake, passOver = false, finishing = false
  let percent = 0, failures = 0, retryOnReturn = false
  // The PUTs in flight, each with its own controller, so an interruption or a failure can abort every one.
  const sending = new Set()
  // What this session took, sent with begin, resume and finish so the server can log where the time goes (server/vault_upload_stats.blood).
  // Waits for the user (paused, offline) are left out; the check and the parts are measured as they happen. With PARALLEL parts going,
  // put_ms is the wall-clock time at least one PUT was in flight, and ticket_ms the time a ticket was out with no PUT in flight: the
  // time the tickets held sending up. `clock` counts it as it goes.
  const timing = { checked_ms: 0, ticket_ms: 0, put_ms: 0, parts: 0 }
  let putting = 0, asking = 0, clocked = performance.now()
  const clock = change => {
    const now = performance.now()
    if (putting) timing.put_ms += now - clocked
    else if (asking) timing.ticket_ms += now - clocked
    clocked = now
    change?.()
  }
  const checked = () => Math.round(timing.checked_ms)
  const timed = () => {
    clock()
    return { checked_ms: checked(), ticket_ms: Math.round(timing.ticket_ms), put_ms: Math.round(timing.put_ms), parts: timing.parts }
  }
  const wait = ms => new Promise(resolve => {
    const timer = ms && setTimeout(resolve, ms)
    wake = () => { clearTimeout(timer); resolve() }
  })
  // Ends the pass in progress: every PUT in flight is aborted and no more start. The loop then asks /resume, as after any interruption.
  const interrupt = () => { passOver = true; for (const part of sending) part.abort(); wake?.() }
  const back = () => {
    if (document.hidden) return
    if (retryOnReturn) control('resume')
    else if (!paused) interrupt()
  }
  control = action => {
    if (finishing || cancelled) return
    retryOnReturn = false
    failures = 0
    cancelled = action === 'cancel'
    paused = action === 'pause'
    state(cancelled ? '' : paused ? 'paused' : 'sending')
    interrupt()
  }
  const request = async (path, data, method = 'POST', ms = 30000) => {
    const response = await fetch(root + path, { method, ...data && asJson(data), signal: AbortSignal.timeout(ms) })
    if (!response.ok) throw { status: response.status, body: await response.text() }
    if (response.status !== 204) return response.json()
  }
  const stop = async () => {
    if (id) await request(`/${id}`, null, 'DELETE')
    return { status: 409, body: 'Upload cancelled.' }
  }
  const ready = async () => {
    while (!cancelled && (paused || !navigator.onLine)) {
      show(paused ? `Paused · ${percent}%` : `Offline · ${percent}% saved`, percent)
      await wait()
    }
    return !cancelled
  }
  const halted = () => passOver || paused || cancelled || !navigator.onLine
  // The links the server signed, as n → { url, until }, and the parts still to send (the pass's missing ones, less those sent).
  // One batch request is in flight at a time: it asks for the next LINK_BATCH wanted parts from the one a lane needs, so the
  // lanes share it, and a video of a few thousand parts asks a few dozen times rather than once a part.
  const links = new Map()
  let batching = null, wanted = new Set()
  const live = n => (links.get(n)?.until ?? 0) - Date.now() >= LINK_LEFT
  const askBatch = (from, identity) => {
    const batch = []
    for (let n = from; n <= count && batch.length < LINK_BATCH; n++) if (wanted.has(n) && !live(n)) batch.push(n)
    const asked = Date.now()
    return request(`/${id}/parts`, { ...identity, parts: batch }).then(answer => {
      for (const { n, url } of answer.links) links.set(n, { url, until: asked + LINK_LIFE })
    }).finally(() => { batching = null })
  }
  // Part n's link, with time left: asks a batch for it if it has none. The time a lane waits here counts as a ticket out (ticket_ms).
  const linkFor = async (n, identity) => {
    for (let turn = 1; !live(n); turn++) {
      if (turn > 3) throw new Error('No link for the part')
      clock(() => asking++)
      try { batching ??= askBatch(n, identity); await batching } finally { clock(() => asking--) }
    }
    return links.get(n)
  }
  // Sends part n with its link, then counts it. True once the bucket has it, false when the pass was stopped before or while it went.
  // A 403 means the bucket took the link to be out of date: its link is dropped and a new one asked for, once.
  const sendPart = async (n, identity, sent) => {
    for (let turn = 1; ; turn++) {
      const link = await linkFor(n, identity)
      if (halted()) return false
      const part = new AbortController()
      let status
      sending.add(part)
      clock(() => putting++)
      try { status = await put(link.url, slice(n), 'application/octet-stream', () => {}, part.signal) } finally { clock(() => putting--); sending.delete(part) }
      if (status >= 200 && status < 300) { failures = 0; timing.parts++; wanted.delete(n); links.delete(n); sent(n); return true }
      if (part.signal.aborted) return false
      if (status === 403 && turn === 1) { links.delete(n); continue }
      throw new Error('Part interrupted')
    }
  }
  // Sends the parts in `missing`, PARALLEL at a time. A part that fails aborts the others and throws, so the retry below runs once.
  // An interruption just ends the pass, and the loop asks /resume.
  const pass = async (missing, identity, sent) => {
    let next = 0, failed = null
    passOver = false
    const lane = async () => {
      while (next < missing.length && !halted()) {
        try { if (!await sendPart(missing[next++], identity, sent)) return } catch (error) { failed ??= error; interrupt(); return }
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, missing.length) }, lane))
    if (failed) throw failed
  }
  addEventListener('online', back)
  addEventListener('offline', interrupt)
  document.addEventListener('visibilitychange', back)
  state('sending')
  try {
    const hashes = new Uint8Array(count * 32)
    for (let n = 1; n <= count; n++) {
      if (!await ready()) return await stop()
      show(`Checking file… ${n} of ${count}`, 0)
      const began = performance.now()
      hashes.set(new Uint8Array(await crypto.subtle.digest('SHA-256', await slice(n).arrayBuffer())), (n - 1) * 32)
      timing.checked_ms += performance.now() - began
    }
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', hashes))
    const identity = { fingerprint: Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') }
    while (await ready()) {
      try {
        if (!finishing) {
          // Always ask storage after an interruption: the last PUT may have succeeded without a reply.
          const saved = id ? await request(`/${id}/resume`, { ...identity, checked_ms: checked() })
            : await request('', { ...identity, name: file.name, kind: file.type, size: file.size, checked_ms: checked() })
          id = saved.id
          if (saved.complete) break
          if (saved.part_size !== PART_BYTES) throw { status: 400, body: 'Unsupported part size.' }
          const received = new Set(saved.received)
          let bytes = saved.received.reduce((sum, n) => sum + slice(n).size, 0)
          const report = () => {
            percent = Math.floor(bytes * 100 / file.size)
            show(`${percent}% saved`, percent)
          }
          report()
          const missing = []
          for (let n = 1; n <= count; n++) if (!received.has(n)) missing.push(n)
          wanted = new Set(missing)
          await pass(missing, identity, n => { bytes += slice(n).size; report() })
          if (bytes !== file.size || paused || cancelled) continue
          finishing = true
          state('')
        }
        show('Finishing…', 100)
        await request(`/${id}/finish`, { ...identity, timing: timed() }, 'POST', FINISH_MS)
        break
      } catch (error) {
        if (error.status >= 400 && error.status < 500) return error
        if (paused || cancelled || !navigator.onLine) continue
        if (++failures > 3) {
          if (finishing) return { status: 502, body: 'Couldn’t confirm the upload. Check Vault before trying again.' }
          retryOnReturn = true
          paused = true
          state('paused')
        } else {
          show(`Retrying… ${percent}% saved`, percent)
          await wait(Math.min(failures, 5) * 1000)
        }
      }
    }
    if (cancelled) return await stop()
    return { status: 204, body: '', id }
  } catch (error) {
    return error.status ? error : { status: 502, body: 'Couldn’t continue. Reopen and choose the same file.' }
  } finally {
    control = undefined
    removeEventListener('online', back)
    removeEventListener('offline', interrupt)
    document.removeEventListener('visibilitychange', back)
    state('')
  }
}
