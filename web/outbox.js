// Changes that wait on the device until the server has them, with the Scala apps' rules: they're
// sent one at a time in the order they were made, and again (after 1, 2, 4… up to 30 seconds, and
// whenever the signal or the page comes back) until there's an answer. Sending one twice is
// harmless: ids are made on the page.
const GIVE_UP = 15_000 // on a dying signal a request can hang for minutes, holding up the rest

const log = (level, stage, detail) => console[level](JSON.stringify({ stage, ...detail }))

// What was last shown, so it can be again with no signal.
export function kept(app) {
  const at = key => `${app}.kept.${key}`
  return {
    get: key => localStorage.getItem(at(key)),
    set(key, body) {
      try { localStorage.setItem(at(key), body) } catch (err) { log('error', `${app}-keep`, { key, detail: String(err) }) }
    },
    clear() { for (const k of Object.keys(localStorage)) if (k.startsWith(at(''))) localStorage.removeItem(k) },
  }
}

// `settled(write, { status, body })` runs once the server has a change, or has turned it down;
// `changed` runs when `count` or `stuck` may be different.
export function outbox(app, { settled, signedOut, changed }) {
  const place = `${app}.outbox`
  let memory = null // the queue itself, when the device won't store it
  let started = false, sending = false, waits = 1000, retry = 0, isStuck = false

  function queue() {
    if (memory) return memory
    try { return JSON.parse(localStorage.getItem(place)) ?? [] }
    catch (err) { log('error', `${app}-outbox-read`, { detail: String(err) }); return [] }
  }
  function store(all) {
    try {
      if (all.length) localStorage.setItem(place, JSON.stringify(all))
      else localStorage.removeItem(place)
      memory = null
    } catch (err) {
      memory = all
      log('error', `${app}-outbox-store`, { waiting: all.length, detail: String(err) })
    }
  }

  // The changes this page is showing and hasn't heard back about, with any left from an earlier visit.
  let mine = queue()

  // `at` is when it was made, which may be long before the server hears of it. `id` names it (x-op), so a server that
  // keeps names (Lists) does it once however often it's sent.
  async function attempt({ id, method, path, body, at }) {
    try {
      const op = /^[A-Za-z0-9_-]{1,64}$/.test(id ?? '') ? { 'x-op': id } : {}
      const r = await fetch(path, { method, signal: AbortSignal.timeout(GIVE_UP), headers: { 'x-made-at': at ?? '', ...op, ...(body && { 'content-type': 'application/json' }) }, ...(body && { body }) })
      return { status: r.status, body: await r.text() }
    } catch (err) { return { status: 0, body: '', why: String(err) } }
  }
  // No answer, a server in trouble, or signed out: worth sending again. Any other refusal is final.
  const again = s => s === 0 || s >= 500 || s === 401 || s === 408 || s === 429

  function settle(write, answer) {
    if (!mine.some(w => w.id === write.id)) return
    mine = mine.filter(w => w.id !== write.id)
    settled(write, answer)
  }
  // Another tab sends from the same queue: what it sent is off this page's mind too.
  function catchUp() {
    const left = new Set(queue().map(w => w.id))
    for (const w of mine) if (!left.has(w.id)) settle({ ...w, key: 'sent elsewhere', again: '' }, { status: 200, body: '' })
    changed()
  }

  async function sendAll() {
    catchUp()
    for (let write; (write = queue()[0]);) {
      const { why, ...answer } = await attempt(write)
      if (again(answer.status)) {
        isStuck = true
        log('info', `${app}-outbox-waiting`, { path: write.path, waiting: queue().length, status: answer.status, why })
        if (answer.status === 401) signedOut()
        else retry = setTimeout(flush, waits)
        waits = Math.min(waits * 2, 30_000)
        return changed()
      }
      isStuck = false
      waits = 1000
      if (answer.status >= 300) log('error', `${app}-outbox-refused`, { method: write.method, path: write.path, status: answer.status, detail: answer.body.slice(0, 200) })
      store(queue().filter(w => w.id !== write.id))
      settle(write, answer)
      changed()
    }
  }
  async function flush() {
    if (!started || sending) return
    sending = true
    clearTimeout(retry)
    try {
      // One tab at a time.
      await (navigator.locks ? navigator.locks.request(place, sendAll) : sendAll())
    } catch (err) { log('error', `${app}-outbox-send`, { detail: String(err) }) }
    sending = false
    // Something added just as the last one finished.
    if (!isStuck && queue().length) flush()
  }
  const now = () => { waits = 1000; flush() }

  addEventListener('online', now)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') now() })
  addEventListener('storage', e => { if (started && e.key === place) catchUp() })

  return {
    // Sends what was left from an earlier visit.
    start() { started = true; flush() },
    add({ key, method, path, body, again }) {
      const write = { id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`, key, method, path, body, again, at: new Date().toISOString() }
      mine.push(write)
      store([...queue(), write])
      changed()
      if (!isStuck) flush()
    },
    count: () => mine.length,
    stuck: () => isStuck,
    clear() { clearTimeout(retry); mine = []; store([]) },
  }
}
