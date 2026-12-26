// Move the Butte's Google calendars kept by this server, against a stand-in for Google: three calendars made once and their ids saved where the Scala
// app keeps them, every event of the schedule in the right ones, nothing changed by a second round, only what changed changed by a third, events nobody
// tagged left alone, and a failed list never a reason to remove anything. Off unless DANCE_GOOGLE_PUBLISH=on.
const { run, down, up, stop, sql, check, until, nap, serverLog } = require('./harness.cjs')
const http = require('http'), crypto = require('crypto'), fs = require('fs')

const SIGNING = crypto.randomBytes(32).toString('base64'), REFRESH = 'refresh-' + crypto.randomBytes(8).toString('hex')
const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
const DATES = JSON.parse(fs.readFileSync(__dirname + '/dance-schedule.json', 'utf8'))
const SETTLED = 3000

// The Scala app's seal (platform/push/Vault.scala): a key worked out from its AUTH_SIGNING_KEY as written (here DANCE_GOOGLE_SEALING_KEY, since this
// server signs with a key of its own), 12 random bytes, the text, a 16-byte tag, as base64.
const seal = text => {
  const key = crypto.createHmac('sha256', SIGNING).update('dance/google-publisher/v1').digest(), iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key, iv)
  c.setAAD(Buffer.alloc(0))
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, body, c.getAuthTag()]).toString('base64')
}

// What Google keeps: calendars with events, which are listed two to a page so that paging is tried. `calls` is every request, in order.
const google = { calendars: new Map(), calls: [], serial: 0, failList: false, finals: 0 }
const calls = () => google.calls.filter(c => c.path !== '/token')
const changes = () => calls().filter(c => c.method !== 'GET')
const stand = http.createServer((q, r) => {
  const url = new URL(q.url, 'http://x'), parts = []
  q.on('data', d => parts.push(d)).on('end', () => {
    const raw = Buffer.concat(parts).toString(), say = (status, body) => r.writeHead(status, { 'content-type': 'application/json' }).end(body === undefined ? undefined : JSON.stringify(body))
    google.calls.push({ method: q.method, path: url.pathname })
    if (url.pathname === '/token') {
      const f = new URLSearchParams(raw)
      if (q.method !== 'POST' || f.get('client_id') !== 'test-client' || f.get('client_secret') !== 'test-secret' || f.get('grant_type') !== 'refresh_token' || f.get('refresh_token') !== REFRESH) return say(400, { error: 'invalid_grant' })
      return say(200, { access_token: 'access-1', expires_in: 3600, scope: SCOPE, token_type: 'Bearer' })
    }
    if (q.headers.authorization !== 'Bearer access-1') return say(401, { error: 'unauthorized' })
    const [, , , what, id, sub, event] = url.pathname.split('/').map(decodeURIComponent)
    if (what !== 'calendars') return say(404, {})
    if (!id && q.method === 'POST') {
      const body = JSON.parse(raw), made = `cal${++google.serial}@group.calendar.google.com`
      google.calendars.set(made, { summary: body.summary, timeZone: body.timeZone, events: new Map() })
      return say(200, { id: made, summary: body.summary })
    }
    const cal = google.calendars.get(id)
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

run(async () => {
  if (sql("SELECT count(*) FROM dance.google_calendars WHERE name NOT IN ('refresh') AND name NOT LIKE '%.ics'") !== '0') throw Error('this database has unexpected calendar rows')
  await new Promise(r => stand.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${stand.address().port}`
  // The organizer connected through the Scala app's Google client, not this server's sign-in one, which Google would refuse the refresh token for.
  const env = { DANCE_GOOGLE_SEALING_KEY: SIGNING, AUTH_GOOGLE_CLIENT_ID: 'sign-in-client', AUTH_GOOGLE_CLIENT_SECRET: 'sign-in-secret',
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
  const ended = await stop()
  check('stops as Fly stops it', ended === 0, ended)
  sql("DELETE FROM dance.google_calendars")
  stand.close()
}, 240_000)
