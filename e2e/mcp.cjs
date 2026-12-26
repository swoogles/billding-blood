// MCP as Claude reaches it: the TypeScript SDK's own client finds the auth site from Sayings' /mcp, registers, sends a
// browser through sign-in and the consent page, trades the code, then lists and calls tools. Who has no grant is turned
// away; a write needs its box ticked; a token works at one MCP only; turning a connection off, or taking the grant back,
// stops it. Needs the SDK, at MCP_CLIENT if it isn't in out/mcp-client (npm i @modelcontextprotocol/client there).
const path = require('path'), http = require('http')
const { run, sql, check, until, PORT } = require('./harness.cjs')
const sdk = require(process.env.MCP_CLIENT ?? path.join(__dirname, '../out/mcp-client/node_modules/@modelcontextprotocol/client'))
const { Client, StreamableHTTPClientTransport, UnauthorizedError } = sdk

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, BO = `bo@${at}`, CY = `cy@${at}`
const FAMILY = '6f1d3a52-0000-4000-8000-' + n.padStart(12, '0'), SAID = 'The moon is following us.'
const AUTH = `http://auth.localhost:${PORT}`, mcpAt = app => `http://${app ? `${app}.` : ''}localhost:${PORT}/mcp`

// Where the browser is sent back with the code, as Claude Code's own loopback listener.
const answers = []
const callback = http.createServer((q, r) => { answers.push(new URL(q.url, 'http://x').searchParams); r.end('done') })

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

const connected = async (url, provider) => {
  const client = new Client({ name: 'billding-e2e', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { authProvider: provider }))
  return client
}

// Through the consent page in `page`'s browser, signing in as `email` if it isn't yet. The callback's answer, and once
// approved a connected client.
async function authorize(page, email, app, allow = []) {
  const provider = new Provider(`Test client ${answers.length}`), url = mcpAt(app)
  const transport = new StreamableHTTPClientTransport(new URL(url), { authProvider: provider })
  let refused
  try { await new Client({ name: 'billding-e2e', version: '1.0.0' }).connect(transport) } catch (e) { refused = e }
  check(`${app || 'the bare domain'}: no token, sent to authorize`, refused instanceof UnauthorizedError && provider.sent?.href.startsWith(`${AUTH}/oauth/authorize?`), String(refused))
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
  if (answer.get('error')) return { answer, provider }
  await transport.finishAuth(answer)
  return { answer, provider, client: await connected(url, provider) }
}

const text = r => r.content?.map(c => c.text).join('') ?? ''
const names = async client => (await client.listTools()).tools.map(t => t.name).sort().join(',')
// Just the tools whose names start with `prefix`: the bare domain lists every app's.
const named = async (client, prefix) => (await names(client)).split(',').filter(n => n.startsWith(prefix)).join(',')
const raw = (url, token, body, version = '2025-11-25') => fetch(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': version, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
})

