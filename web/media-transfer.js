// Saves a Vault original into a copy this browser keeps, over the signed links V08 issues, in bounded slices. A slice is
// checked and written before the copy records it, so a save resumes from what is durable: after a pause, an interruption,
// a reload or an expired link it asks only for the slices still missing. A link is renewed from the caller's describe()
// before it runs out and once when the bucket refuses it. Access that is revoked, or an original that changed, stops the
// save and discards what it had. One tab at a time per original (a Web Lock). Nothing here logs a link.
import { PART_BYTES, LocalMediaError, prepare, resolve, rootOfDigests } from './local-media.js'

export const RESULTS = ['ready', 'paused', 'cancelled', 'denied', 'changed', 'quota', 'busy', 'unsupported', 'range-hidden', 'failed']
// A link is renewed this long before its own expiry, so no slice starts on a link that runs out during it.
const RENEW_BEFORE_MS = 15_000
const RETRIES = 2
// How many range reads of a kept save are in flight at once, on the one link. Slices are still written and recorded in order.
export const PARALLEL = 4
// What describe() answers when the person no longer has this original.
const DENIED = [401, 403, 404, 410]

// How many slices an object of `size` bytes has, and where slice `n` lies in it: first and last byte, inclusive. Plain
// Number arithmetic, exact to 2^53, so an offset above 4 GiB is right. No bitwise operators here.
export const slices = size => Math.ceil(size / PART_BYTES)
export function span(n, size) {
  const start = n * PART_BYTES
  return { start, end: Math.min(start + PART_BYTES, size) - 1 }
}
// Whether a Content-Range header says exactly the bytes asked for, of an object of `size` bytes.
export function matchesRange(header, start, end, size) {
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header ?? '')
  if (!m) return false
  const [first, last, total] = m.slice(1).map(Number)
  return [first, last, total].every(Number.isSafeInteger) && first === start && last === end && total === size
}

// A save that ends for a reason the result names. The caller paused or cancelled while a request was in flight: Stop.
class Halt extends Error { constructor(result) { super(result); this.result = result } }
class Stop extends Error {}

const sha256 = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const dropBody = res => res.body?.cancel().catch(() => {})
const expiryOf = d => Number.isFinite(d.seconds) && d.seconds > 0 ? Date.now() + d.seconds * 1000 : Infinity
const valid = d => typeof d?.account === 'string' && typeof d.item === 'string' && typeof d.version === 'string'
  && Number.isSafeInteger(d.bytes) && d.bytes > 0 && typeof d.url === 'string'
// What a failure means as a result: the module's own when it has one, and failed otherwise.
const outcome = err => {
  if (err instanceof Halt) return err.result
  if (err instanceof LocalMediaError && RESULTS.includes(err.result)) return err.result
  if (err?.name === 'QuotaExceededError') return 'quota'
  return 'failed'
}

// Saves `d` (a save descriptor: account, item, version, bytes, url, seconds) to `target`. 'opfs' is a copy this browser
// keeps and resumes. A file the person picked (anything with createWritable) can't keep partial bytes, so it runs to the
// end without resuming: its writer leaves the file as it was until the save is whole. `renew()` returns a fresh descriptor
// for the same original. `progress(done, total)` is awaited after each durable slice. `saved({ bytes, seconds, slices,
// resumed })` hears a kept save that is whole: what it moved in this session, and whether it began from a checkpoint.
// Returns { result, pause, cancel }: `result` resolves to one of RESULTS. Call again to resume.
export function transfer(d, target, renew, progress, { prepare: open = prepare, retries = RETRIES, saved } = {}) {
  const ctl = { paused: false, cancelled: false, resumable: target === 'opfs', controller: new AbortController(), saved }
  const result = locked(d, target, renew, progress, ctl, open, retries)
  return {
    result,
    // Keeps what's durable. A picked file has nothing to keep, so pause does nothing there.
    pause() { if (ctl.resumable) { ctl.paused = true; ctl.controller.abort() } },
    cancel() { ctl.cancelled = true; ctl.controller.abort() },
  }
}

