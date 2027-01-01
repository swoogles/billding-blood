// The worker every blood-web app shares (tools/blood_web.mjs fills in the six values): it opens the app with no signal.
// A release is every file of one build, kept whole or not at all: if any fails to come, it's dropped and the last stays in charge.
// An app's KEPT reads are API paths whose last good answer is kept too, under NAME-data. "?kept" answers with that alone (or nothing,
// 204), at once, without asking; a 401 or 403 forgets it; with no connection it says so as a gateway would, 504, since a failed
// respondWith is a page error in Safari. A page may keep what it drew itself, with its own changes in it: PUT to the path with "?keep".
// An app's QUEUED writes (those that name themselves with x-op) wait on the device until the server has them, as web/outbox.js's do:
// one at a time, in the order they were made, again after 1, 2, 4… up to 30 seconds, and whenever the page asks anything. One the
// server answers at once is answered as it was; one that has to wait is answered 202, with x-queued saying how many wait. "?queued" on
// any QUEUED path says how many wait, whether the server said to sign in, and what it turned down since the page last asked.
// An entry ending in / stands for every path under it. Signing out deletes NAME-data and NAME-outbox (web/blood-web/start.js).
// Where this is the app's main page (tools/main_page.mjs), it has taken the canvas page's worker's place at /, and deletes that one's
// releases (web/sw.js's), though not what the canvas page kept in localStorage. Going to FROM, the addresses this page had before it
// moved to /, lands at / with the same query. Opening an address with one of the app's DOORS in its query goes to the server, which
// has something to do with it first (Dance's crew=, server/dance_crew.blood), though a kept page would open at once.
const VERSION = 'BUILD', FILES = ['FILES'], NAME = 'NAME', KEPT = ['KEPT'], QUEUED = ['QUEUED'], FROM = ['FROM'], DOORS = ['DOORS']
const CACHE = `${NAME}-${VERSION}`, DATA = `${NAME}-data`, OUTBOX = `${NAME}-outbox`
const GIVE_UP = 15_000 // on a dying signal a request can hang for minutes, holding up the rest

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting(), e => caches.delete(CACHE).then(() => { throw e }))))

// A release that replaces another takes every open page of the app: the page reloads itself onto it (web/blood-web/start.js), and
// any still on the old one a moment later, whose code is too old to know how or never started, is sent there from here. The first
// release on a device replaces nothing.
const NUDGE = 3_000
const canvas = k => FROM.length && (k.startsWith('release-') || k.startsWith('billding-'))
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith(`${NAME}-`) && k !== CACHE && k !== DATA || canvas(k))
  await Promise.all(old.map(k => caches.delete(k)))
  await self.clients.claim()
  if (!old.length) return
  const open = new Set((await self.clients.matchAll({ type: 'window' })).map(c => c.id))
  // Not waited for: a page reloading is held until this worker has activated. One that reloaded is a new client.
  new Promise(go => setTimeout(go, NUDGE)).then(() => self.clients.matchAll({ type: 'window' }))
    .then(now => { for (const c of now) if (open.has(c.id)) c.navigate(c.url).catch(() => {}) })
})()))

// Which release this is, for a page making sure it's the server's (web/blood-web/start.js).
self.addEventListener('message', e => { if (e.data === 'version') e.ports[0]?.postMessage(VERSION) })

const under = (list, path) => list.some(k => k.endsWith('/') ? path.startsWith(k) : path === k)

// The cache is opened before asking: if signing out deletes it meanwhile, a late answer goes with it instead of making it again.
const fresh = async (request, path) => {
  const data = await caches.open(DATA)
  const r = await fetch(request).catch(() => new Response(null, { status: 504 }))
  if (r.ok) await data.put(path, r.clone())
  else if (r.status === 401 || r.status === 403) await caches.delete(DATA)
  return r
}
const kept = async path => (await caches.match(path, { cacheName: DATA })) ?? new Response(null, { status: 204 })
const keep = async (path, body) => {
  await (await caches.open(DATA)).put(path, new Response(body, { headers: { 'content-type': 'application/json' } }))
  return new Response(null, { status: 204 })
}

