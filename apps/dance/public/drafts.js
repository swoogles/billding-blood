// Local document + history and its pending requests commit together. The
// document and request bodies belong to Blood. Only delivery state lives here.
import { readRecord, recordKeys, updateRecord } from './files.js'

const key = (owner, path) => ['draft', owner, path]
const revision = () => crypto.randomUUID()

export function drafts(account, report) {
  const running = new Map(), timers = new Map()
  let writes = 0
  function status(path, row) {
    if (row && row.owner === account()) report(path, {
      version: row.version, pending: row.queue.length, conflict: row.conflict ?? ''
    })
  }
  async function load(path) {
    const owner = account()
    if (!owner) return
    const row = await readRecord(key(owner, path))
    if (account() === owner) return row
  }
  async function save(path, { owner, version, document, request }) {
    if (!owner || owner !== account()) throw Error('Account changed. Reopen this page.')
    writes++
    try {
      const row = await updateRecord(key(owner, path), old => {
        if (account() !== owner || (old?.version ?? '') !== version || old?.conflict)
          throw Error('Draft changed. Reopen it before editing.')
        const next = revision()
        return { owner, version: next, document, backups: old?.backups ?? [], queue: [...(old?.queue ?? []), { id: next, request }] }
      })
      status(path, row)
      flush(path)
      return row
    } finally { writes-- }
  }
  // Archive and retire the complete pending queue atomically. An older open
  // tab can no longer write against the previous revision.
  async function archive(path, version) {
    const owner = account()
    return updateRecord(key(owner, path), row => {
      if (!owner || account() !== owner || row?.version !== version || !row.conflict)
        throw Error('Reopen to review the current draft.')
      const { backups = [], ...copy } = row
      return { owner, version: revision(), queue: [], backups: [...backups, { ...copy, time: Date.now() }] }
    })
  }
  async function refresh(path, version, document) {
    const owner = account()
    await updateRecord(key(owner, path), row => {
      if (!row || account() !== owner || row.version !== version || row.queue.length) return
      row.document = document
      return row
    })
  }
  function retry(path, delay) {
    clearTimeout(timers.get(path))
    timers.set(path, setTimeout(() => flush(path, Math.min(30000, delay * 2)), delay))
  }
  async function send(path, owner, delay) {
    const at = key(owner, path)
    while (navigator.onLine && owner === account()) {
      const row = await readRecord(at)
      const head = row?.queue[0]
      if (!head || row.conflict || owner !== account()) return
      let response
      try {
        response = await fetch(head.request.path, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: head.request.body, signal: AbortSignal.timeout(15000)
        })
      } catch { return retry(path, delay) }
      const code = response.status
      if (code >= 500 || [401, 408, 429].includes(code)) return retry(path, delay)
      const updated = await updateRecord(at, current => {
        // A second tab may already have acknowledged this exact operation.
        if (current?.queue[0]?.id !== head.id) return
        if (response.ok) current.queue.shift()
        else current.conflict = code === 409 ? 'Changed by another leader' : `Save refused (${code})`
        return current
      })
      status(path, updated)
    }
  }
  function flush(path, delay = 1000) {
    const owner = account()
    if (!owner) return
    clearTimeout(timers.get(path))
    if (running.has(path)) { retry(path, 1000); return }
    const go = () => send(path, owner, delay)
    const job = navigator.locks ? navigator.locks.request(`draft:${path}`, go) : go()
    running.set(path, job)
    job.catch(() => retry(path, delay)).finally(() => running.delete(path))
  }
  async function paths() {
    const owner = account()
    if (!owner) return []
    return (await recordKeys()).filter(k => Array.isArray(k) && k[0] === 'draft' && k[1] === owner).map(k => k[2])
  }
  async function pending() {
    for (const path of await paths()) if ((await load(path))?.queue.length) return true
    return false
  }
  async function resume() {
    for (const path of await paths()) flush(path)
  }
  function start() {
    const wake = () => resume().catch(() => report('', { error: 'Local drafts unavailable' }))
    addEventListener('online', wake)
    addEventListener('pageshow', wake)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake() })
    wake()
  }
  async function exportPending() {
    const rows = []
    for (const path of await paths()) {
      const row = await load(path)
      if (row?.queue.length) rows.push(row)
    }
    return rows
  }
  return { load, save, pending, archive, refresh, exportPending, flush, start, busy: () => writes > 0 }
}
