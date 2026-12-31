// Every site at two domains (ALIAS_DOMAIN), as billdingsoftware.com and blood.billdingsoftware.com will be once the apps
// move: here localhost, and blood.localhost for the old one. Each name under the old domain is answered, nested ones too; the
// auth site there sends people on to the one they sign in at, so its old links, emailed ones included, still work; signing in
// comes back to the old address with a session of its own; its bar leads to the new addresses but for its own app; it installs;
// and signing out comes back to it. Then SIGN_IN_DOMAIN moves signing in alone to the other auth site, as before the bare domain moves.
const { mail, run, down, up, check, until, tree, signOut, ready, serverErrors, sql, oldSayings, PORT } = require('./harness.cjs')
const words = p => p.evaluate(() => document.body.innerText)
const http = require('http')

const ANA = 'ana@example.com', ADMIN = 'admin@example.com'
// What the server answers a request that names `host`, whatever the browser would make of it.
const answerAt = (host, path = '/') => new Promise((done, no) => {
  http.get({ host: '127.0.0.1', port: PORT, path, headers: { Host: `${host}:${PORT}` } }, r => { r.resume(); done({ status: r.statusCode, location: r.headers.location ?? '' }) }).on('error', no)
})
const textAt = (host, path) => new Promise((done, no) => {
  http.get({ host: '127.0.0.1', port: PORT, path, headers: { Host: `${host}:${PORT}` } }, r => { let t = ''; r.on('data', d => { t += d }); r.on('end', () => done(t)) }).on('error', no)
})
const at = host => `http://${host}:${PORT}`
// The hosts of the page's own navigations, each hop of a redirect included.
const hops = p => { const went = []; p.on('request', r => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) went.push(new URL(r.url()).host) }); return went }

