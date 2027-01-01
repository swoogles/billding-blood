// Copies of Vault videos kept on this device, and proof that a file is the one that was saved. Nothing here makes a request:
// a copy is only ever written from bytes the caller already has. A file is ready only when its size and root match the
// reference that finish(root) trusted. IndexedDB holds metadata and handles, never video. Copies live in our own folder of
// origin-private storage; a file the user picked is only ever read, and forgotten on remove, never deleted.
export const PART_BYTES = 8 * 1024 * 1024
const DB = 'local-media', RECORDS = 'records', DIR = 'local-media', WEEK = 7 * 24 * 60 * 60 * 1000

// Why something didn't work: quota, unsupported, permission, exists, unverified, partial, changed or failed.
export class LocalMediaError extends Error {
  constructor(result, cause) { super(result); this.name = 'LocalMediaError'; this.result = result; this.cause = cause }
}

// What this browser offers. Feature checks only: nothing is opened or asked.
export function capabilities() {
  try {
    return {
      open: typeof showOpenFilePicker === 'function',
      save: typeof showSaveFilePicker === 'function',
      opfs: typeof navigator.storage?.getDirectory === 'function',
      input: typeof HTMLInputElement === 'function',
      locks: typeof navigator.locks?.request === 'function',
    }
  } catch {
    return { open: false, save: false, opfs: false, input: false, locks: false }
  }
}

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const sha256 = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
const sliceOf = (file, n, size) => file.slice(n * PART_BYTES, Math.min((n + 1) * PART_BYTES, size))

// As sendParts in web/files.js: a digest per slice, then the digest of those in order. One slice is in memory at a time.
async function measure(file, size) {
  const count = Math.ceil(size / PART_BYTES), hashes = new Uint8Array(count * 32), digests = []
  for (let n = 0; n < count; n++) {
    const raw = await sha256(await sliceOf(file, n, size).arrayBuffer())
    hashes.set(raw, n * 32)
    digests.push(hex(raw))
  }
  return { root: hex(await sha256(hashes)), digests }
}
async function verified(file, rec) {
  return file.size === rec.bytes && (await measure(file, rec.bytes)).root === rec.root
}

const keyOf = d => {
  if (typeof d?.account !== 'string' || typeof d.item !== 'string' || (d.version !== null && typeof d.version !== 'string')) throw new LocalMediaError('failed')
  return JSON.stringify([location.origin, d.account, d.item, d.version])
}
const out = (state, rec, file) => ({ state, done: rec?.done ?? 0, ...(file && { file }) })
const classify = err => err instanceof LocalMediaError ? err
  : new LocalMediaError(err?.name === 'QuotaExceededError' ? 'quota' : err?.name === 'NotAllowedError' ? 'permission' : 'failed', err)
// Runs fn, and says what went wrong in this module's terms.
const stage = async fn => { try { return await fn() } catch (err) { throw classify(err) } }

// IndexedDB: one record per scope. Reopened when the browser clears it or another tab resets it.
let opened = null
const store = () => opened ??= new Promise((done, failed) => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore(RECORDS, { keyPath: 'key' })
  r.onsuccess = () => {
    const db = r.result
    db.onversionchange = db.onclose = () => { db.close(); opened = null }
    done(db)
  }
  r.onerror = () => { opened = null; failed(r.error) }
})
async function ask(mode, what) {
  try {
    const db = await store()
    return await new Promise((done, failed) => {
      const t = db.transaction(RECORDS, mode), r = what(t.objectStore(RECORDS))
      t.oncomplete = () => done(r.result)
      t.onerror = t.onabort = () => failed(t.error ?? new DOMException('aborted', 'AbortError'))
    })
  } catch (err) {
    if (err?.name === 'InvalidStateError') opened = null
    throw classify(err)
  }
}
const load = async k => (await ask('readonly', s => s.get(k))) ?? null
const save = rec => ask('readwrite', s => s.put(rec))
const drop = k => ask('readwrite', s => s.delete(k))
const every = () => ask('readonly', s => s.getAll())

// Our folder in origin-private storage, or null when it isn't there and `create` is off. WebKit has the API but rejects
// getDirectory(), which is reported as unsupported rather than thrown as a crash.
async function folder(create) {
  try {
    return await (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create })
  } catch (err) {
    if (err?.name === 'NotFoundError') return null
    throw new LocalMediaError('unsupported', err)
  }
}
async function copyNamed(name, create) {
  const dir = await folder(create)
  if (!dir) return null
  try {
    return await dir.getFileHandle(name, { create })
  } catch (err) {
    if (err?.name === 'NotFoundError') return null
    throw classify(err)
  }
}
const nameFor = async k => hex(await sha256(new TextEncoder().encode(k))) + '.bin'