async function locked(d, target, renew, progress, ctl, open, retries) {
  if (d?.version === null) return 'unsupported'
  if (!valid(d)) return 'failed'
  if (typeof navigator.locks?.request !== 'function') return 'unsupported'
  const name = JSON.stringify(['vault-media', d.account, d.item, d.version])
  return navigator.locks.request(name, { ifAvailable: true }, async lock => {
    if (!lock) return 'busy'
    try {
      return target === 'opfs'
        ? await copyKept(d, renew, progress, ctl, open, retries)
        : await copyPicked(d, target, renew, progress, ctl, retries)
    } catch (err) {
      return outcome(err)
    }
  })
}

// A renewal keeps the same original, and its own expiry. Denial is the describe() refusing; anything else is a failure to
// renew, which stops the save with what's durable.
async function renewed(link, d0) {
  let fresh
  try { fresh = await link.renew() } catch (err) {
    throw new Halt(DENIED.includes(err?.status) ? 'denied' : 'failed')
  }
  if (!fresh || fresh.account !== d0.account || fresh.item !== d0.item || fresh.version !== d0.version
    || fresh.bytes !== d0.bytes || typeof fresh.url !== 'string') throw new Halt('changed')
  link.d = fresh
  link.expires = expiryOf(fresh)
}

// One renewal at a time for the whole save: a reader that needs a fresh link waits for the one in flight, not its own. A 403
// names the link it came back on (`stale`), so a refusal on a link that has been replaced since is not renewed again.
function renewing(link, d0, stale) {
  if (stale !== undefined && link.d.url !== stale) return Promise.resolve()
  return link.pending ??= renewed(link, d0).finally(() => { link.pending = null })
}

// The body of a 206 that should hold exactly `want` bytes, read into one buffer. Fewer is an interruption, which is retried;
// more is not what was asked for, and is refused without being appended.
async function readExactly(res, want) {
  const length = res.headers.get('Content-Length')
  if (length !== null && Number(length) !== want) { await dropBody(res); throw new Halt('changed') }
  const reader = res.body?.getReader()
  if (!reader) throw new Error('no body')
  const bytes = new Uint8Array(want)
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (got + value.length > want) { await reader.cancel().catch(() => {}); throw new Halt('changed') }
    bytes.set(value, got)
    got += value.length
  }
  if (got !== want) throw new Error('short body')
  return bytes
}

// The bytes of slice `n`, from the link in use. Renews it first when it's due, and once when the bucket refuses it. Only a
// 206 whose Content-Range is exactly the slice, of the same total, is taken. Anything else stops the save as changed.
// Interruptions are retried up to `retries` times.
async function sliceBytes(link, d0, n, retries, ctl) {
  const { start, end } = span(n, d0.bytes), want = end - start + 1
  let interrupted = 0, refused = false
  for (;;) {
    if (ctl.controller.signal.aborted) throw new Stop()
    if (Date.now() + RENEW_BEFORE_MS >= link.expires) await renewing(link, d0)
    const url = link.d.url
    try {
      const res = await fetch(url, {
        headers: { Range: `bytes=${start}-${end}` }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', signal: ctl.controller.signal,
      })
      if (res.status === 403 && !refused) { refused = true; await dropBody(res); await renewing(link, d0, url); continue }
      if (res.status === 404 || res.status === 410) { await dropBody(res); throw new Halt('denied') }
      if (res.status === 200 || res.status === 416) { await dropBody(res); throw new Halt('changed') }
      if (res.status !== 206) { await dropBody(res); throw new Error(`status ${res.status}`) }
      const header = res.headers.get('Content-Range')
      // Without a readable Content-Range the bytes can't be checked, so managed range saves don't run at all.
      if (header === null) { await dropBody(res); throw new Halt('range-hidden') }
      if (!matchesRange(header, start, end, d0.bytes)) { await dropBody(res); throw new Halt('changed') }
      return await readExactly(res, want)
    } catch (err) {
      if (err instanceof Halt || err instanceof Stop) throw err
      if (ctl.controller.signal.aborted) throw new Stop()
      if (++interrupted > retries) throw new Halt('failed')
    }
  }
}