run(async person => {
  await down(); await up({ ALIAS_DOMAIN: 'blood.localhost' })
  sql(`DELETE FROM auth.app_policies; DELETE FROM auth.grants WHERE email LIKE '%@example.com'; INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'app:list', 'test')`)

  for (const host of ['blood.localhost', 'lines.blood.localhost', 'list.family.blood.localhost', 'openspaces.blood.localhost', 'localhost', 'lines.localhost']) {
    check(`answered: ${host}`, (await answerAt(host)).status === 200)
  }
  for (const host of ['family.blood.localhost', 'x.lines.blood.localhost', 'lines.blood.localhost.evil.test', 'list.family.xblood.localhost']) {
    check(`nothing at ${host}`, (await answerAt(host)).status === 404)
  }
  const short = await answerAt('lists.blood.localhost'), bare = await answerAt('www.blood.localhost')
  check('a short name leads to the app at the same domain', short.status === 302 && short.location === `${at('list.family.blood.localhost')}/`, short)
  check('and www to its page of apps', bare.location === `${at('blood.localhost')}/`, bare)
  const old = await answerAt('auth.blood.localhost', '/email/sign-in?token=abc')
  check("the old auth site's links go on to the one people sign in at", old.status === 303 && old.location === `${at('auth.localhost')}/email/sign-in?token=abc`, old)
  check('anything odd in them is left out', (await answerAt('auth.blood.localhost', '//evil.test/x')).location === `${at('auth.localhost')}/`)

  // Sayings' old address, at both domains.
  await oldSayings('localhost'); await oldSayings('blood.localhost')

  // Signing in at the old address of a nested app, by the auth site, back there with a session of its own.
  const ana = await person('list.family.blood', ANA)
  check('back at the old address', new URL(ana.url()).host === `list.family.blood.localhost:${PORT}`, ana.url())
  await until('her lists', async () => (await words(ana)).includes('New list'))
  const sessionAt = async host => (await ana.context().cookies()).some(c => c.name === 'bb_session' && c.domain === host && c.value)
  check("a session on that address's own", await sessionAt('list.family.blood.localhost'))
  check('none for the new address', !await sessionAt('list.family.localhost'))
  check('who she is, there', (await (await ana.api('GET', '/api/me')).json()).email === ANA)

  // The bar: this app stays at the old address, the rest are at the new.
  const menu = await (await ana.api('GET', '/api/apps')).json()
  const url = name => menu.apps.find(a => a.name === name)?.url
  check('the bar leads back here for this app', url('list') === `${at('list.family.blood.localhost')}/`, url('list'))
  check('and to the new addresses for the rest', url('lines') === `${at('lines.localhost')}/` && menu.home === `${at('localhost')}/`, menu)

  // Installs from there.
  check('its manifest', (await ana.api('GET', '/app.webmanifest')).ok())
  await ready(ana)

  // Signing out clears that address's session, by way of the auth site, and comes back there.
  const went = hops(ana)
  await signOut(ana)
  await until('signed out there', async () => (await ana.api('GET', '/api/me')).status() === 401)
  const oldHost = `list.family.blood.localhost:${PORT}`, authHost = `auth.localhost:${PORT}`
  await until('by way of the auth site, back to the old address', async () => went.includes(authHost) && went.at(-1) === oldHost)
  check('the session is gone', !await sessionAt('list.family.blood.localhost'))

  // The page of apps at the old domain signs in and stays there.
  const admin = await person('blood', ADMIN)
  check('the old page of apps', new URL(admin.url()).host === `blood.localhost:${PORT}`, admin.url())
  const home = await (await admin.api('GET', '/api/apps')).json()
  check('whose bar leads to the new addresses', home.apps.find(a => a.name === 'lines')?.url === `${at('lines.localhost')}/` && home.home === `${at('localhost')}/`, home)

  // A link emailed from the new auth site, opened at the old one's address as an older email has it, signs in at the old address.
  const bo = await (await admin.context().browser().newContext()).newPage()
  await bo.goto(`${at('lines.blood.localhost')}/auth/signin`)
  await bo.waitForURL(u => u.host === authHost)
  mail.length = 0
  await bo.fill('form[action^="/email/send"] input', ADMIN)
  await bo.click('form[action^="/email/send"] button')
  await until('a link sent', async () => mail.length === 1)
  const link = /http:\S+\/email\/sign-in\?token=\S+/.exec(mail[0].text)?.[0] ?? ''
  check('to the auth site people sign in at', link.startsWith(`${at('auth.localhost')}/email/sign-in?`), mail[0].text)
  await bo.goto(link.replace('auth.localhost', 'auth.blood.localhost'))
  check('opened there after all', new URL(bo.url()).host === authHost, bo.url())
  await bo.click('form[action="/email/sign-in"] button')
  await until('and back at the old address, signed in', async () => new URL(bo.url()).host === `lines.blood.localhost:${PORT}` && (await bo.context().request.get(`${at('lines.blood.localhost')}/api/me`)).ok())

  // Before the bare domain moves, the auth site alone can be the other one's: the providers' callbacks are there.
  await down(); await up({ ALIAS_DOMAIN: 'blood.localhost', SIGN_IN_DOMAIN: 'blood.localhost' })
  const moved = await answerAt('auth.localhost', '/login?ask=x')
  check('the usual auth site sends people on', moved.status === 303 && moved.location === `${at('auth.blood.localhost')}/login?ask=x`, moved)
  const asked = await answerAt('lines.localhost', '/auth/signin')
  check('an app at the usual address sends people there', asked.location.startsWith(`${at('auth.blood.localhost')}/login?ask=`), asked)
  const meta = await textAt('auth.blood.localhost', '/.well-known/oauth-authorization-server')
  check("MCP's authorization server is there too", JSON.parse(meta).issuer === at('auth.blood.localhost'), meta)
  for (const host of ['blood.localhost', 'list.family.blood.localhost', 'openspaces.blood.localhost', 'openspaces.localhost']) {
    const resource = JSON.parse(await textAt(host, '/.well-known/oauth-protected-resource/mcp'))
    check(`separate audience at ${host}`, resource.resource === `${at(host)}/mcp` && resource.authorization_servers[0] === at('auth.blood.localhost'), resource)
  }
  check('and not at the usual one', (await answerAt('auth.localhost', '/.well-known/oauth-authorization-server')).status === 404)
  const cy = await person('lines', ADMIN)
  check('an app at the usual address signs in there', new URL(cy.url()).host === `lines.localhost:${PORT}` && (await (await cy.api('GET', '/api/me')).json()).email === ADMIN)
  const menuThen = await (await cy.api('GET', '/api/apps')).json()
  check('and the admin pages are there', menuThen.admin === `${at('auth.blood.localhost')}/admin`, menuThen)
  check('nothing went wrong on the server', serverErrors().length === 0, serverErrors())
})