// Forgets a scope and deletes its copy when we made one. A file the user picked is only forgotten.
async function discard(k) {
  const rec = await load(k)
  if (rec?.target === 'opfs') {
    const dir = await folder(false)
    try { if (dir) await dir.removeEntry(rec.file) } catch (err) { if (err?.name !== 'NotFoundError') throw classify(err) }
  }
  await drop(k)
}

// Partial copies untouched for a week are swept. A failure here must not stop a resolve, so callers ignore it.
async function sweep() {
  const cutoff = Date.now() - WEEK
  for (const rec of await every()) if (rec.partial && rec.active < cutoff) await discard(rec.key)
}
const sweepQuietly = () => sweep().catch(() => {})

// Room for `need` more bytes by the browser's own estimate. If there's no estimate, there's nothing to say no with.
async function room(need) {
  let e = null
  try { e = await navigator.storage.estimate() } catch {}
  if (typeof e?.quota === 'number' && e.usage + need > e.quota) throw new LocalMediaError('quota')
}

// Asks for read access only when the caller is answering a gesture; otherwise it reports what's there.
async function access(handle, gesture) {
  try {
    if (await handle.queryPermission({ mode: 'read' }) === 'granted') return true
  } catch { return false }
  if (!gesture || !navigator.userActivation?.isActive) return false
  try { return await handle.requestPermission({ mode: 'read' }) === 'granted' } catch { return false }
}
async function sameEntry(a, b) {
  try { return await a.isSameEntry(b) } catch { return false }
}

// The state of a complete record: its file if it can be read and matches, or the state that says why not.
async function readRecord(rec, gesture) {
  let file
  if (rec.target === 'handle') {
    if (!await access(rec.handle, gesture)) return out('permission', rec)
    try { file = await rec.handle.getFile() } catch (err) {
      if (err?.name === 'NotFoundError') return out('missing', rec)
      throw classify(err)
    }
  } else {
    const copy = await copyNamed(rec.file, false)
    if (!copy) { await drop(rec.key); return out('missing') }
    try { file = await copy.getFile() } catch (err) {
      if (err?.name === 'NotFoundError') { await drop(rec.key); return out('missing') }
      throw classify(err)
    }
  }
  return await verified(file, rec) ? out('ready', rec, file) : out('changed', rec)
}

// Where this scope stands for `d`: missing, partial, permission, changed, unverified or ready.
export async function resolve(d) {
  if (d.version === null) return out('unverified')
  const k = keyOf(d)
  await sweepQuietly()
  const rec = await load(k)
  if (!rec) return out('missing')
  if (rec.partial) return out('partial', rec)
  return readRecord(rec, false)
}

// Checks a file the user picked (a File, or a handle from a picker) against the trusted reference. A handle is kept for
// next time only when the copy is the user's own file. Without a trusted reference nothing is verified or kept.
export async function connect(d, fileOrHandle) {
  if (d.version === null) return out('unverified')
  if (!fileOrHandle) throw new LocalMediaError('failed')
  const k = keyOf(d)
  await sweepQuietly()
  const rec = await load(k)
  if (!rec?.root) return out('unverified')
  const picked = typeof fileOrHandle.getFile === 'function'
  if (picked && !await access(fileOrHandle, true)) return out('permission', rec)
  let file
  try { file = picked ? await fileOrHandle.getFile() : fileOrHandle } catch (err) {
    if (err?.name === 'NotFoundError') return out('missing', rec)
    throw classify(err)
  }
  if (!await verified(file, rec)) return out('changed', rec)
  if (picked && rec.target === 'handle') await save({ ...rec, handle: fileOrHandle, active: Date.now() })
  return out('ready', rec, file)
}

