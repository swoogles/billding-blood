// Move the Butte's Google calendars kept by this server, against a stand-in for Google: three calendars made once and their ids saved where the Scala
// app keeps them, every event of the schedule in the right ones, nothing changed by a second round, only what changed changed by a third, events nobody
// tagged left alone, and a failed list never a reason to remove anything. Off unless DANCE_GOOGLE_PUBLISH=on.
// Then the Scala app's routes for the rest: an admin connects the organizer (the refresh token sealed as Scala seals it), shares the calendars (the
// "public/…" rows), and a dancer puts one in their own Google Calendar; with nobody else let start a step, and a state that isn't the browser's own refused.
const { run, down, up, stop, sql, check, until, nap, serverLog, reach, PORT } = require('./harness.cjs')
const http = require('http'), crypto = require('crypto'), fs = require('fs')

const SIGNING = crypto.randomBytes(32).toString('base64'), REFRESH = 'refresh-' + crypto.randomBytes(8).toString('hex')
const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
const SHARING = 'https://www.googleapis.com/auth/calendar.acls', SUBSCRIBE = 'https://www.googleapis.com/auth/calendar.calendarlist'
const CONNECTED = 'refresh-' + crypto.randomBytes(8).toString('hex')
const ACCESS = { [SCOPE]: 'access-1', [SHARING]: 'access-share', [SUBSCRIBE]: 'access-sub' }
const DATES = JSON.parse(fs.readFileSync(__dirname + '/dance-schedule.json', 'utf8'))
const SETTLED = 3000

// The Scala app's seal (platform/push/Vault.scala): a key worked out from its AUTH_SIGNING_KEY as written (here SCALA_SIGNING_KEY, since this
// server signs with a key of its own), 12 random bytes, the text, a 16-byte tag, as base64.
const seal = text => {
  const key = crypto.createHmac('sha256', SIGNING).update('dance/google-publisher/v1').digest(), iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key, iv)
  c.setAAD(Buffer.alloc(0))
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, body, c.getAuthTag()]).toString('base64')
}
// And its `decrypt`.
const unseal = text => {
  const raw = Buffer.from(text, 'base64'), key = crypto.createHmac('sha256', SIGNING).update('dance/google-publisher/v1').digest()
  const d = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  d.setAAD(Buffer.alloc(0))
  d.setAuthTag(raw.subarray(raw.length - 16))
  return Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString('utf8')
}
const hash = text => crypto.createHash('sha256').update(text).digest('base64url')