// The queue, in IndexedDB: `queue` in the order made, and `refused`, what the server turned down that no page was waiting on.
// start.js's `carry` opens it too, to bring in the canvas page's waiting changes: change both together.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open(OUTBOX, 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true }); r.result.createObjectStore('refused', { autoIncrement: true }) }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
const on = async (store, mode, f) => {
  const db = await open()
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode), asked = f(t.objectStore(store))
    t.oncomplete = () => { db.close(); ok(asked?.result) }
    t.onerror = () => { db.close(); no(t.error) }
  })
}

// No answer, a server in trouble, or signed out: worth sending again. Any other answer is final.
const again = s => s === 0 || s >= 500 || s === 401 || s === 408 || s === 429
const waiting = new Map() // op → the page's request for it, still open
let sending = null, waits = 1000, timer = 0, signedOut = false

const send = w => fetch(w.path, {
  method: w.method, signal: AbortSignal.timeout(GIVE_UP),
  headers: { 'x-op': w.op, 'x-made-at': w.at, ...(w.body && { 'content-type': 'application/json' }) }, ...(w.body && { body: w.body }),
}).then(async r => ({ status: r.status, type: r.headers.get('content-type') ?? '', body: await r.text() }), () => ({ status: 0, type: '', body: '' }))

const flush = () => sending ??= (async () => {
  clearTimeout(timer)
  for (let w; (w = (await on('queue', 'readonly', s => s.getAll(null, 1)))[0]);) {
    const answer = await send(w)
    if (again(answer.status)) {
      signedOut = answer.status === 401
      if (!signedOut) timer = setTimeout(flush, waits)
      waits = Math.min(waits * 2, 30_000)
      return
    }
    signedOut = false
    waits = 1000
    await on('queue', 'readwrite', s => s.delete(w.seq))
    const page = waiting.get(w.op)
    if (page) { waiting.delete(w.op); page(answer) }
    else if (answer.status >= 300) await on('refused', 'readwrite', s => s.add({ op: w.op, method: w.method, path: w.path, status: answer.status, why: answer.body.slice(0, 200) }))
  }
})().catch(err => console.error(JSON.stringify({ stage: `${NAME}-outbox`, detail: String(err) }))).finally(() => { sending = null })

const write = async (request, op, path) => {
  const w = { op, method: request.method, path, body: await request.text(), at: request.headers.get('x-made-at') || new Date().toISOString() }
  const answered = new Promise(ok => waiting.set(op, ok))
  await on('queue', 'readwrite', s => s.add(w))
  waits = 1000
  await flush()
  const a = await Promise.race([answered, null])
  if (a) return new Response(a.body, { status: a.status, headers: a.type ? { 'content-type': a.type } : {} })
  waiting.delete(op)
  const left = await on('queue', 'readonly', s => s.count())
  return new Response(null, { status: 202, headers: { 'x-queued': String(left) } })
}

const queued = async () => {
  flush()
  const [left, refused] = [await on('queue', 'readonly', s => s.count()), await on('refused', 'readonly', s => s.getAll())]
  if (refused.length) await on('refused', 'readwrite', s => s.clear())
  return Response.json({ waiting: left, signedOut, refused })
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), method = e.request.method
  if (url.origin !== location.origin) return
  if (method === 'PUT' && url.search === '?keep' && under(KEPT, url.pathname)) return e.respondWith(e.request.text().then(b => keep(url.pathname, b)))
  if (method === 'GET' && url.search === '?queued' && under(QUEUED, url.pathname)) return e.respondWith(queued())
  const op = e.request.headers.get('x-op')
  if (method !== 'GET' && op && under(QUEUED, url.pathname)) return e.respondWith(write(e.request, op, url.pathname + url.search))
  if (method !== 'GET') return
  if (e.request.mode === 'navigate' && FROM.includes(url.pathname)) return e.respondWith(Response.redirect(new URL(`/${url.search}`, location).href, 302))
  if (e.request.mode === 'navigate' && DOORS.some(d => url.searchParams.has(d))) return
  // A stream of news (EventSource) never ends, so it's never kept: it goes to the server as it is.
  if (e.request.headers.get('accept')?.includes('text/event-stream')) return
  if (under(KEPT, url.pathname)) return e.respondWith(url.search === '?kept' ? kept(url.pathname) : fresh(e.request, url.pathname))
  if (!FILES.includes(url.pathname)) return
  // What the address says after the ? is for the page.
  e.respondWith(caches.open(CACHE).then(c => c.match(url.pathname)).then(r => r ?? fetch(e.request)))
})