// Starts a copy of `d` at `target` ('opfs', or a handle the user picked to save to). A partial copy of the same scope and
// size is continued; a complete one is refused, so a trusted copy is never written over. Write the bytes, commit what's
// durable, checkpoint, then finish with the source's root.
export async function prepare(d, target) {
  if (d.version === null) throw new LocalMediaError('unverified')
  const k = keyOf(d), size = d.bytes
  if (!Number.isSafeInteger(size) || size <= 0) throw new LocalMediaError('failed')
  const copy = target === 'opfs'
  if (!copy && typeof target?.createWritable !== 'function') throw new LocalMediaError('failed')
  await sweepQuietly()
  const prior = await load(k)
  if (prior && !prior.partial) throw new LocalMediaError('exists')
  const resume = !!prior && prior.bytes === size
    && (copy ? prior.target === 'opfs' : prior.target === 'handle' && await sameEntry(prior.handle, target))
  const done = resume ? prior.done : 0
  if (copy) await room(size - done)
  const name = copy ? await nameFor(k) : undefined
  const fh = copy ? await stage(async () => (await folder(true)).getFileHandle(name, { create: true })) : target
  if (!resume) await stage(async () => (await fh.createWritable()).close())
  await save({
    key: k, origin: location.origin, account: d.account, item: d.item, version: d.version, bytes: size,
    target: copy ? 'opfs' : 'handle', file: name, handle: copy ? undefined : target,
    partial: true, done, digests: resume ? prior.digests : [], root: null, active: Date.now(),
  })
  return sinkFor(k, fh, size)
}

function sinkFor(k, fh, size) {
  const touch = async patch => {
    const rec = await load(k)
    if (rec) await save({ ...rec, ...patch, active: Date.now() })
  }
  return {
    // Durable once it resolves: the stream is closed before anything may record these bytes as done.
    async write(offset, bytes) {
      if (!Number.isSafeInteger(offset) || offset < 0 || !(bytes instanceof Uint8Array) || offset + bytes.length > size) throw new LocalMediaError('failed')
      await stage(async () => {
        const w = await fh.createWritable({ keepExistingData: true })
        try {
          await w.seek(offset)
          await w.write(bytes)
          await w.close()
        } catch (err) {
          await w.abort().catch(() => {})
          throw err
        }
      })
      await touch({})
    },
    // Records progress: whole slices, and the last one only when it is the end of the file.
    async commit(done, digests) {
      const whole = done === size || done % PART_BYTES === 0
      if (!Number.isSafeInteger(done) || done < 0 || done > size || !whole || !Array.isArray(digests) || digests.length !== Math.ceil(done / PART_BYTES)) {
        throw new LocalMediaError('failed')
      }
      await touch({ done, digests: [...digests] })
    },
    // Re-reads the copy and keeps only the slices that still match what was recorded. Stops at the first that doesn't.
    async checkpoint() {
      const rec = await load(k)
      if (!rec) throw new LocalMediaError('failed')
      let file = null
      try { file = await fh.getFile() } catch (err) { if (err?.name !== 'NotFoundError') throw classify(err) }
      let keep = 0
      while (file && keep < rec.digests.length && hex(await sha256(await sliceOf(file, keep, size).arrayBuffer())) === rec.digests[keep]) keep++
      const digests = rec.digests.slice(0, keep), done = keep === rec.digests.length ? rec.done : keep * PART_BYTES
      await save({ ...rec, digests, done, active: Date.now() })
      return { done, digests: [...digests] }
    },
    // Trusts `root` only after every byte is present and the copy, read back, matches both it and the recorded digests.
    async finish(root) {
      const rec = await load(k)
      if (!rec?.partial || rec.done !== size || rec.digests.length !== Math.ceil(size / PART_BYTES)) throw new LocalMediaError('partial')
      if (typeof root !== 'string' || !/^[0-9a-f]{64}$/.test(root)) throw new LocalMediaError('failed')
      const file = await stage(() => fh.getFile())
      const back = await measure(file, size)
      if (file.size !== size || back.root !== root || back.digests.some((h, n) => h !== rec.digests[n])) {
        await discard(k)
        return out('changed')
      }
      await touch({ partial: false, root, done: size })
      return out('ready', { ...rec, done: size }, file)
    },
    // Cancels: discards the staged copy. A file the user picked is left as it is.
    async abort() {
      await discard(k)
    },
  }
}

// Forgets `d` and deletes its copy. Never touches a file the user picked or exported.
export async function remove(d) {
  await discard(keyOf(d))
}

// Signs out: forgets everything kept for `account` on this origin, with the same rules as remove.
export async function clearAccount(account) {
  for (const rec of await every()) if (rec.account === account && rec.origin === location.origin) await discard(rec.key)
}
