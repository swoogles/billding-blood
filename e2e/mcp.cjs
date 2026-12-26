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
  check('no MCP where an app has no tools', (await raw(mcpAt('lines'), 'x', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status === 404)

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
  check('bare domain: list_apps, read_app and Sayings reads', await names(home.client) === 'list_apps,read_app,sayings_list_sayings,sayings_my_families', await names(home.client))
  const apps = JSON.parse(text(await home.client.callTool({ name: 'list_apps', arguments: {} })))
  check('list_apps: Sayings at its own MCP', apps.length === 1 && apps[0].app === 'sayings' && apps[0].endpoint === mcpAt('sayings'), apps)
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
  check('no grant: nothing of Sayings at the bare domain', await names(cyHome.client) === 'list_apps,read_app', await names(cyHome.client))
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
  callback.close()
})