run(async person => {
  await new Promise(r => callback.listen(0, '127.0.0.1', r))
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'group:family', 'test'), ('${BO}', 'group:family', 'test') ON CONFLICT DO NOTHING`)
  sql(`INSERT INTO sayings.families (id, name, created_by) VALUES ('${FAMILY}', 'Lunas ${n}', '${ANA}');
       INSERT INTO sayings.members (family_id, email) VALUES ('${FAMILY}', '${ANA}');
       INSERT INTO sayings.children (id, family_id, name) VALUES (gen_random_uuid(), '${FAMILY}', 'Sol');
       INSERT INTO sayings.entries (id, text, author_email, author_name, family_id) VALUES (gen_random_uuid(), '${SAID}', '${ANA}', 'Ana', '${FAMILY}')`)

  // What a client finds before it has anything.
  const bare = await raw(mcpAt('sayings'), '', { jsonrpc: '2.0', id: 1, method: 'tools/list' })
  check('no token: 401, pointing at the resource metadata', bare.status === 401 && /resource_metadata="http:\/\/sayings\.localhost:\d+\/\.well-known\/oauth-protected-resource/.test(bare.headers.get('www-authenticate')), bare.headers.get('www-authenticate'))
  const meta = await (await fetch(`http://sayings.localhost:${PORT}/.well-known/oauth-protected-resource/mcp`)).json()
  check('the resource names its auth server', meta.resource === mcpAt('sayings') && meta.authorization_servers?.[0] === AUTH, meta)
  check('no stream to GET', (await fetch(mcpAt('sayings'))).status === 405)
  check('no MCP where an app has no tools', (await raw(mcpAt('physics'), 'x', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 404)

  // Ana, reads only.
  const ana = await person('auth', '')
  const reads = await authorize(ana, ANA, 'sayings')
  check('approved with reads only', reads.client && reads.answer.get('iss') === AUTH, [...reads.answer])
  check('a write not ticked is not listed', await names(reads.client) === 'list_sayings,my_families', await names(reads.client))
  const families = JSON.parse(text(await reads.client.callTool({ name: 'my_families', arguments: {} })))
  check('my_families: her family', families.length === 1 && families[0].id === FAMILY && families[0].count === 1, families)
  const sayings = JSON.parse(text(await reads.client.callTool({ name: 'list_sayings', arguments: { id: FAMILY } })))
  check("list_sayings: the family's sayings", sayings.length === 1 && sayings[0].text === SAID && sayings[0].mine === true, sayings)
  const notMine = await reads.client.callTool({ name: 'list_sayings', arguments: { id: '6f1d3a52-0000-4000-8000-ffffffffffff' } })
  check("another family's: no", notMine.isError && /No such family/.test(text(notMine)), notMine)
  const write = await reads.client.callTool({ name: 'add_saying', arguments: { text: 'Not allowed.' } })
  check('the write itself: refused', write.isError && /unavailable/.test(text(write)), write)
  check('and nothing written', sql(`SELECT count(*) FROM sayings.entries WHERE family_id = '${FAMILY}'`) === '1')

  // Ana again, allowing the write.
  const writes = await authorize(ana, ANA, 'sayings', ['sayings_add_saying'])
  check('signed in already: straight to consent', writes.client)
  check('with the write listed', await names(writes.client) === 'add_saying,list_sayings,my_families', await names(writes.client))
  const added = await writes.client.callTool({ name: 'add_saying', arguments: { text: 'Clouds are sky pillows.', speaker: 'sol' } })
  const saved = JSON.parse(text(added))
  check('add_saying: saved, by her', !added.isError && saved.submitter === 'Ana' && /^[0-9a-f-]{36}$/.test(saved.id), added)
  check('in her family, said by Sol', sql(`SELECT e.author_email || ' ' || c.name FROM sayings.entries e JOIN sayings.children c ON c.id = e.child_id WHERE e.id = '${saved.id}'`) === `${ANA} Sol`)
  const tooLong = await writes.client.callTool({ name: 'add_saying', arguments: { text: 'x'.repeat(5001) } })
  check('5001 characters: refused', tooLong.isError, tooLong)
  const extra = await writes.client.callTool({ name: 'add_saying', arguments: { text: 'hi', submitter: 'someone else' } })
  check('an input not in the schema: refused', extra.isError, extra)

  // A code works once.
  const again = await fetch(`${AUTH}/oauth/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: writes.answer.get('code'), client_id: writes.provider.client.client_id, redirect_uri: writes.provider.redirectUrl, code_verifier: writes.provider.verifier }) })
  check('a code traded twice: invalid_grant', again.status === 400 && (await again.json()).error === 'invalid_grant')

  // A token is for one MCP.
  const token = writes.provider.saved.access_token
  check('a Sayings token at the bare domain: 401', (await raw(mcpAt(''), token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 401)
  const older = await (await raw(mcpAt('sayings'), token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json()
  check('an older protocol version works too', older.result?.tools?.length === 3, older)

  // The bare domain: every app's tools she gets into, prefixed.
  const home = await authorize(ana, ANA, '')
  check('bare domain: list_apps, read_app and Sayings reads', (await names(home.client)).includes('cbbus_next_bus') && await named(home.client, 'sayings_') === 'sayings_list_sayings,sayings_my_families', await names(home.client))
  const apps = JSON.parse(text(await home.client.callTool({ name: 'list_apps', arguments: {} })))
  check('list_apps: Sayings at its own MCP', apps.find(a => a.app === 'sayings')?.endpoint === mcpAt('sayings'), apps)
  const viaRead = JSON.parse(text(await home.client.callTool({ name: 'read_app', arguments: { app: 'sayings', tool: 'list_sayings', id: FAMILY } })))
  check('read_app: the same sayings', viaRead.length === 2, viaRead)

  // Sayings lets in anyone signed in, as the Scala app's: Cy, in no family, connects but reads no one's sayings.
  const cy = await person('auth', '')
  const cyAt = await authorize(cy, CY, 'sayings')
  check('cy: in, with no families', cyAt.client && text(await cyAt.client.callTool({ name: 'my_families', arguments: {} })) === '[]')
  const peek = await cyAt.client.callTool({ name: 'list_sayings', arguments: { id: FAMILY } })
  check("cy: not Ana's family's sayings", peek.isError && /No such family/.test(text(peek)), peek)

  // An admin makes Sayings the family group's only: Cy, with no grant, is turned away at consent, and her token stops.
  sql(`INSERT INTO auth.app_policies (app, anyone, groups, set_by) VALUES ('sayings', false, '{family}', 'test')`)
  const denied = await authorize(cy, CY, 'sayings')
  check('no grant: access_denied, and no client', denied.answer.get('error') === 'access_denied' && !denied.client, [...denied.answer])
  check("no grant: the token she had, 403", (await raw(mcpAt('sayings'), cyAt.provider.saved.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 403)
  const cyHome = await authorize(cy, CY, '')
  check('no grant: nothing of Sayings at the bare domain', await named(cyHome.client, 'sayings_') === '' && (await names(cyHome.client)).includes('list_apps'), await names(cyHome.client))
  const sneak = await cyHome.client.callTool({ name: 'sayings_my_families', arguments: {} })
  check('nor by calling it', sneak.isError, sneak)
  check('Ana, in the group, still reads', !(await writes.client.callTool({ name: 'my_families', arguments: {} })).isError)

  // Bo's grant taken back: the next call is refused, and so is a refresh.
  const bo = await person('auth', '')
  const boAt = await authorize(bo, BO, 'sayings')
  check('bo connected', boAt.client && (await names(boAt.client)).includes('my_families'))
  sql(`DELETE FROM auth.grants WHERE email = '${BO}'`)
  const boToken = boAt.provider.saved.access_token
  check('grant taken back: 403', (await raw(mcpAt('sayings'), boToken, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 403)
  const boRefresh = await fetch(`${AUTH}/oauth/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: boAt.provider.saved.refresh_token, client_id: boAt.provider.client.client_id }) })
  check('and no refresh', boRefresh.status === 400 && (await boRefresh.json()).error === 'invalid_grant')

  // Ana turns the reads-only connection off on her page: its token, and its refresh, stop working.
  const readsToken = reads.provider.saved.access_token
  check('before: works', (await raw(mcpAt('sayings'), readsToken, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 200)
  await ana.goto(`${AUTH}/connections`)
  const listed = await ana.locator('li').allTextContents()
  check('her page lists her connections', listed.length === 3 && listed.some(l => /reads only/.test(l)) && listed.some(l => /sayings_add_saying/.test(l)), listed)
  await ana.locator('li', { hasText: reads.provider.name }).getByRole('button', { name: 'Turn off' }).click()
  await until('shown as off', async () => (await ana.locator('li', { hasText: reads.provider.name }).textContent()).includes('Turned off'))
  check('revoked: 401', (await raw(mcpAt('sayings'), readsToken, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 401)
  let after
  try { await reads.client.callTool({ name: 'my_families', arguments: {} }) } catch (e) { after = e }
  check('the SDK client: its refresh refused too', after && /access was revoked/.test(String(after)), String(after))
  check('the other connection still works', !(await writes.client.callTool({ name: 'my_families', arguments: {} })).isError)

  // A client giving up its own token (RFC 7009) turns its connection off too.
  const gaveUp = await fetch(`${AUTH}/oauth/revoke`, { method: 'POST', body: new URLSearchParams({ token: writes.provider.saved.refresh_token, client_id: writes.provider.client.client_id }) })
  check('revocation endpoint: 200', gaveUp.status === 200)
  check('and its token is refused', (await raw(mcpAt('sayings'), token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 401)
  check('both off in the database', sql(`SELECT count(*) FROM mcp.connections WHERE email = '${ANA}' AND revoked_at IS NOT NULL`) === '2')

  // ---- The read-only apps: lines, DistributedDiscussion, school, Secret Santa, TRMNL, CB Buses and Embouteillage ----
  const id = k => `6f1d3a52-000${k}-4000-8000-${n.padStart(12, '0')}`
  const SCRIPT = id(1), OTHERS = id(2), TALK = id(3), TALKER = id(4), DRAW = id(5), EXCHANGE = id(6)
  const year = Number(sql(`SELECT extract(year FROM now() AT TIME ZONE 'America/Denver')::int`))
  const json = r => JSON.parse(text(r))
  const call = (c, name, args = {}) => c.callTool({ name, arguments: args })
  sql(`INSERT INTO lines.scripts (id, owner, title, body) VALUES ('${SCRIPT}', '${ANA}', 'Act One', 'HAMLET: To be.'), ('${OTHERS}', '${CY}', 'Not hers', 'X: y.')`)
  sql(`INSERT INTO distributed_discussion.participants (id, email, display_name) VALUES ('${TALKER}', '${ANA}', 'Ana');
       INSERT INTO distributed_discussion.discussions (id, topic, creator_id) VALUES ('${TALK}', 'Weekend ${n}', '${TALKER}');
       INSERT INTO distributed_discussion.discussion_participants (discussion_id, participant_id) VALUES ('${TALK}', '${TALKER}');
       INSERT INTO distributed_discussion.segments (id, discussion_id, participant_id, duration_seconds, storage_key) VALUES
         (gen_random_uuid(), '${TALK}', '${TALKER}', 12.5, 'a'), (gen_random_uuid(), '${TALK}', '${TALKER}', 7.5, 'b');
       INSERT INTO distributed_discussion.sticks (discussion_id, holder, recording, since, expires_at) VALUES ('${TALK}', '${TALKER}', false, now(), now() + interval '1 hour')`)
  sql(`INSERT INTO school.menus (month, source_url, pdf, read_by) VALUES (date_trunc('month', current_date + 1)::date, 'https://example.com/menu-${n}.pdf', '\\x00', 'test') ON CONFLICT DO NOTHING;
       INSERT INTO school.lunch_days (day, month, items, vegetarian) VALUES (current_date + 1, date_trunc('month', current_date + 1)::date, ARRAY['Pizza ${n}', 'Salad'], true) ON CONFLICT DO NOTHING`)
  sql(`INSERT INTO secret_santa.exchanges (id, name, organizer, budget) VALUES ('${EXCHANGE}', 'Family ${n}', '${ANA}', '$20');
       INSERT INTO secret_santa.members (exchange_id, email, name, household) VALUES ('${EXCHANGE}', '${ANA}', 'Ana', 'a'), ('${EXCHANGE}', '${BO}', 'Bo', 'b');
       INSERT INTO secret_santa.draws (id, exchange_id, year, letter, budget, drawn_by) VALUES ('${DRAW}', '${EXCHANGE}', ${year}, 'Hello', '$20', '${ANA}');
       INSERT INTO secret_santa.assignments (draw_id, giver_email, giver_name, receiver_email, receiver_name, emailed_at) VALUES
         ('${DRAW}', '${ANA}', 'Ana', '${BO}', 'Bo', NULL), ('${DRAW}', '${BO}', 'Bo', '${ANA}', 'Ana', now());
       INSERT INTO secret_santa.wishes (draw_id, email, wishes) VALUES ('${DRAW}', '${BO}', 'Warm socks'), ('${DRAW}', '${ANA}', 'Tea')`)

  const ana2 = await authorize(ana, ANA, '')
  const all = ana2.client
  const list = JSON.parse(text(await call(all, 'list_apps')))
  const listed2 = app => list.find(a => a.app === app)
  check('bare domain: every read-only app Ana gets into', ['lines', 'distributeddiscussion', 'school', 'santa', 'trmnl', 'cbbus', 'traffic'].every(a => listed2(a)), list.map(a => a.app))
  check('list_apps: public apps need no login, the others do', listed2('cbbus').requiresLogin === false && listed2('traffic').requiresLogin === false && listed2('lines').requiresLogin === true, list.map(a => [a.app, a.requiresLogin]))
  check('list_apps: next_bus is a tool, the timetables are reads', listed2('cbbus').tools.map(t => t.rootTool).join() === 'cbbus_next_bus' && listed2('cbbus').reads.map(r => r.tool).join() === 'northbound_timetable,southbound_timetable', listed2('cbbus'))

  // lines: the plays are anyone's, a script its owner's alone.
  const lines = await authorize(ana, ANA, 'lines')
  check('lines: its three reads', await names(lines.client) === 'get_script,list_plays,my_scripts', await names(lines.client))
  const plays = json(await call(lines.client, 'list_plays'))
  check('list_plays: the built-in plays', plays.length === 11 && plays[0].id === 'hamlet' && plays[0].title === 'Hamlet', plays)
  const scripts = json(await call(lines.client, 'my_scripts'))
  check('my_scripts: hers, as the Scala app writes it', scripts.length === 1 && scripts[0].id === SCRIPT && scripts[0].title === 'Act One' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(scripts[0].updatedAt), scripts)
  const script = json(await call(lines.client, 'get_script', { id: SCRIPT }))
  check('get_script: her script', script.id === SCRIPT && script.text === 'HAMLET: To be.' && script.title === 'Act One', script)
  const theirs = await call(lines.client, 'get_script', { id: OTHERS })
  check("get_script: someone else's script is not hers", theirs.isError && /isn't one of yours/.test(text(theirs)), theirs)
  check('get_script: an id that is no id', (await call(lines.client, 'get_script', { id: 'a b' })).isError)
  const viaHome = json(await call(all, 'read_app', { app: 'lines', tool: 'get_script', id: SCRIPT }))
  check('read_app: the same script at the bare domain', viaHome.id === SCRIPT, viaHome)
  const cyLines = await authorize(cy, CY, 'lines')
  check('lines: Cy sees only her own', json(await call(cyLines.client, 'my_scripts')).map(s => s.id).join() === OTHERS)

  // DistributedDiscussion: a discussion is its participants'.
  const talk = await authorize(ana, ANA, 'discuss')
  check('discussion: its two reads', await names(talk.client) === 'get_discussion,my_discussions', await names(talk.client))
  const talks = json(await call(talk.client, 'my_discussions'))
  check('my_discussions: hers, with turns and seconds', talks.discussions.length === 1 && talks.discussions[0].id === TALK && talks.discussions[0].topic === `Weekend ${n}` && talks.discussions[0].status === 'open'
    && talks.discussions[0].segmentCount === 2 && talks.discussions[0].totalDurationSeconds === 20 && /Z$/.test(talks.discussions[0].createdAt), talks)
  const one = json(await call(talk.client, 'get_discussion', { id: TALK }))
  check('get_discussion: status and who holds the stick', one.id === TALK && one.segmentCount === 2 && one.totalDurationSeconds === 20 && one.stickHeldBy === TALKER && !('createdAt' in one), one)
  const cyTalk = await authorize(cy, CY, 'discuss')
  check('discussion: Cy is in none', json(await call(cyTalk.client, 'my_discussions')).discussions.length === 0)
  const notIn = await call(cyTalk.client, 'get_discussion', { id: TALK })
  check("get_discussion: someone else's discussion is refused", notIn.isError && /aren't in this discussion/.test(text(notIn)), notIn)
  check('a read makes no participant of Cy', sql(`SELECT count(*) FROM distributed_discussion.participants WHERE email = '${CY}'`) === '0')

  // school and TRMNL are the family's: Cy has no grant to the group.
  const school = await authorize(ana, ANA, 'school.family')
  const lunch = json(await call(school.client, 'get_lunch_menu'))
  check('get_lunch_menu: the days with their lunch', lunch.days.some(d => d.items?.includes(`Pizza ${n}`) && d.vegetarian === true && d.noSchool === false) && lunch.menus.length > 0 && 'menuPage' in lunch, lunch)
  const noSchool = await authorize(cy, CY, 'school.family')
  check('school: no grant, access_denied and no client', noSchool.answer.get('error') === 'access_denied' && !noSchool.client, [...noSchool.answer])
  const trmnl = await authorize(ana, ANA, 'trmnl')
  const settings = json(await call(trmnl.client, 'get_settings'))
  check('get_settings: the display\'s lineup', Array.isArray(settings.playlist) && settings.refreshMinutes === 15 && typeof settings.busFrom === 'string' && Array.isArray(settings.corners), settings)
  check('trmnl: no grant, access_denied', (await authorize(cy, CY, 'trmnl')).answer.get('error') === 'access_denied')
  check('trmnl: the bare domain reads it too', json(await call(all, 'read_app', { app: 'trmnl', tool: 'get_settings' })).refreshMinutes === 15)
  check('school: and Cy at the bare domain is not offered it', !(await names(cyHome.client)).includes('school_get_lunch_menu') && !(await names(cyHome.client)).includes('trmnl_get_settings') && (await names(cyHome.client)).includes('lines_my_scripts'))

  // Secret Santa: the Scala app's own shape, each person their own side.
  const santa = await authorize(ana, ANA, 'santa')
  const exchanges = json(await call(santa.client, 'my_exchanges'))
  const ex = exchanges[0], draw = ex?.draws?.[0]
  check('my_exchanges: hers, with budget and seasons', exchanges.length === 1 && ex.id === EXCHANGE && ex.name === `Family ${n}` && ex.budget === '$20' && ex.organizer === true && ex.seasons.length === 1
    && ex.seasons[0].year === year && ex.seasons[0].endsOn === `${year}-12-25` && ex.seasons[0].youreIn === true && typeof ex.seasons[0].daysLeft === 'number' && /^\d{4}-\d\d-\d\d$/.test(ex.seasons[0].startedOn), exchanges)
  check('my_exchanges: her draw: whom she gives to, their wishes, her own', draw?.id === DRAW && draw.year === year && draw.budget === '$20' && draw.recipient.name === 'Bo' && draw.recipient.wishes === 'Warm socks'
    && /Z$/.test(draw.recipient.wishesUpdatedAt) && draw.myWishes === 'Tea' && draw.receiving === true && draw.bought === false && draw.season.year === year, draw)
  check('my_exchanges: the board has names and marks, no email, no wishes', ex.board.year === year && ex.board.id === '' && ex.board.people.length === 2 && ex.board.people.every(p => p.email === '' && !('wishes' in p))
    && ex.board.people[0].name === 'Ana' && ex.board.people[0].emailed === false && ex.board.people[0].hasWishes === true && ex.board.people[1].emailed === true, ex.board)
  check('my_exchanges: none of the Scala keys missing from the text', !text(await call(santa.client, 'my_exchanges')).includes('"Bo","wishes":null'))
  const cySanta = await authorize(cy, CY, 'santa')
  check('santa: Cy is in no exchange', text(await call(cySanta.client, 'my_exchanges')) === '[]')

  // CB Buses and Embouteillage: public, so no token at all.
  const open = async app => {
    const client = new Client({ name: 'billding-e2e', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(mcpAt(app))))
    return client
  }
  const buses = await open('bus')
  check('bus: no sign-in, its three tools', await names(buses) === 'next_bus,northbound_timetable,southbound_timetable', await names(buses))
  const nextTool = (await buses.listTools()).tools.find(t => t.name === 'next_bus')
  check('next_bus: shown in a view, and read only', nextTool._meta?.ui?.resourceUri === 'ui://cbbus/next-bus' && nextTool.annotations?.readOnlyHint === true && nextTool.inputSchema.required.join() === 'from,to', nextTool)
  const north = json(await call(buses, 'northbound_timetable'))
  check('northbound_timetable: 18 stops from the Rec Center', north.length === 18 && north[0].stopId === 'RC' && north[0].stop === 'Rec Center' && north[0].times[0] === '05:21 AM' && typeof north[0].latitude === 'number', north[0])
  const south = json(await call(buses, 'southbound_timetable'))
  check('southbound_timetable: from Mountaineer Square', south[0].stopId === 'MCBTC' && south[17].stopId === 'S135' && south[17].times.length === 4, south[0])
  const next = await call(buses, 'next_bus', { from: 'Rec Center', to: 'Mountaineer Square' })
  const trip = json(next)
  check('next_bus: a trip with a plan link, and the view gets it too', trip.from === 'Rec Center' && trip.to.startsWith('Mountaineer Square') && trip.zone === 'America/Denver' && trip.planUrl.startsWith(`http://bus.localhost:${PORT}/?plan=`) && trip.planUrl.endsWith('&add=1')
    && next.structuredContent?.planUrl === trip.planUrl, next)
  const noBus = await call(buses, 'next_bus', { from: 'Rec Center', to: 'the moon' })
  check('next_bus: a stop nobody knows', noBus.isError && /Choose a specific stop/.test(text(noBus)), noBus)
  check('next_bus: an input not in the schema', (await call(buses, 'next_bus', { from: 'Rec Center', to: 'Safeway', when: 'now' })).isError)
  const resources = (await buses.listResources()).resources
  check('the view is listed as an MCP App', resources.length === 1 && resources[0].uri === 'ui://cbbus/next-bus' && resources[0].mimeType === 'text/html;profile=mcp-app', resources)
  const view = (await buses.readResource({ uri: 'ui://cbbus/next-bus' })).contents[0]
  check('and served, whole', view.mimeType === 'text/html;profile=mcp-app' && view.text.includes('ui/initialize') && view.text.includes('structuredContent') && view._meta?.ui?.csp?.baseUriDomains?.[0] === `http://bus.localhost:${PORT}`, view)
  check('a public MCP has no resource metadata to point at', (await fetch(`http://bus.localhost:${PORT}/.well-known/oauth-protected-resource/mcp`)).status === 404)
  check('and no token is issued for it', (await fetch(`${AUTH}/oauth/authorize?client_id=x&redirect_uri=http://127.0.0.1/cb&response_type=code&resource=${encodeURIComponent(mcpAt('bus'))}`)).status !== 302)
  check('no stream to GET either', (await fetch(mcpAt('bus'))).status === 405)
  const viaBare = json(await call(all, 'read_app', { app: 'cbbus', tool: 'northbound_timetable' }))
  check('read_app: the timetable at the bare domain', viaBare.length === 18, viaBare[0])
  const bareNext = json(await call(all, 'cbbus_next_bus', { from: 'Rec Center', to: 'Safeway' }))
  check('cbbus_next_bus at the bare domain', bareNext.from === 'Rec Center' && bareNext.to.startsWith('Safeway'), bareNext)
  check('the bare domain serves the view too', (await all.listResources()).resources.some(r => r.uri === 'ui://cbbus/next-bus'))
  const traffic = json(await call(await open('traffic'), 'compare_ring_traffic'))
  check('compare_ring_traffic: quiet, busy and jammed', traffic.map(r => r.preset).join() === 'ring road, 8 cars,ring road, 16 cars,ring road, 22 cars' && traffic.map(r => r.vehicles).join() === '8,16,22' && traffic.every(r => r.seconds === 30 && Number.isInteger(r.completedLaps)), traffic)


  // Help, Lists, Feasts and Move the Butte (e2e/mcp_family.cjs).
  await require('./mcp_family.cjs')({ person, sql, check, authorize, text, names, raw, mcpAt, n, PORT, ANA, BO, CY })
  callback.close()
})