// A copy this browser keeps. Up to PARALLEL slices are read at once on the one link, each checked as it arrives. They are
// written and recorded strictly in order, so the copy recorded is always a whole prefix, and a stop keeps what's durable.
// Denied, changed and cancelled saves discard the copy. The first real failure is the save's answer: it stops every read
// still in flight, and those reads end as stops.
async function copyKept(d, renew, progress, ctl, open, retries) {
  let sink
  try { sink = await open(d, 'opfs') } catch (err) {
    if (err instanceof LocalMediaError && err.result === 'exists') {
      // A complete copy is already kept: it's ready only if it still verifies.
      const { state } = await resolve(d)
      return state === 'ready' ? 'ready' : state === 'changed' ? 'changed' : 'failed'
    }
    throw err
  }
  const link = { d, renew, expires: expiryOf(d) }
  const reads = new Map()
  const began = performance.now()
  let committed = false, failure = null, next = 0
  const read = n => {
    const pending = sliceBytes(link, d, n, retries, ctl).catch(err => {
      // The first real failure is the answer, even when another read has already stopped the rest: only the person's own
      // pause or cancel is not a failure.
      if (!failure && !(err instanceof Stop) && !ctl.paused && !ctl.cancelled) failure = err
      ctl.controller.abort()
      throw err
    })
    // Read in order below, so a failure of a later read is handled where it's reached, not as an unhandled rejection.
    pending.catch(() => {})
    reads.set(n, pending)
  }
  try {
    let { done, digests } = await sink.checkpoint()
    committed = done > 0
    const from = done, count = slices(d.bytes), first = digests.length
    next = first
    // Starts reads up to PARALLEL slices ahead of slice `n`, the one being written: at most PARALLEL are in flight.
    const ahead = n => { while (next < count && next < n + PARALLEL) read(next++) }
    ahead(first)
    for (let n = first; n < count; n++) {
      const bytes = await reads.get(n)
      reads.delete(n)
      ahead(n + 1)
      if (ctl.controller.signal.aborted) throw new Stop()
      const { start, end } = span(n, d.bytes)
      await sink.write(start, bytes)
      digests = [...digests, hex(await sha256(bytes))]
      done = end + 1
      await sink.commit(done, digests)
      committed = true
      await progress?.(done, d.bytes)
    }
    // Every read may have been sent on a link that was still good, and finished after the original was taken away. One renewal
    // before the copy is kept confirms it is still ours: a refusal stops the save as it would have on the next slice.
    await renewing(link, d)
    const { state } = await sink.finish(await rootOfDigests(digests))
    if (state !== 'ready') return 'changed'
    ctl.saved?.({ bytes: d.bytes - from, seconds: (performance.now() - began) / 1000, slices: count - first, resumed: from > 0 })
    return 'ready'
  } catch (err) {
    ctl.controller.abort()
    const cause = failure ?? err
    if (cause instanceof Stop) {
      if (ctl.cancelled) { await sink.abort().catch(() => {}); return 'cancelled' }
      return 'paused'
    }
    const why = outcome(cause)
    // An empty record would misleadingly offer Remove. Keep verified progress for a later retry.
    if (why === 'denied' || why === 'changed' || (why === 'range-hidden' && !committed)) await sink.abort().catch(() => {})
    return why
  }
}

// A file the person picked. Its writer keeps the file as it was until the save is whole, so a save that fails or is
// cancelled leaves the file untouched; no progress is kept, so it runs to the end and pause does nothing.
async function copyPicked(d, target, renew, progress, ctl, retries) {
  const link = { d, renew, expires: expiryOf(d) }
  const writer = await target.createWritable()
  try {
    for (let n = 0; n < slices(d.bytes); n++) {
      await writer.write(await sliceBytes(link, d, n, retries, ctl))
    }
    await writer.close()
    await progress?.(d.bytes, d.bytes)
    return 'ready'
  } catch (err) {
    await writer.abort().catch(() => {})
    return err instanceof Stop ? 'cancelled' : outcome(err)
  }
}
