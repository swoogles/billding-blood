// OpenSpaces for agents, as the Scala app's OpenSpacesMcp: its own MCP at openspaces.localhost/mcp and at the parent domain's
// address (APEX_APPS), each its own resource; its tools at the bare domain, prefixed; every write through the page's own
// functions, so a write racing the same change made on the page is settled by the same lock; its events by poll, push and
// webhook; and nothing for someone without the grant. Then location sharing for get_my_location. Needs the SDK, as mcp.cjs.
const path = require('path'), http = require('http'), crypto = require('crypto')
const { run, down, up, sql, check, until, serverErrors, PORT } = require('./harness.cjs')
const sdk = require(process.env.MCP_CLIENT ?? path.join(__dirname, '../out/mcp-client/node_modules/@modelcontextprotocol/client'))
const { Client, StreamableHTTPClientTransport, UnauthorizedError } = sdk

// Ana is an admin (harness.cjs); Bo has the grant; Cy is signed in, with none.
const ANA = 'ana@example.com', BO = 'bo@example.com', CY = 'cy@example.com'
const AUTH = `http://auth.localhost:${PORT}`
const SUB = `http://openspaces.localhost:${PORT}/mcp`, APEX = `http://openspaces.apex.localhost:${PORT}/mcp`, HOME = `http://localhost:${PORT}/mcp`
const MODERN = '2026-07-28'

const answers = []
const callback = http.createServer((q, r) => { answers.push(new URL(q.url, 'http://x').searchParams); r.end('done') })

// Open-Meteo, as weather_forecast asks it.
let asked
const meteo = http.createServer((q, r) => {
  asked = new URL(q.url, 'http://x').searchParams
  r.setHeader('Content-Type', 'application/json')
  r.end(JSON.stringify({ daily: { time: ['2026-03-03', '2026-03-04'], weather_code: [71, 0], temperature_2m_max: [30.5, 41], temperature_2m_min: [12, null], precipitation_sum: [0.2, 0], snowfall_sum: [3.1, 0], wind_speed_10m_max: [14, 6] } }))
})

// Where webhook deliveries land: it answers the verification challenge, and keeps the rest.
const hooked = []
const hooks = http.createServer((q, r) => {
  let body = ''
  q.on('data', d => { body += d })
  q.on('end', () => {
    const msg = JSON.parse(body || '{}')
    hooked.push({ headers: q.headers, msg, body })
    r.setHeader('Content-Type', 'application/json')
    r.end(msg.type === 'verification' ? JSON.stringify({ challenge: msg.challenge }) : '{}')
  })
})