// What Google keeps: calendars with events, which are listed two to a page so that paging is tried. `calls` is every request, in order.
// `codes` are consents given, by the code Google hands back; `list` is a dancer's own calendar list.
const google = { calendars: new Map(), calls: [], serial: 0, failList: false, finals: 0, refreshes: new Set([REFRESH]), codes: new Map(), list: new Map() }
const calls = () => google.calls.filter(c => c.path !== '/token')
const changes = () => calls().filter(c => c.method !== 'GET')
const stand = http.createServer((q, r) => {
  const url = new URL(q.url, 'http://x'), parts = []
  q.on('data', d => parts.push(d)).on('end', () => {
    const raw = Buffer.concat(parts).toString(), say = (status, body) => r.writeHead(status, { 'content-type': 'application/json' }).end(body === undefined ? undefined : JSON.stringify(body))
    google.calls.push({ method: q.method, path: url.pathname })
    if (url.pathname === '/token') {
      const f = new URLSearchParams(raw)
      if (q.method !== 'POST' || f.get('client_id') !== 'test-client' || f.get('client_secret') !== 'test-secret') return say(401, { error: 'invalid_client' })
      if (f.get('grant_type') === 'refresh_token') {
        if (!google.refreshes.has(f.get('refresh_token'))) return say(400, { error: 'invalid_grant' })
        google.lastRefresh = f.get('refresh_token')
        return say(200, { access_token: 'access-1', expires_in: 3600, scope: SCOPE, token_type: 'Bearer' })
      }
      // A code is good once, for the verifier its challenge was made from, and the address it was asked with.
      const asked = google.codes.get(f.get('code'))
      google.codes.delete(f.get('code'))
      if (f.get('grant_type') !== 'authorization_code' || !asked || f.get('redirect_uri') !== asked.redirect || hash(f.get('code_verifier') ?? '') !== asked.challenge) return say(400, { error: 'invalid_grant' })
      if (asked.refresh) google.refreshes.add(asked.refresh)
      return say(200, { access_token: ACCESS[asked.scope], expires_in: 3600, scope: asked.scope, token_type: 'Bearer', ...(asked.refresh ? { refresh_token: asked.refresh } : {}) })
    }
    const [, , , what, id, sub, event] = url.pathname.split('/').map(decodeURIComponent)
    // Each grant reaches only what it's for.
    const needs = what === 'users' ? 'access-sub' : sub === 'acl' ? 'access-share' : 'access-1'
    if (q.headers.authorization !== `Bearer ${needs}`) return say(401, { error: 'unauthorized' })
    if (what === 'users') {
      if (id !== 'me' || sub !== 'calendarList') return say(404, {})
      if (!event && q.method === 'POST') {
        const body = JSON.parse(raw)
        if (google.list.has(body.id)) return say(409, {})
        google.list.set(body.id, { selected: body.selected, hidden: false })
        return say(200, { id: body.id })
      }
      const entry = google.list.get(event)
      if (!entry) return say(404, {})
      if (q.method === 'GET') return say(200, { kind: 'calendar#calendarListEntry', id: event, ...entry })
      if (q.method === 'PATCH') { Object.assign(entry, JSON.parse(raw)); return say(200, { id: event, ...entry }) }
      return say(405, {})
    }
    if (what !== 'calendars') return say(404, {})
    if (!id && q.method === 'POST') {
      const body = JSON.parse(raw), made = `cal${++google.serial}@group.calendar.google.com`
      google.calendars.set(made, { summary: body.summary, timeZone: body.timeZone, events: new Map() })
      return say(200, { id: made, summary: body.summary })
    }
    const cal = google.calendars.get(id)
    if (cal && sub === 'acl') {
      if (q.method === 'GET' && event === 'default') return cal.acl ? say(200, { id: 'default', role: cal.acl }) : say(404, {})
      if (q.method === 'POST' && !event) {
        const rule = JSON.parse(raw)
        if (rule.scope?.type !== 'default' || url.searchParams.get('sendNotifications') !== 'false') return say(400, {})
        cal.acl = rule.role
        return say(200, { id: 'default', role: rule.role, scope: rule.scope })
      }
      return say(405, {})
    }
    if (!cal || sub !== 'events') return say(404, {})
    if (!event && q.method === 'GET') {
      if (google.failList) return say(500, { error: 'backend' })
      const [key, value] = (url.searchParams.get('privateExtendedProperty') ?? '=').split('='), start = Number(url.searchParams.get('pageToken') ?? 0)
      const all = [...cal.events.entries()].filter(([, e]) => e.extendedProperties?.private?.[key] === value)
      const items = all.slice(start, start + 2).map(([i, e]) => ({ id: i, ...e }))
      if (start + 2 >= all.length) google.finals++
      return say(200, { kind: 'calendar#events', items, ...(start + 2 < all.length ? { nextPageToken: String(start + 2) } : {}) })
    }
    if (!event && q.method === 'POST') { const made = `ev${++google.serial}`; cal.events.set(made, JSON.parse(raw)); return say(200, { id: made }) }
    if (event && q.method === 'PATCH') { if (!cal.events.has(event)) return say(404, {}); cal.events.set(event, JSON.parse(raw)); return say(200, { id: event }) }
    if (event && q.method === 'DELETE') { cal.events.delete(event); return say(204) }
    say(405, {})
  })
})

const wantedIn = (dates, ids) => dates.events.filter(e => e.pieces.length === 0 || e.pieces.some(p => ids.includes(p))).map(e => e.id).sort()
const FEEDS = { 'uprising.ics': ['uprising'], 'roller-disco.ics': ['roller-disco'], 'roller-disco_uprising.ics': ['uprising', 'roller-disco'] }
const leave = dates => sql(`DELETE FROM dance.schedule; INSERT INTO dance.schedule (body) VALUES ('${JSON.stringify(dates).replaceAll("'", "''")}')`)
const rows = () => Object.fromEntries(sql('SELECT name, value FROM dance.google_calendars ORDER BY name').split('\n').filter(Boolean).map(l => l.split('|')))
const calendarOf = file => google.calendars.get(rows()[file])
const tagged = cal => [...cal.events.values()].filter(e => e.extendedProperties?.private?.billdingDance === '1')
const keys = cal => tagged(cal).map(e => e.extendedProperties.private.event).sort()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Starts the server again, and waits until it has been round all three calendars.
async function round(env = { DANCE_GOOGLE_PUBLISH: 'on' }) {
  const before = google.finals
  await down()
  await up(env)
  await until('it goes round the three calendars', () => google.finals >= before + 3, 30_000)
  await nap(SETTLED)
}

run(async person => {
  if (sql("SELECT count(*) FROM dance.google_calendars WHERE name NOT IN ('refresh') AND name NOT LIKE '%.ics'") !== '0') throw Error('this database has unexpected calendar rows')
  await new Promise(r => stand.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${stand.address().port}`
  // The organizer connected through the Scala app's Google client, not this server's sign-in one, which Google would refuse the refresh token for.
  const env = { SCALA_SIGNING_KEY: SIGNING, AUTH_GOOGLE_CLIENT_ID: 'sign-in-client', AUTH_GOOGLE_CLIENT_SECRET: 'sign-in-secret',
    DANCE_GOOGLE_CLIENT_ID: 'test-client', DANCE_GOOGLE_CLIENT_SECRET: 'test-secret', GOOGLE_CALENDAR_URL: `${base}/calendar/v3`, GOOGLE_TOKEN_URL: `${base}/token`, DANCE_GOOGLE_PUBLISH: 'on' }
  sql("DELETE FROM dance.google_calendars")
  leave(DATES)
  const dates = sql('SELECT md5(body::text) FROM dance.schedule')

  // Off, it asks Google for nothing, even with the organizer connected.
  sql(`INSERT INTO dance.google_calendars (name, value) VALUES ('refresh', '${seal(REFRESH)}')`)
  await down()
  await up({ ...env, DANCE_GOOGLE_PUBLISH: '' })
  await nap(SETTLED)
  check('off, it never asks Google', google.calls.length === 0, google.calls)
  await stop()

  // On, with no organizer connected, nothing either.
  const sealed = rows().refresh
  sql("DELETE FROM dance.google_calendars")
  await up(env)
  await nap(SETTLED)
  check('with no organizer, nothing happens', google.calls.length === 0, google.calls)
  sql(`INSERT INTO dance.google_calendars (name, value) VALUES ('refresh', '${sealed}')`)

  // The first round makes the calendars, saves where they are, and fills them.
  await round()
  const saved = rows()
  check('three calendars are made and saved by their feeds', same(Object.keys(saved).sort(), ['refresh', ...Object.keys(FEEDS)].sort()) && google.calendars.size === 3, [saved, google.calendars.size])
  check('the organizer credential is as it was', saved.refresh === sealed)
  const names = Object.fromEntries(Object.keys(FEEDS).map(f => [f, calendarOf(f)?.summary]))
  check('each is named for its pieces', names['uprising.ics'] === 'Move the Butte — Uprising' && names['roller-disco.ics'] === 'Move the Butte — Roller Disco' && names['roller-disco_uprising.ics'] === 'Move the Butte — Uprising + Roller Disco', names)
  check('in Denver time', Object.keys(FEEDS).every(f => calendarOf(f).timeZone === 'America/Denver'))
  for (const [file, ids] of Object.entries(FEEDS)) check(`${file} has what involves its pieces`, same(keys(calendarOf(file)), wantedIn(DATES, ids)), [keys(calendarOf(file)), wantedIn(DATES, ids)])
  const rehearsal = [...calendarOf('uprising.ics').events.values()].find(e => e.extendedProperties.private.event === 'uprising-2026-12-13')
  check('a rehearsal is in UTC with its place', rehearsal.summary === 'Uprising rehearsal' && rehearsal.start.dateTime === '2026-12-14T00:30:00Z' && rehearsal.end.dateTime === '2026-12-14T01:45:00Z' && rehearsal.location === 'Gunnison Arts Center, Gunnison, CO' && rehearsal.description === 'Move the Butte', rehearsal)
  const stage = [...calendarOf('uprising.ics').events.values()].find(e => e.extendedProperties.private.event === 'stage-day')
  check('a whole day is a date, and says its note', stage.start.date === '2027-02-14' && stage.end.date === '2027-02-15' && stage.description.startsWith('Move the Butte\nEach piece'), stage)
  const opening = [...calendarOf('uprising.ics').events.values()].find(e => e.extendedProperties.private.event === 'opening')
  check('a show is the time to be there', opening.summary === 'Opening night call', opening.summary)
  check('every event has a version, and its tags', tagged(calendarOf('uprising.ics')).every(e => e.extendedProperties.private.version.length === 36 && Object.keys(e.extendedProperties.private).length === 3))
  const made = changes().length, total = Object.entries(FEEDS).reduce((n, [, ids]) => n + wantedIn(DATES, ids).length, 0)
  check('only calendars and events were made', made === 3 + total, [made, total])
  check('no calendar was ever deleted', !calls().some(c => c.method === 'DELETE' && !c.path.includes('/events/')))

  // The second round finds nothing to do.
  const was = JSON.stringify([...google.calendars.entries()].map(([id, c]) => [id, c.summary, [...c.events.entries()]]))
  await round()
  check('a second round changes nothing', changes().length === made, changes().slice(made))
  check('the calendars and events are as they were', was === JSON.stringify([...google.calendars.entries()].map(([id, c]) => [id, c.summary, [...c.events.entries()]])))
  check('the same three calendars', same(rows(), saved))

  // The schedule changes: one retitled (in two calendars), one gone (in two), one new (in one). Events nobody tagged, and a tagged one the schedule never had, are met.
  const changed = JSON.parse(JSON.stringify(DATES))
  changed.events.find(e => e.id === 'first-showing').title = 'First Showing, moved'
  changed.events = changed.events.filter(e => e.id !== 'second-showing')
  changed.events.push({ ...DATES.events[0], id: 'uprising-extra', title: 'Extra rehearsal', start: '2027-02-10T17:30:00-07:00', end: '2027-02-10T18:45:00-07:00' })
  leave(changed)
  const mine = calendarOf('uprising.ics')
  mine.events.set('theirs', { summary: 'Dentist', start: { date: '2027-01-02' }, end: { date: '2027-01-03' } })
  mine.events.set('theirs-tagged', { summary: 'Other app', extendedProperties: { private: { billdingDance: '2', event: 'uprising-extra' } } })
  mine.events.set('stale', { summary: 'Old', extendedProperties: { private: { billdingDance: '1', event: 'long-gone', version: 'x' } } })
  const first = changes().length
  await round()
  const after = changes().slice(first).map(c => c.method)
  const count = m => after.filter(x => x === m).length
  check('a retitled event is changed in its three calendars, a new one made in its two, a gone one and a stale one removed', count('PATCH') === 3 && count('POST') === 2 && count('DELETE') === 4, after)
  for (const [file, ids] of Object.entries(FEEDS)) check(`${file} is as the schedule now says`, same(keys(calendarOf(file)), wantedIn(changed, ids)), [keys(calendarOf(file)), wantedIn(changed, ids)])
  check('what nobody tagged is left alone', mine.events.get('theirs')?.summary === 'Dentist' && mine.events.get('theirs-tagged')?.summary === 'Other app')
  check('and what the schedule never had is gone', !mine.events.has('stale'))
  const then = changes().length
  await round()
  check('and a round after that changes nothing', changes().length === then)

  // Google not answering is not an empty calendar.
  google.failList = true
  leave({ ...changed, events: [] })
  const held = JSON.stringify([...google.calendars.values()].map(c => [...c.events.entries()]))
  const before = changes().length
  await down()
  await up(env)
  await until('a failed list is said, as its status', () => /Google status 500/.test(serverLog()), 30_000)
  await nap(SETTLED)
  check('and removes nothing', changes().length === before && held === JSON.stringify([...google.calendars.values()].map(c => [...c.events.entries()])))
  check('no token or secret in the log', !serverLog().includes('access-1') && !serverLog().includes(REFRESH) && !serverLog().includes('test-secret'))

  // A schedule that can't be read is not one either.
  google.failList = false
  sql("DELETE FROM dance.schedule; INSERT INTO dance.schedule (body) VALUES ('{\"broken\": true}')")
  const idle = google.calls.length
  await down()
  await up(env)
  await until('an unreadable schedule is said', () => /the schedule can't be read/.test(serverLog()), 30_000)
  await nap(SETTLED)
  check('and nothing is asked of Google', google.calls.length === idle && changes().length === before)

  // Nothing but the calendars' rows was written: the dates are as the test left them, and no row but ours was made.
  leave(DATES)
  check('the schedule was never written', sql('SELECT md5(body::text) FROM dance.schedule') === dates)
  check('the saved rows are still only the credential and the three', same(Object.keys(rows()).sort(), ['refresh', ...Object.keys(FEEDS)].sort()))

  // Connecting the organizer, sharing and following, from nothing, with the hourly round off.
  await down()
  await up({ ...env, DANCE_GOOGLE_PUBLISH: '', APEX_DOMAIN: 'apex.localhost', APEX_APPS: 'dance' })
  sql("DELETE FROM dance.google_calendars")
  const DANCE = `http://dance.apex.localhost:${PORT}`
  const admin = await person('dance.apex', 'admin@example.com'), ben = await person('dance.apex', 'ben@example.com'), visitor = await person('dance.apex')
  const ask = (p, method, path, headers = {}) => p.context().request.fetch(DANCE + path, { method, headers, maxRedirects: 0 })
  const start = (p, action, origin = DANCE) => ask(p, 'POST', `/api/calendar/google/${action}`, origin ? { Origin: origin } : {})
  const back = (p, state, code) => ask(p, 'GET', `/api/calendar/google/callback?state=${encodeURIComponent(state)}${code ? `&code=${code}` : ''}`)
  const setCookie = r => r.headersArray().filter(h => h.name.toLowerCase() === 'set-cookie').map(h => h.value).join('\n')
  const tokens = () => google.calls.filter(c => c.path === '/token').length
  // Google's part: whoever is asked says yes, and the browser comes back with a code for what was asked.
  const consent = (going, refresh) => {
    const to = new URL(going.headers().location), code = `code-${++google.serial}`
    google.codes.set(code, { scope: to.searchParams.get('scope'), challenge: to.searchParams.get('code_challenge'), redirect: to.searchParams.get('redirect_uri'), refresh })
    return { to, code, state: to.searchParams.get('state') }
  }
  const page = async p => { const r = await ask(p, 'GET', '/api/calendar/google/setup'); return { status: r.status(), text: await r.text() } }
  const listed = async () => (await (await ask(visitor, 'GET', '/api/calendar/google')).json()).sort()
  const spent = tokens()
  check('the other Dance origin cannot start a connection here', (await start(admin, 'connect', `http://dance.localhost:${PORT}`)).status() === 403)
  const original = await person('dance', 'admin@example.com')
  const danceBase = `http://dance.localhost:${PORT}`
  const originalStart = await original.context().request.post(`${danceBase}/api/calendar/google/connect`, { headers: { Origin: danceBase }, maxRedirects: 0 })
  check('the original Dance host retains its own callback', new URL(originalStart.headers().location).searchParams.get('redirect_uri') === `${danceBase}/api/calendar/google/callback`)

  check('only an admin sees the setup', (await page(ben)).status === 403 && (await page(visitor)).status === 403)
  const fresh = await page(admin)
  check('which offers to connect the organizer, and nothing to share yet', fresh.status === 200 && fresh.text.includes('Connect organizer') && !fresh.text.includes('Publish Dance calendars'), fresh)
  check('and nothing is listed', same(await listed(), []))
  for (const [p, action] of [[ben, 'connect'], [visitor, 'connect'], [ben, 'publish'], [admin, 'publish'], [ben, 'uprising.ics'], [admin, 'refresh']])
    { const r = await start(p, action); check(`${p.who ?? 'a visitor'} can't start ${action} now`, r.status() === 403, r.status()) }
  // Scala's router says 403 for this one, and Blood's 405, as only a GET goes there.
  check('nor anything called callback', (await start(admin, 'callback')).status() === 405)
  check("nor an admin from another site's page", (await start(admin, 'connect', 'https://elsewhere.example')).status() === 403 && (await start(admin, 'connect', null)).status() === 403)
  check('and Google was asked nothing', google.codes.size === 0 && tokens() === spent)

  // A state that isn't this browser's goes nowhere, and a step is over once it has come back, whatever came of it.
  const tried = consent(await start(admin, 'connect'), CONNECTED)
  const forged = await back(admin, tried.state.slice(0, -1) + (tried.state.endsWith('A') ? 'B' : 'A'), tried.code)
  check('a state changed on the way goes nowhere', (await forged.text()).includes('Please try again') && /dance-calendar=; Path=\/; Max-Age=0/.test(setCookie(forged)))
  check('nor does the right one once its cookie is gone', (await (await back(admin, tried.state, tried.code)).text()).includes('Please try again'))
  const other = consent(await start(admin, 'connect'), CONNECTED)
  check("nor one from another browser, even an admin's", (await (await back(ben, other.state, other.code)).text()).includes('Please try again'))
  check('so no code was spent', tokens() === spent)
  const cancelled = consent(await start(admin, 'connect'))
  check('saying no at Google changes nothing', (await (await back(admin, cancelled.state)).text()).includes('Google Calendar canceled') && tokens() === spent)

  // Connecting.
  const going = await start(admin, 'connect')
  const connect = consent(going, CONNECTED), q = connect.to.searchParams
  check("connecting goes to Google's consent, with the organizer's scope, offline", going.status() === 303 && connect.to.origin + connect.to.pathname === 'https://accounts.google.com/o/oauth2/v2/auth' &&
    q.get('scope') === SCOPE && q.get('access_type') === 'offline' && q.get('prompt') === 'consent select_account' && q.get('response_type') === 'code' && q.get('code_challenge_method') === 'S256', connect.to.href)
  check('through the Scala app\'s client, back to this host', q.get('client_id') === 'test-client' && q.get('redirect_uri') === `${DANCE}/api/calendar/google/callback`, q.get('redirect_uri'))
  const verifier = (setCookie(going).match(/^dance-calendar=([\w-]+);/) ?? [])[1] ?? ''
  check('the verifier is a cookie for this host only, for ten minutes', /^dance-calendar=[\w-]{43}; Path=\/; Max-Age=600; SameSite=Lax; HttpOnly$/.test(setCookie(going)), setCookie(going))
  check("and the state names the step, bound to it as the Scala app's is", connect.state === `connect:${hash('connect:' + verifier)}` && q.get('code_challenge') === hash(verifier))
  const connected = await back(admin, connect.state, connect.code)
  check('back from Google, the setup again', connected.status() === 303 && connected.headers().location === '/api/calendar/google/setup', [connected.status(), await connected.text()])
  const ours = rows()
  check('the three calendars are made and saved by their feeds', Object.keys(FEEDS).every(f => ours[f] && google.calendars.has(ours[f])), ours)
  for (const [file, ids] of Object.entries(FEEDS)) check(`and ${file} has its events`, same(keys(calendarOf(file)), wantedIn(DATES, ids)))
  check('the refresh token is saved under "refresh", sealed as the Scala app seals it', ours.refresh && !ours.refresh.includes(CONNECTED) && unseal(ours.refresh) === CONNECTED)
  check('nothing is shared yet', !Object.keys(ours).some(k => k.startsWith('public/')) && [...google.calendars.values()].every(c => !c.acl) && same(await listed(), []))
  const ready = await page(admin)
  check('the setup offers to share them', ready.text.includes('Reconnect organizer') && ready.text.includes('0 of 3 calendars published') && ready.text.includes('Publish Dance calendars'), ready.text)
  check("still nobody else may share, or follow what isn't shared", (await start(ben, 'publish')).status() === 403 && (await start(ben, 'uprising.ics')).status() === 403)
  check('and the code was good only once', (await (await back(admin, connect.state, connect.code)).text()).includes('Please try again'))

  // Sharing.
  const sharing = await start(admin, 'publish'), share = consent(sharing)
  check('sharing asks for that alone, once', share.to.searchParams.get('scope') === SHARING && share.to.searchParams.get('access_type') === 'online' && share.to.searchParams.get('prompt') === 'select_account' && share.state.startsWith('publish:'))
  const shared = await back(admin, share.state, share.code)
  check('and comes back to the setup', shared.status() === 303 && shared.headers().location === '/api/calendar/google/setup', [shared.status(), await shared.text()])
  const now = rows()
  check('each is saved as shared, as itself', Object.keys(FEEDS).every(f => now['public/' + f] === now[f]) && Object.keys(now).length === 7, now)
  check('anyone may read each, and nobody was told', Object.keys(FEEDS).every(f => google.calendars.get(now[f]).acl === 'reader'))
  check('the three are listed, for anyone', same(await listed(), Object.keys(FEEDS).sort()))
  const done = await page(admin)
  check('the setup says so, with nothing left to share', done.text.includes('3 of 3 calendars published') && !done.text.includes('Publish Dance calendars'))
  const view = await (await ask(ben, 'GET', '/api/dance')).json()
  check("and the app's page has them", view.google.length === 3)

  // Following one. A dancer's page offers it, and goes to Google for that feed.
  // Once what the page kept is replaced by what the server says now.
  await ben.goto(`${DANCE}/?show=schedule`, { waitUntil: 'networkidle' })
  await reach(ben, 'Follow in your calendar')
  await until('Google is offered', async () => (await ben.innerText('dialog')).includes('Subscribe with Google'))
  // The server's answer is caught before the browser follows it: a test never goes to Google.
  let sent
  await ben.route(`${DANCE}/api/calendar/google/*`, async r => {
    if (r.request().method() !== 'POST') return r.continue()
    const answer = await r.fetch({ maxRedirects: 0 })
    sent = { origin: r.request().headers().origin, status: answer.status(), to: answer.headers().location ?? '' }
    await r.fulfill({ status: 200, contentType: 'text/plain', body: 'Off to Google' })
  })
  await ben.click('dialog >> text=Subscribe with Google')
  await until('the page sends it', () => sent)
  await ben.unroute(`${DANCE}/api/calendar/google/*`)
  const fromPage = new URL(sent.to || 'x:')
  check('the page goes to Google for their feed, to add it to their list', sent.status === 303 && sent.origin === DANCE && fromPage.host === 'accounts.google.com' && fromPage.searchParams.get('scope') === SUBSCRIBE && fromPage.searchParams.get('state').startsWith('roller-disco_uprising.ics:'), sent)
  const follow = consent(await start(ben, 'uprising.ics'))
  const followed = await back(ben, follow.state, follow.code)
  const said = await followed.text()
  check("it's on their Google Calendar", followed.status() === 200 && said.includes('You’re subscribed') && said.includes('Move the Butte — Uprising is on your Google Calendar.'), [said.slice(0, 200), serverLog().split('\n').filter(l => /dance-google/.test(l)).slice(-3), google.calls.slice(-4)])
  check('in their list, shown', same(google.list.get(now['uprising.ics']), { selected: true, hidden: false }), [...google.list])
  google.list.get(now['uprising.ics']).hidden = true
  const again = consent(await start(ben, 'uprising.ics'))
  check('following again shows one they had hidden', (await (await back(ben, again.state, again.code)).text()).includes('You’re subscribed') && same(google.list.get(now['uprising.ics']), { selected: true, hidden: false }))
  check('nothing was saved for them', Object.keys(rows()).length === 7)
  check('a visitor may follow one too, as on the Scala server', (await start(visitor, 'roller-disco.ics')).status() === 303)
  check('the admin can reach the setup from the app', await (async () => {
    await admin.goto(`${DANCE}/`)
    const [opened] = await Promise.all([admin.context().waitForEvent('page'), reach(admin, 'Google calendars')])
    await opened.waitForLoadState()
    return opened.url().endsWith('/api/calendar/google/setup') && (await opened.innerText('body')).includes('3 of 3 calendars published')
  })())

  // What was saved here is what the hourly round opens.
  const changedBefore = changes().length
  await round()
  check('the round opens the credential saved here', google.lastRefresh === CONNECTED && changes().length === changedBefore && same(rows(), now))
  check('no code, token or secret in the log', !/code-\d|access-(1|share|sub)|test-secret/.test(serverLog()) && !serverLog().includes(CONNECTED) && !serverLog().includes(verifier))
  const ended = await stop()
  check('stops as Fly stops it', ended === 0, ended)
  sql("DELETE FROM dance.google_calendars")
  stand.close()
}, 240_000)