class Provider {
  constructor(name) { this.name = name }
  get redirectUrl() { return `http://127.0.0.1:${callback.address().port}/callback` }
  get clientMetadata() { return { client_name: this.name, redirect_uris: [this.redirectUrl], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' } }
  clientInformation() { return this.client }
  saveClientInformation(c) { this.client = c }
  tokens() { return this.saved }
  saveTokens(t) { this.saved = t }
  redirectToAuthorization(url) { this.sent = url }
  saveCodeVerifier(v) { this.verifier = v }
  codeVerifier() { return this.verifier }
  saveDiscoveryState(d) { this.discovery = d }
  discoveryState() { return this.discovery }
}

// Through the consent page as `email`, ticking `allow`. The token, and a connected client if the server lets them in.
async function authorize(page, email, url, allow = []) {
  const provider = new Provider(`Test client ${answers.length}`)
  const transport = new StreamableHTTPClientTransport(new URL(url), { authProvider: provider })
  let refused
  try { await new Client({ name: 'billding-e2e', version: '1.0.0' }).connect(transport) } catch (e) { refused = e }
  check(`${url}: no token, sent to authorize`, refused instanceof UnauthorizedError && provider.sent?.href.startsWith(`${AUTH}/oauth/authorize?`), String(refused))
  const before = answers.length
  await page.goto(provider.sent.href)
  if (await page.locator('form[action^="/dev-login"]').count()) {
    await page.fill('form[action^="/dev-login"] input', email)
    await page.click('form[action^="/dev-login"] button')
  }
  await page.waitForURL(u => u.pathname === '/oauth/authorize' || u.pathname === '/callback')
  if (new URL(page.url()).pathname === '/oauth/authorize') {
    for (const key of allow) await page.check(`input[name=${key}]`)
    await page.click('button[value=approve]')
  }
  const answer = await until('the browser came back', () => answers[before])
  await transport.finishAuth(answer)
  const token = provider.saved?.access_token
  const client = new Client({ name: 'billding-e2e', version: '1.0.0' })
  try { await client.connect(new StreamableHTTPClientTransport(new URL(url), { authProvider: provider })) } catch (e) { return { token, provider, error: e } }
  return { token, provider, client }
}

// JSON with exact 63-bit ids: a BigInt is written as its digits.
const exact = v => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? `__big${x}` : x).replace(/"__big(\d+)"/g, '$1')
const post = (url, token, body, headers = {}) => fetch(url, {
  method: 'POST', body: typeof body === 'string' ? body : exact(body),
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
})
let ids = 1
// A tools/call with exact ids: the answer's text, and its result.
async function call(url, token, name, args = {}) {
  const r = await (await post(url, token, { jsonrpc: '2.0', id: ids++, method: 'tools/call', params: { name, arguments: args } })).text()
  const parsed = JSON.parse(r)
  const result = parsed.result ?? {}
  return { raw: r, result, text: (result.content ?? []).map(c => c.text).join(''), isError: !!result.isError || !!parsed.error, data: result.structuredContent }
}
// The id a write made, from its structured result's text: as digits, never a double.
const idIn = raw => { const m = /"id":(\d+)/.exec(raw.slice(raw.indexOf('"structuredContent"'))); return m ? BigInt(m[1]) : undefined }
const meta = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'billding-e2e', version: '1' } }
// A 2026-07-28 request: stateless, its version and capabilities in _meta and its method in a header.
const modern = (url, token, method, params, name) => post(url, token, { jsonrpc: '2.0', id: ids++, method, params: { ...params, _meta: meta } },
  { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': method, ...(name ? { 'Mcp-Name': name } : {}) })
const poll = async (token, name, cursor, args = {}) => (await (await modern(SUB, token, 'events/poll', { name, arguments: args, cursor }, name)).json()).result

run(async person => {
  for (const s of [callback, meteo, hooks]) await new Promise(r => s.listen(0, '127.0.0.1', r))
  await down()
  await up({ APEX_APPS: 'openspaces', APEX_DOMAIN: 'apex.localhost', EVENT_LATITUDE: '39.74', EVENT_LONGITUDE: '-105.0', WEATHER_URL: `http://127.0.0.1:${meteo.address().port}/v1/forecast` })
  sql(`TRUNCATE openspaces.discussions, openspaces.topic_votes, openspaces.discussion_events, openspaces.confirmed_actions, openspaces.activities, openspaces.activity_interest,
      openspaces.hackathon_projects, openspaces.hackathon_project_members, openspaces.lightning_talks CASCADE;
    DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com';
    INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'app:openspaces', 'test')`)

  // What a client finds at each address: each its own resource.
  for (const [url, host] of [[SUB, 'openspaces.localhost'], [APEX, 'openspaces.apex.localhost']]) {
    const bare = await post(url, '', { jsonrpc: '2.0', id: 1, method: 'tools/list' })
    check(`${host}: no token, 401 pointing at its own metadata`, bare.status === 401 && bare.headers.get('www-authenticate').includes(`resource_metadata="http://${host}:${PORT}/.well-known/oauth-protected-resource`), bare.headers.get('www-authenticate'))
    const m = await (await fetch(`http://${host}:${PORT}/.well-known/oauth-protected-resource/mcp`)).json()
    check(`${host}: the resource is this address's`, m.resource === url && m.authorization_servers[0] === AUTH, m)
  }

  // Cy, signed in but without the grant: a token, and nothing for it.
  const cyPage = await person('auth', '')
  const cy = await authorize(cyPage, CY, SUB)
  const cyList = await post(SUB, cy.token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })
  const cyBody = await cyList.json()
  check('no grant: 403, saying why', cyList.status === 403 && cyBody.error === 'forbidden' && /isn't approved for OpenSpaces yet/.test(cyBody.error_description), cyBody)
  check('no grant: no events either', (await modern(SUB, cy.token, 'events/poll', { name: 'topic.proposed', arguments: {}, cursor: null }, 'topic.proposed')).status === 403)
  const cyHome = await authorize(cyPage, CY, HOME, ['openspaces_write'])
  const cyCall = await call(HOME, cyHome.token, 'openspaces_list_topics')
  check('no grant: at the bare domain, refused as the Scala host was', cyCall.isError && cyCall.text.includes('App refused or could not complete the request (HTTP 403).'), cyCall.raw)
  check('nor can she write there', (await call(HOME, cyHome.token, 'openspaces_propose_topic', { title: 'Let me in please' })).isError)

  // Bo, reads only.
  const boPage = await person('openspaces', BO)
  const boReads = await authorize(boPage, BO, SUB)
  const names = async c => (await c.listTools()).tools.map(t => t.name)
  const readNames = await names(boReads.client)
  check('reads only: the eleven reads', readNames.join() === 'show_schedule,schedule_state,live_ticket,my_schedule,find_topics,list_topics,get_schedule,weather_forecast,list_activities,list_lightning_talks,list_hackathon_projects', readNames)
  const sneak = await call(SUB, boReads.token, 'propose_topic', { title: 'Not allowed here' })
  check('a write not allowed: refused, nothing written', sneak.isError && sql(`SELECT count(*) FROM openspaces.discussions`) === '0', sneak.raw)

  // Bo, allowed to act for him.
  const bo = await authorize(boPage, BO, SUB, ['openspaces_write'])
  check('with writes: 32 tools', (await names(bo.client)).length === 32)
  const schedule = (await bo.client.callTool({ name: 'get_schedule', arguments: {} })).structuredContent
  const day = schedule.days[0], first = day.times[0], second = day.times[1]
  check('get_schedule: days, times and rooms', day.day.match(/^\d{4}-\d\d-\d\d$/) && first.rooms.length > 1 && 'capacity' in first.rooms[0], schedule.days[0])

  const proposed = await call(SUB, bo.token, 'propose_topic', { title: 'Naming things well' })
  const topic = idIn(proposed.raw)
  check('propose_topic: done, with its id', proposed.data?.done === true && topic > 0n && proposed.data.message === 'Proposed "Naming things well".', proposed.raw)
  check('the same rows the page writes, both logs', sql(`SELECT count(*) FROM openspaces.discussions WHERE id = ${topic} AND deleted_at IS NULL`) === '1'
    && sql(`SELECT count(*) FROM openspaces.discussion_events WHERE topic_id = ${topic}`) === '1' && sql(`SELECT count(*) FROM openspaces.confirmed_actions WHERE action_type = 'AddResult'`) === '1')
  check('too short: the rule says why', (await call(SUB, bo.token, 'propose_topic', { title: 'Hi' })).isError)
  const found = (await bo.client.callTool({ name: 'find_topics', arguments: { query: 'NAMING well' } })).structuredContent
  check('find_topics: every word, any case', found.topics.length === 1 && found.topics[0].title === 'Naming things well' && found.topics[0].interested === 1, found)
  check('vote_on_topic', (await call(SUB, bo.token, 'vote_on_topic', { topicId: topic, interested: true })).data?.done === true)
  check('rename_topic', (await call(SUB, bo.token, 'rename_topic', { topicId: topic, title: 'Naming things better' })).data?.done === true && sql(`SELECT topic FROM openspaces.discussions WHERE id = ${topic}`) === 'Naming things better')
  const room = first.rooms[0].room
  const placed = await call(SUB, bo.token, 'schedule_topic', { topicId: topic, day: day.day, start: first.start, room })
  check('schedule_topic: in the room', placed.data?.done === true && sql(`SELECT r.name FROM openspaces.discussions d JOIN openspaces.time_slots s ON s.id = d.time_slot_id JOIN openspaces.rooms r ON r.id = s.room_id WHERE d.id = ${topic}`) === room, placed.raw)
  const noRoom = await call(SUB, bo.token, 'schedule_topic', { topicId: topic, day: day.day, start: first.start, room: 'Nowhere' })
  check('schedule_topic: a room that is not one, named', noRoom.isError && noRoom.text.startsWith('No room called Nowhere. Rooms: '), noRoom.text)
  const other = idIn((await call(SUB, bo.token, 'propose_topic', { title: 'Second topic here' })).raw)
  const taken = await call(SUB, bo.token, 'schedule_topic', { topicId: other, day: day.day, start: first.start, room })
  check('schedule_topic: taken, use swap_topics', taken.isError && /is already there\. Use swap_topics/.test(taken.text), taken.text)
  await call(SUB, bo.token, 'schedule_topic', { topicId: other, day: day.day, start: second.start, room })
  check('swap_topics', (await call(SUB, bo.token, 'swap_topics', { topicId1: topic, topicId2: other })).data?.done === true)
  check('unschedule_topic', (await call(SUB, bo.token, 'unschedule_topic', { topicId: other })).data?.done === true && sql(`SELECT coalesce(time_slot_id, 0) FROM openspaces.discussions WHERE id = ${other}`) === '0')
  const lockBo = await call(SUB, bo.token, 'lock_topic_time', { topicId: topic, locked: true })
  check('lock_topic_time: not for Bo', lockBo.data?.done === false && lockBo.data.message.startsWith('Not allowed:'), lockBo.raw)
  check('set_chaos: not for Bo', (await call(SUB, bo.token, 'set_chaos', { mode: 'full', on: true })).isError)
  check('draw_lightning_talks: not for Bo', (await call(SUB, bo.token, 'draw_lightning_talks')).data?.message?.startsWith('Not allowed:'))

  const made = await call(SUB, bo.token, 'create_activity', { description: 'Snowshoe hike from the lodge', time: `${day.day}T19:30` })
  const activity = idIn(made.raw)
  check('create_activity: done, with its id', made.data?.done === true && activity > 0n && sql(`SELECT count(*) FROM openspaces.confirmed_actions WHERE entity_type = 'Activity' AND action_type = 'Created'`) === '1', made.raw)
  const outside = await call(SUB, bo.token, 'create_activity', { description: 'Too early for anyone', time: '2001-01-01T09:00' })
  check("create_activity: a time that isn't during the event", outside.data?.done === false && outside.data.message === "2001-01-01T09:00 isn't during the event. get_schedule lists its days.", outside.raw)
  check('update_activity', (await call(SUB, bo.token, 'update_activity', { activityId: activity, description: 'Snowshoe hike, then cocoa' })).data?.done === true)
  check('set_activity_interest: joining one he is in already', (await call(SUB, bo.token, 'set_activity_interest', { activityId: activity, interested: true })).data?.done === true)
  const listed = (await bo.client.callTool({ name: 'list_activities', arguments: {} })).structuredContent
  check('list_activities: the change, and no emails', listed.activities[0].description === 'Snowshoe hike, then cocoa' && !JSON.stringify(listed).includes('@'), listed)
  // A creator can be missing from the older interest rows. All four readers must still count them once.
  async function onlyCreator(label, description, name, login) {
    const read = async name => (await bo.client.callTool({ name, arguments: {} })).structuredContent
    const page = (await (await boPage.api('GET', '/api/event')).json()).activities.find(a => a.text === description)
    const list = (await read('list_activities')).activities.find(a => a.description === description)
    const snap = (await read('schedule_state')).activities.find(a => a.description === description)
    check(`${label}: page`, page.people.join() === name && page.mine === (login === BO), page)
    check(`${label}: tool`, list.members.join() === name, list)
    check(`${label}: snapshot`, snap.creator === login && snap.members.length === 1 && snap.members[0].person === login, snap)
    check(`${label}: summary`, (await read('show_schedule')).schedule.includes(`${description} (1 going)`))
  }
  await onlyCreator('explicit interest', listed.activities[0].description, 'Bo', BO)
  sql(`DELETE FROM openspaces.activity_interest WHERE activity_id = ${activity} AND github_username = '${BO}'`)
  await onlyCreator('implicit interest', listed.activities[0].description, 'Bo', BO)
  check('set_lightning_talk', (await call(SUB, bo.token, 'set_lightning_talk', { participating: true })).data?.done === true)
  const project = idIn((await call(SUB, bo.token, 'create_hackathon_project', { title: 'Better maps' })).raw)
  check('create_hackathon_project', project > 0n && sql(`SELECT count(*) FROM openspaces.hackathon_projects WHERE id = ${project}`) === '1')
  check('rename_hackathon_project', (await call(SUB, bo.token, 'rename_hackathon_project', { projectId: project, title: 'Even better maps' })).data?.done === true)
  const mine = (await bo.client.callTool({ name: 'my_schedule', arguments: {} })).structuredContent
  check('my_schedule: all of it', mine.facilitating.length === 2 && mine.activities.length === 1 && mine.lightningTalk && mine.hackathonProject.title === 'Even better maps', mine)
  check('leave_hackathon_project', (await call(SUB, bo.token, 'leave_hackathon_project', { projectId: project })).data?.done !== undefined)
  check('delete_activity', (await call(SUB, bo.token, 'delete_activity', { activityId: activity })).data?.done === true && sql(`SELECT count(*) FROM openspaces.activities WHERE id = ${activity} AND deleted_at IS NULL`) === '0')
  const share = await call(SUB, bo.token, 'share_location', { latitude: 39.74, longitude: -105.0 })
  check('share_location: on the page\'s map', share.data?.done === true && (await (await boPage.api('GET', '/api/event/where')).text()).includes('"mine"'), share.raw)
  check('share_location: out of range', (await call(SUB, bo.token, 'share_location', { latitude: 91, longitude: 0 })).text === 'Latitude must be -90 to 90 and longitude -180 to 180.')
  check('stop_sharing_location', (await call(SUB, bo.token, 'stop_sharing_location')).data?.done === true)
  const weather = (await bo.client.callTool({ name: 'weather_forecast', arguments: { start: '2026-03-03', days: 2 } })).structuredContent
  check('weather_forecast: Open-Meteo, as the Scala app asks it', weather.days[0].conditions === 'snow' && weather.days[1].lowF === undefined && asked.get('temperature_unit') === 'fahrenheit' && asked.get('end_date') === '2026-03-04' && asked.get('timezone') === 'America/Denver', weather)
  check('weather_forecast: not a date', (await call(SUB, bo.token, 'weather_forecast', { start: 'soon' })).text === 'Not an ISO date: soon')

  // The view.
  const shown = await bo.client.callTool({ name: 'show_schedule', arguments: {} })
  check('show_schedule: the Markdown, and the same for the view', shown.content[0].text.startsWith('# OpenSpaces schedule') && shown.content[0].text.includes('Naming things better') && shown.structuredContent.schedule === shown.content[0].text, shown)
  const tools = (await bo.client.listTools()).tools
  check('show_schedule: shown in its view, an entry point', tools[0]._meta?.ui?.resourceUri === 'ui://openspaces/schedule' && tools[0]._meta.ui.entrypoints?.length === 1, tools[0]._meta)
  check('schedule_state: for the view only', tools[1]._meta?.ui?.visibility?.join() === 'app')
  const state = (await bo.client.callTool({ name: 'schedule_state', arguments: {} })).structuredContent
  // The Scala app's ScheduleSnapshot, as its WebSocket codecs write it.
  check("schedule_state: the Scala app's ScheduleSnapshot", Object.keys(state).join() === 'you,slots,discussions,activities,lightningTalks' && state.you === BO, Object.keys(state))
  const grid = state.slots[0], placedTopic = state.discussions.find(d => d.topic === 'Naming things better')
  check('schedule_state: days of times of rooms', /^\d{4}-\d\d-\d\d$/.test(grid.date) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(grid.slots[0].time.startTime) && Number.isInteger(grid.slots[0].rooms[0].capacity), grid.slots[0])
  check('schedule_state: a discussion as Scala writes one', placedTopic && placedTopic.roomSlot.room.name === room && placedTopic.lockedTimeslot === false && placedTopic.glyphicon.name
    && placedTopic.interestedParties[0].position === 'Interested' && Number.isInteger(placedTopic.interestedParties[0].firstVotedAtEpochMs) && Number.isInteger(placedTopic.createdAtEpochMs) && !('slackThreadUrl' in placedTopic), placedTopic)
  check('schedule_state: no one else\'s email', !JSON.stringify(state).replaceAll(BO, '').includes('@'), state)
  check('schedule_state: lightning talks, with no seat yet', state.lightningTalks.length === 1 && state.lightningTalks[0].speaker === BO && !state.lightningTalks[0].speakerDisplayName.includes('@') && !('assignment' in state.lightningTalks[0]), state.lightningTalks)

  // live_ticket: the app's own event stream, from a frame with no cookie of ours.
  const ticket = (await bo.client.callTool({ name: 'live_ticket', arguments: {} })).structuredContent
  check('live_ticket: a ticket and where to present it', ticket.ticket && ticket.url === `http://openspaces.localhost:${PORT}/api/event/live`, ticket)
  check('a ticket that is not one: refused', (await fetch(`${ticket.url}?ticket=nope`)).status === 403)
  const liveCtl = new AbortController(), liveSaid = []
  const liveStream = await fetch(`${ticket.url}?ticket=${encodeURIComponent(ticket.ticket)}`, { signal: liveCtl.signal, headers: { Origin: 'https://claude.ai' } })
  check('live_ticket: the stream opens without a cookie, for any origin', liveStream.status === 200 && liveStream.headers.get('access-control-allow-origin') === '*', liveStream.status)
  ;(async () => { const dec = new TextDecoder(); try { for await (const chunk of liveStream.body) liveSaid.push(dec.decode(chunk)) } catch {} })()
  await until('the stream says hello', () => liveSaid.join('').includes('event: changed'))
  const heardBefore = liveSaid.length
  await call(SUB, bo.token, 'vote_on_topic', { topicId: other, interested: true })
  await until('a change is told', () => liveSaid.slice(heardBefore).join('').includes('event: changed'))
  check('only that something changed', !liveSaid.join('').includes('Second topic here'))
  liveCtl.abort()
  const view = (await bo.client.readResource({ uri: 'ui://openspaces/schedule' })).contents[0]
  check('the view: an MCP App, allowed both addresses and GitHub avatars', view.mimeType === 'text/html;profile=mcp-app' && view.text.includes('ui/initialize') && view._meta.ui.prefersBorder === true
    && ['http://openspaces.localhost:' + PORT, 'http://openspaces.apex.localhost:' + PORT, 'https://avatars.githubusercontent.com'].every(d => view._meta.ui.csp.resourceDomains.includes(d)), view._meta)

  // A write through MCP racing the same change through the page: the same lock, so exactly one gets the room.
  const ana = await person('openspaces', ANA)
  for (let round = 0; round < 3; round++) {
    const free = sql(`SELECT to_char(s.start_time, 'YYYY-MM-DD') || ' ' || to_char(s.start_time, 'HH24:MI') || ' ' || s.id || ' ' || r.name FROM openspaces.time_slots s JOIN openspaces.rooms r ON r.id = s.room_id
      WHERE NOT EXISTS (SELECT 1 FROM openspaces.discussions d WHERE d.time_slot_id = s.id AND d.deleted_at IS NULL) ORDER BY s.start_time DESC, s.id LIMIT 1`).split(' ')
    const [d, start, slot] = free, name = free.slice(3).join(' ')
    const viaMcp = idIn((await call(SUB, bo.token, 'propose_topic', { title: `Agent topic ${round}` })).raw)
    check(`race ${round}: a topic proposed on the page`, (await ana.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: `Page topic ${round}`, slot: 0 })).status() === 200)
    const viaPage = sql(`SELECT id FROM openspaces.discussions WHERE topic = 'Page topic ${round}'`)
    const [agent, page] = await Promise.all([
      call(SUB, bo.token, 'schedule_topic', { topicId: viaMcp, day: d, start, room: name }),
      ana.api('PUT', `/api/event/topics/${viaPage}/slot`, { from: 0, to: Number(slot) }),
    ])
    const agentWon = agent.data?.done === true, pageWon = page.status() === 200
    check(`race ${round}: exactly one gets the room`, agentWon !== pageWon && sql(`SELECT count(*) FROM openspaces.discussions WHERE time_slot_id = ${slot} AND deleted_at IS NULL`) === '1', { agent: agent.raw, page: page.status() })
  }

  // Events: poll.
  const listedEvents = (await (await modern(SUB, bo.token, 'events/list', {})).json()).result
  check('events/list: the three, by poll, push and webhook', listedEvents.events.map(e => e.name).join() === 'topic.schedule_changed,topic.proposed,activity.created' && listedEvents.events[0].delivery.join() === 'poll,push,webhook', listedEvents)
  const start = await poll(bo.token, 'topic.proposed', null)
  check('poll with no cursor: where it is now, no events', start.events.length === 0 && typeof start.cursor === 'string', start)
  const moved = await poll(bo.token, 'topic.schedule_changed', '0', {})
  const ofTopic = moved.events.filter(e => e.data.title === 'Naming things better')
  check('schedule_changed: from the log, since the start', ofTopic.length >= 2 && ofTopic[0].data.to?.room === room && ofTopic[0].data.from === undefined && /^topic-\d+-\d{4}-\d\d-\d\dT\d\d:\d\d@/.test(ofTopic[0].eventId), moved.events.slice(0, 3))
  const filtered = await poll(bo.token, 'topic.schedule_changed', '0', { topicIds: [1] })
  check('schedule_changed: a topic filter', filtered.events.length === 0, filtered)
  const unscheduled = moved.events.find(e => e.eventId.endsWith('-unscheduled'))
  check('schedule_changed: taken off the schedule', unscheduled && unscheduled.data.to === undefined && unscheduled.data.from, unscheduled)
  await call(SUB, bo.token, 'propose_topic', { title: 'Heard by a poll' })
  const heard = await poll(bo.token, 'topic.proposed', start.cursor)
  check('topic.proposed: the new one, after the cursor', heard.events.length === 1 && heard.events[0].data.title === 'Heard by a poll' && /^topic-\d+-proposed$/.test(heard.events[0].eventId) && heard.cursor !== start.cursor, heard)

  // Push: a stream that hears a topic proposed on the page.
  const ctl = new AbortController()
  const stream = await fetch(SUB, { method: 'POST', signal: ctl.signal, body: exact({ jsonrpc: '2.0', id: 77, method: 'events/stream', params: { name: 'topic.proposed', arguments: {}, cursor: heard.cursor, _meta: meta } }),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': MODERN, 'Mcp-Method': 'events/stream', 'Mcp-Name': 'topic.proposed', Authorization: `Bearer ${bo.token}` } })
  check('events/stream: an event stream', stream.status === 200 && stream.headers.get('content-type').startsWith('text/event-stream'), stream.status)
  const pushed = []
  ;(async () => { const dec = new TextDecoder(); let buf = ''; try { for await (const chunk of stream.body) { buf += dec.decode(chunk); for (const m of buf.matchAll(/^data: ?(.*)$/gm)) pushed.push(m[1]); buf = buf.slice(buf.lastIndexOf('\n') + 1) } } catch {} })()
  await until('the stream is active', () => pushed.some(p => p.includes('notifications/events/active')))
  check('proposed on the page', (await ana.api('POST', '/api/event/topics', { id: crypto.randomUUID(), title: 'Heard by a push', slot: 0 })).status() === 200)
  await until('pushed to the agent', () => pushed.some(p => p.includes('Heard by a push') && p.includes('notifications/events/event')))
  ctl.abort()

  // Webhooks: verified, then delivered.
  const secret = 'whsec_' + crypto.randomBytes(32).toString('base64')
  const now = await poll(bo.token, 'activity.created', null)
  const sub = await (await modern(SUB, bo.token, 'events/subscribe', { name: 'activity.created', arguments: {}, cursor: now.cursor, delivery: { mode: 'webhook', url: `http://127.0.0.1:${hooks.address().port}/hook`, secret } }, 'activity.created')).json()
  check('events/subscribe: granted after the endpoint answered', sub.result?.id && hooked.some(h => h.msg.type === 'verification'), sub)
  const dinner = idIn((await call(SUB, bo.token, 'create_activity', { description: 'Webhook dinner', time: `${day.day}T18:00` })).raw)
  const delivered = await until('the webhook delivered', () => hooked.find(h => h.body.includes('Webhook dinner')))
  check('signed, as Standard Webhooks', delivered.headers['webhook-signature']?.startsWith('v1,') && delivered.headers['webhook-id'], delivered.headers)

  check('join on the page', (await ana.api('PUT', `/api/event/activities/${dinner}/interest`, { interested: true })).status() === 200)
  check('hand over through MCP', (await call(SUB, bo.token, 'set_activity_interest', { activityId: dinner, interested: false })).data?.done === true)
  await onlyCreator('after handover', 'Webhook dinner', 'Ana', 'Ana')
  const dinnerState = () => sql(`SELECT description, deleted_at IS NULL,
    (SELECT count(*) FROM openspaces.confirmed_actions WHERE entity_type = 'Activity')
    FROM openspaces.activities WHERE id = ${dinner}`)
  const beforeRefusals = dinnerState()
  const edit = { activityId: dinner, description: 'Changed dinner' }
  check('read-only consent cannot edit activities', (await call(SUB, boReads.token, 'update_activity', edit)).isError)
  check('former owner cannot edit', (await call(SUB, bo.token, 'update_activity', edit)).data?.done === false)
  check('former owner cannot delete', (await call(SUB, bo.token, 'delete_activity', { activityId: dinner })).data?.done === false)
  check('refusals leave the activity and its log alone', dinnerState() === beforeRefusals)

  // Ana, an admin, at the parent domain's address: a token for that address alone.
  const anaApex = await authorize(ana, ANA, APEX, ['openspaces_write'])
  check('at the parent domain: her tools', (await names(anaApex.client)).length === 32)
  check("that address's token isn't the usual address's", (await post(SUB, anaApex.token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 401)
  check('nor the other way', (await post(APEX, bo.token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 401)
  check('the connection keeps the address asked for', sql(`SELECT resource FROM mcp.connections WHERE email = '${ANA}' ORDER BY created_at DESC LIMIT 1`) === APEX)
  const lockedNow = () => sql(`SELECT is_locked_timeslot FROM openspaces.discussions WHERE id = ${topic}`)
  const lockAna = await call(APEX, anaApex.token, 'lock_topic_time', { topicId: topic, locked: true })
  check('lock_topic_time: an admin locks it', lockAna.data?.done === true && lockAna.data.message === 'Locked "Naming things better".' && lockedNow() === 't', lockAna.raw)
  check('lock_topic_time: both logs, as the Scala app writes them', sql(`SELECT count(*) FROM openspaces.discussion_events WHERE topic_id = ${topic} AND event_type = 'SetLockedTimeslot'`) === '1'
    && sql(`SELECT payload->'SetLockedTimeslot'->>'lockedTimeslot' FROM openspaces.confirmed_actions WHERE action_type = 'SetLockedTimeslot' AND actor IS NULL`) === 'true')
  check('lock_topic_time: the view sees it', (await anaApex.client.callTool({ name: 'schedule_state', arguments: {} })).structuredContent.discussions.find(d => d.topic === 'Naming things better').lockedTimeslot === true)
  check('lock_topic_time: again, no change', (await call(APEX, anaApex.token, 'lock_topic_time', { topicId: topic, locked: true })).data?.done === true && lockedNow() === 't')
  const unplaced = await call(APEX, anaApex.token, 'lock_topic_time', { topicId: other, locked: true })
  check("lock_topic_time: a topic with no place can't be", !unplaced.data?.done && sql(`SELECT is_locked_timeslot FROM openspaces.discussions WHERE id = ${other}`) === 'f', unplaced.raw)
  check('lock_topic_time: unlocked', (await call(APEX, anaApex.token, 'lock_topic_time', { topicId: topic, locked: false })).data?.done === true && lockedNow() === 'f')
  const chaos = await call(APEX, anaApex.token, 'set_chaos', { mode: 'hackathon', on: false })
  check('set_chaos: an admin may switch it off', chaos.data?.hackathon === false && chaos.data.schedule === false, chaos.raw)
  const noChaos = await call(APEX, anaApex.token, 'set_chaos', { mode: 'schedule', on: true })
  check('set_chaos: nothing starts without OPENSPACES_CHAOS=on', noChaos.isError && noChaos.text.includes('OPENSPACES_CHAOS=on'), noChaos.raw)
  const anaVote = await call(APEX, anaApex.token, 'vote_on_topic', { topicId: topic, interested: true })
  check('a write at the parent domain', anaVote.data?.done === true && sql(`SELECT count(*) FROM openspaces.topic_votes WHERE topic_id = ${topic}`) === '2', anaVote.raw)

  // The bare domain: OpenSpaces' tools prefixed, and its writes reachable with the one box (the Scala app's never were).
  const boHome = await authorize(boPage, BO, HOME, ['openspaces_write'])
  const homeNames = await names(boHome.client)
  check('bare domain: its reads, tools and writes', ['openspaces_show_schedule', 'openspaces_get_schedule', 'openspaces_find_topics', 'openspaces_propose_topic', 'openspaces_weather_forecast'].every(n => homeNames.includes(n)) && !homeNames.includes('openspaces_set_chaos'), homeNames)
  const homeWrite = await call(HOME, boHome.token, 'openspaces_propose_topic', { title: 'From the bare domain' })
  check('bare domain: a write, done', JSON.parse(homeWrite.text).done === true && sql(`SELECT count(*) FROM openspaces.discussions WHERE topic = 'From the bare domain'`) === '1', homeWrite.raw)
  const homeVote = await call(HOME, boHome.token, 'openspaces_vote_on_topic', { topicId: String(topic), interested: 'false' })
  check('bare domain: text arguments typed again', !homeVote.isError, homeVote.raw)
  check('bare domain: a number that is none', (await call(HOME, boHome.token, 'openspaces_vote_on_topic', { topicId: 'x', interested: 'true' })).text === 'topicId must be a whole number.')
  const viaRead = await call(HOME, boHome.token, 'read_app', { app: 'openspaces', tool: 'list_topics' })
  check('read_app: list_topics', viaRead.text.includes('"topics":['), viaRead.raw)
  const homeTools = (await boHome.client.listTools()).tools
  check('get_schedule shown in the view here too', homeTools.find(t => t.name === 'openspaces_get_schedule')?._meta?.ui?.resourceUri === 'ui://openspaces/schedule')
  check('and the view is served here', (await boHome.client.readResource({ uri: 'ui://openspaces/schedule' })).contents[0].text.includes('openspaces_schedule_state'))
  const boReadsHome = await authorize(boPage, BO, HOME)
  check('bare domain without the box: no writes', !(await names(boReadsHome.client)).includes('openspaces_propose_topic'))

  // get_my_location: only with its box, and only a fix shared at /auth/location.
  const anaHomeNoLoc = await authorize(ana, ANA, HOME)
  check('no location box: no get_my_location', !(await names(anaHomeNoLoc.client)).includes('get_my_location'))
  const anaHome = await authorize(ana, ANA, HOME, ['location'])
  check('with it: listed first after the directory', (await names(anaHome.client)).includes('get_my_location'))
  const none = await call(HOME, anaHome.token, 'get_my_location')
  check('no fix yet: where to share one', none.isError && none.text === `No recent fix for a…@example.com. Use that account at http://localhost:${PORT}/auth/location`, none.text)
  await ana.goto(`http://localhost:${PORT}/auth/signin?return=%2Fauth%2Flocation`)
  if (await ana.locator('form[action^="/dev-login"]').count()) { await ana.fill('form[action^="/dev-login"] input', ANA); await ana.click('form[action^="/dev-login"] button') }
  await ana.goto(`http://localhost:${PORT}/auth/location`)
  await until('the sharing page', async () => (await ana.locator('#once').count()) === 1)
  const shared = await ana.evaluate(async () => {
    const version = document.getElementById('status').dataset.version
    const r = await fetch('/api/location/once', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Location-Version': version }, body: JSON.stringify({ latitude: 39.7392, longitude: -104.9903, accuracy: 15, captured: Math.floor(Date.now() / 1000) }) })
    return [r.status, await r.text()]
  })
  check('shared once', shared[0] === 200 && JSON.parse(shared[1]).expiresAt, shared)
  const fix = JSON.parse((await call(HOME, anaHome.token, 'get_my_location')).text)
  check('get_my_location: her fix', fix.latitude === 39.7392 && fix.accuracyMeters === 15 && /Z$/.test(fix.capturedAt) && /Z$/.test(fix.expiresAt), fix)
  check('a stale version is refused', (await ana.evaluate(async () => (await fetch('/api/location/once', { method: 'POST', headers: { 'X-Location-Version': 'old' }, body: '{}' })).status)) === 409)
  check('"until I turn it off" needs its confirmation', (await ana.evaluate(async () => (await fetch('/api/location/always', { method: 'POST', headers: { 'X-Location-Version': document.getElementById('status').dataset.version }, body: '{}' })).status)) === 403)
  const cleared = await ana.evaluate(async () => (await fetch('/api/location/clear', { method: 'POST', headers: { 'X-Location-Version': document.getElementById('status').dataset.clear }, body: '{}' })).status)
  check('cleared', cleared === 200 && (await call(HOME, anaHome.token, 'get_my_location')).isError)

  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())

  // Schedule mode, on a server told OPENSPACES_CHAOS=on: "system" moves, swaps and unschedules through the same checks and logs.
  await down()
  await up({ OPENSPACES_CHAOS: 'on' })
  check('set_chaos: not for Bo there either', (await call(SUB, bo.token, 'set_chaos', { mode: 'schedule', on: true })).isError)
  const before = Number(sql(`SELECT count(*) FROM openspaces.discussion_events WHERE actor = 'system'`))
  const started = await call(APEX, anaApex.token, 'set_chaos', { mode: 'schedule', on: true })
  check('set_chaos: schedule mode on', started.data?.schedule === true && started.data.full === false && started.data.hackathon === false, started.raw)
  await until('schedule mode makes a change', () => Number(sql(`SELECT count(*) FROM openspaces.discussion_events WHERE actor = 'system' AND event_type IN ('SetRoomSlot', 'SwapTopics')`)) > before, 45000)
  const stopped = await call(APEX, anaApex.token, 'set_chaos', { mode: 'schedule', on: false })
  check('set_chaos: schedule mode off', stopped.data?.schedule === false, stopped.raw)
  check('every slot holds one topic at most', sql(`SELECT count(*) FROM (SELECT time_slot_id FROM openspaces.discussions WHERE deleted_at IS NULL AND time_slot_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) x`) === '0')
  sql(`DELETE FROM auth.grants WHERE email = '${BO}' AND target = 'app:openspaces'`)
  const beforeRevoked = dinnerState()
  for (const [name, args] of [['list_activities', {}], ['set_activity_interest', { activityId: dinner, interested: true }]]) {
    const r = await post(SUB, bo.token, { jsonrpc: '2.0', id: ids++, method: 'tools/call', params: { name, arguments: args } })
    check(`revoked grant blocks ${name} with an existing token`, r.status === 403, r.status)
  }
  check('revocation prevents rejoining', dinnerState() === beforeRevoked && sql(`SELECT count(*) FROM openspaces.activity_interest WHERE activity_id = ${dinner} AND github_username = '${BO}'`) === '0')
  check('nothing went wrong in schedule mode', serverErrors().length === 0, serverErrors())
})
