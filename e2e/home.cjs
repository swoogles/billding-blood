// Getting around, and who may use what: the bar in every app, the page of apps, and the admin's pages.
const { mail, pushes, pushAt, run, down, sql, check, until, tree, tap, signOut, shot, ready, serverErrors, PORT } = require('./harness.cjs')

const AUTH = `http://auth.localhost:${PORT}`, HOME = `http://localhost:${PORT}/`, NEW = 'new@example.com'
const bar = p => p.evaluate(() => {
  const key = Object.keys(localStorage).find(k => k.endsWith('.kept.apps'))
  return key ? JSON.parse(localStorage[key]).apps.map(a => a.title).join() : ''
})
const words = p => p.evaluate(() => document.body.innerText)
const jump = async (p, name) => {
  // Escape leaves the menu open in Playwright's WebKit.
  if (!await p.isVisible('#account')) await p.click('#apps button')
  await p.click('#account >> text=All apps')
  await p.click(`main a.app b:has-text("${name}")`)
}

run(async person => {
  sql(`DELETE FROM auth.grants WHERE email LIKE '%@example.com'; DELETE FROM auth.access_requests WHERE email LIKE '%@example.com'; DELETE FROM auth.identities WHERE email LIKE '%@example.com'; DELETE FROM auth.app_policies; DELETE FROM auth.request_alerts`)

  // Somebody signed out sees the apps open to anyone.
  const anyone = await person('lines')
  await until('signed out, two apps', async () => await bar(anyone) === 'Lines,Buses,Physics,Traffic,Highlights,Blood Wins,Sayings,Santa,Butte,Discuss,OpenSpaces')
  await anyone.click('#apps button')
  check('a way in', await anyone.isVisible('#account >> text=Sign in'))

  // Only the current app's controls appear until All apps is opened.
  const p = await person('school.family', 'admin@example.com')
  await until('every app', async () => await bar(p) === 'Lines,Lists,Feasts,School,Buses,Physics,Traffic,Highlights,Blood Wins,Sayings,Santa,Butte,Discuss,OpenSpaces,TRMNL,Help,Hali,Vault')
  check('no app strip', await p.locator('#apps a:not(#version)').count() === 0)
  check('account pinned below content', await p.$eval('#apps button', b => b.getBoundingClientRect().bottom > innerHeight - 20))
  await shot(p, 'bar')
  await jump(p, 'Lines')
  await p.waitForURL(`http://lines.localhost:${PORT}/`)
  // Lines is its new page (tools/switched.mjs): what it says is the page's own words, and its plays are links.
  await until('in, with nothing to sign', async () => (await words(p)).includes('Add a script'))
  await p.getByRole('link', { name: 'Hamlet', exact: true }).click()
  await until('a play open', async () => p.url().includes('play='))
  const at = p.url()
  await jump(p, 'Lists')
  await p.waitForURL(`http://list.family.localhost:${PORT}/`)
  await until('its lists', async () => (await words(p)).includes('New list'))
  await jump(p, 'Lines')
  await until('back where it was left', async () => p.url() === at)
  await until('and says so', async () => (await words(p)).includes('All plays'))
  await p.getByRole('link', { name: 'All plays', exact: true }).click()
  await until('back at the library', async () => p.url() === `http://lines.localhost:${PORT}/`)

  // The account menu, the page of apps, and the bare address.
  await p.click('#apps button')
  await shot(p, 'account')
  check('who', (await words(p)).includes('admin@example.com'))
  const [asked1] = await Promise.all([p.context().waitForEvent('request', r => r.url().startsWith('https://claude.ai/code/new')), p.click('#account >> text=Ask Claude')])
  check('Claude is told where', new URL(asked1.url()).searchParams.get('q').includes(`In the lines app, at http://lines.localhost:${PORT}/`), asked1.url())
  for (const other of p.context().pages()) if (other !== p) await other.close()
  await p.click('#apps button')
  await p.click('#account >> text=All apps')
  await until('all of them, with nothing to sign', async () => { const home = await words(p); return p.url() === HOME && ['Learn your lines', 'Lists', 'Family Feasts', 'School', 'Sayings', 'Who can use what'].every(w => home.includes(w)) })
  check('with pictures', await p.$$eval('main img', all => all.length === 18 && all.every(i => i.naturalWidth > 0)))
  await shot(p, 'home')
  await p.goto(`${AUTH}/`)
  check('the sign-in site leads there', p.url() === HOME, p.url())
  await p.click('main >> text=Family Feasts')
  await p.waitForURL(`http://feasts.family.localhost:${PORT}/`)
  await p.goto(`http://lists.localhost:${PORT}/`)
  check('and a short one to its app', p.url() === `http://list.family.localhost:${PORT}/`, p.url())
  await p.goto(`${AUTH}/`)

  // With WebKit, Playwright's own requests (not the pages') send localhost's cookie to lines.localhost too.
  await p.context().clearCookies({ domain: 'localhost' })

  // An admin's browser asks to be told when someone wants in.
  const lines = `http://lines.localhost:${PORT}`
  const alerts = (who, endpoint, on = true) => who.context().request.post(`${lines}/api/alerts`, { data: { endpoint, on } })
  for (const path of ['/mine', '/gone', '/off']) check(`told at ${path}`, (await alerts(p, pushAt(path))).status() === 204)
  check('and not', (await alerts(p, pushAt('/off'), false)).status() === 204)
  check('only a push service', (await alerts(p, 'https://example.com/x')).status() === 400)

  // Someone turned away says how they know Bill, once.
  const n = await person('list.family', NEW)
  await n.waitForURL(u => u.href.startsWith(`${AUTH}/ask?app=list&who=`))
  await shot(n, 'ask')
  check('one way back to All apps', await n.locator('nav a').allTextContents().then(a => a.join() === 'All apps'))
  check('nor told of anyone', (await alerts(n, pushAt('/theirs'))).status() === 401 || (await alerts(n, pushAt('/theirs'))).status() === 403)
  await n.fill('textarea', "Ana's <b>cousin</b>, for the camping list")
  await n.click('text="Ask"')
  await until('asked', async () => (await words(n)).includes("You've asked"))
  await shot(n, 'asked')
  check('the admin is told', pushes.map(x => x.path).sort().join() === '/gone,/mine', pushes)
  check('with proof it was from here', pushes.every(x => x.genuine && x.method === 'POST' && x.body === '' && x.ttl === '86400' && x.claims.aud === pushAt('') && x.claims.exp > Date.now() / 1000), pushes)
  check('a browser that left is forgotten', sql(`SELECT endpoint FROM auth.request_alerts`) === pushAt('/mine'))
  await n.fill('textarea', "Ana's <b>cousin</b>, for the camping list this summer")
  await n.click('main button')
  await until('reworded', async () => (await n.inputValue('textarea')).includes('summer'))
  check('without telling again', pushes.length === 2, pushes)
  await n.goto(`${AUTH}/admin`)
  check('no admin pages for them', (await words(n)).includes('Only an admin'))
  for (const path of ['/admin/invite', '/admin/apps/list']) { await n.goto(AUTH + path); check(`nor ${path}`, (await words(n)).includes('Only an admin')) }

  // The admin sees it in any app, and lets them in with a tap.
  await p.goto(`${lines}/`)
  await until('one asking', async () => await p.getAttribute('#apps button', 'aria-label') === 'Account, 1 asking to get in')
  check('the same key as was sent', await p.evaluate(async () => (await (await fetch('/api/apps')).json()).alerts) === pushes[0].key)
  await shot(p, 'bar-asking')
  await p.goto(`${lines}/auth/admin`)
  await until('asking', async () => (await words(p)).includes('wants Lists') && (await words(p)).includes("Ana's <b>cousin</b>, for the camping list this summer"))
  await shot(p, 'admin')
  await p.click('text=Let into Lists')
  await until('let in', async () => !(await words(p)).includes('wants Lists'))
  check('kept', sql(`SELECT target || ' ' || granted_by FROM auth.grants WHERE email = '${NEW}'`) === 'app:list admin@example.com')
  check('and told', mail.length === 1 && mail[0].to === NEW && mail[0].text.includes(`Lists: http://list.family.localhost:${PORT}/`), mail)
  mail.length = 0
  await n.goto(`http://list.family.localhost:${PORT}/`)
  await until('they can', async () => (await words(n)).includes('New list') && await bar(n) === 'Lines,Lists,Buses,Physics,Traffic,Highlights,Blood Wins,Sayings,Santa,Butte,Discuss,OpenSpaces')

  // A switch for each thing they can be given.
  await p.click(`a.card:has-text("${NEW}")`)
  await shot(p, 'person')
  const flip = what => p.click(`.switch:has(b:text-is("${what}")) button`)
  await flip('Family group')
  await until('the family', async () => sql(`SELECT count(*) FROM auth.grants WHERE email = '${NEW}' AND target = 'group:family'`) === '1')
  await flip('Lists')
  await flip('Family group')
  await until('all taken back', async () => sql(`SELECT count(*) FROM auth.grants WHERE email = '${NEW}'`) === '0')
  check('at once', (await n.api('GET', '/api/lists')).status() === 403)

  // Inviting people who haven't been here yet, one with an email that would do harm as HTML.
  await p.goto(`${AUTH}/admin/invite`)
  await p.fill('textarea[name=emails]', "O'Brien <o'brien&co@example.com>, pal@example.com")
  await p.click('text="Let them in"')
  check('has to say what', (await words(p)).includes('Pick what they can use') && (await p.inputValue('textarea[name=emails]')).includes("o'brien&co"))
  await p.check('input[value="app:school"]')
  await p.fill('textarea[name=note]', 'See you at the <i>recital</i>')
  await shot(p, 'invite')
  await p.click('text="Let them in"')
  await until('done', async () => (await words(p)).includes("They're let in"))
  await shot(p, 'invited')
  check('given', sql(`SELECT string_agg(email || target, ' ' ORDER BY email) FROM auth.grants WHERE target = 'app:school'`) === "o'brien&co@example.comapp:school pal@example.comapp:school")
  check('emailed', mail.length === 2 && mail[1].text.startsWith('See you at the <i>recital</i>\r\n\r\nYou can now use School:') && mail[1].text.includes(`http://school.family.localhost:${PORT}/`), mail)
  check('or texted', decodeURIComponent(await p.getAttribute('a[href^="sms:"] >> nth=1', 'href')).includes('Sign in as pal@example.com.'))
  mail.length = 0
  const pal = await person('school.family', 'pal@example.com')
  await until('straight in', async () => await bar(pal) === 'Lines,School,Buses,Physics,Traffic,Highlights,Blood Wins,Sayings,Santa,Butte,Discuss,OpenSpaces' && pal.url().startsWith('http://school'))

  // Who gets into an app: a new group instead of the family.
  sql(`INSERT INTO auth.grants VALUES ('fam@example.com', 'group:family', 'test'), ('friend@example.com', 'group:friends', 'test')`)
  const fam = await person('list.family', 'fam@example.com')
  await until('family gets in', async () => (await words(fam)).includes('New list'))
  await p.goto(`${AUTH}/admin`)
  await p.click('a.card:has-text("ListsFamily"), a.card:has(b:text-is("Lists"))')
  await p.uncheck('input[value=family]')
  await p.check('input[value=friends]')
  await p.fill('input[name=new]', 'Book Club!')
  await shot(p, 'policy')
  await p.click('text="Save"')
  await until('saved', async () => sql(`SELECT anyone || array_to_string(groups, '+') FROM auth.app_policies WHERE app = 'list'`) === 'falsefriends+book-club')
  check('the family is out at once', (await fam.api('GET', '/api/lists')).status() === 403)
  const friend = await person('list.family', 'friend@example.com')
  await until('friends are in', async () => (await words(friend)).includes('New list'))
  await p.click('text=Back to how it was made')
  await until('as it was', async () => sql('SELECT count(*) FROM auth.app_policies') === '0' && (await fam.api('GET', '/api/lists')).status() === 200)
  // An app open to anyone, closed.
  await p.goto(`${AUTH}/admin/apps/sayings`)
  await p.check('input[value=some]')
  await p.click('text="Save"')
  await until('closed', async () => (await fam.context().request.get(`http://lines.localhost:${PORT}/api/apps`).then(r => r.json())).apps.every(a => a.name !== 'sayings'))
  await p.click('text=Back to how it was made')
  await until('open again', async () => sql('SELECT count(*) FROM auth.app_policies') === '0')

  // Only a page made for this admin can change anything.
  const send = (who, form) => who.context().request.post(`${AUTH}/admin/grants`, { form, maxRedirects: 0 })
  const forged = { do: 'add', email: NEW, target: 'all', back: '/admin' }
  await send(p, forged)
  await p.goto(`${AUTH}/admin/invite`)
  await p.context().request.post(`${AUTH}/admin/invite`, { form: { emails: NEW, target: 'all' } })
  await p.context().request.post(`${AUTH}/admin/apps/list`, { form: { who: 'anyone' } })
  check('no policy forged', sql('SELECT count(*) FROM auth.app_policies') === '0')
  await send(n, { ...forged, shown: await p.getAttribute('input[name=shown]', 'value') })
  check('nothing forged', sql(`SELECT count(*) FROM auth.grants WHERE email = '${NEW}'`) === '0')

  // Signing in by a link: only somebody known gets one, though the page never says.
  const asks = async (ctx, email) => {
    const e = await ctx.newPage()
    await e.goto(`http://sayings.localhost:${PORT}/auth/signin?return=/`)
    await e.fill('form[action^="/email"] input', email)
    await e.click('form[action^="/email"] button')
    await until(`told to look for it, ${email}`, async () => (await words(e)).includes('Check your email'))
    return e
  }
  const b = p.context().browser(), here = await b.newContext(), phone = await b.newContext()
  await asks(here, 'stranger@example.com')
  check('no mail to a stranger', mail.length === 0, mail)
  const asked = await asks(here, NEW)
  await shot(asked, 'check-email')
  check('one to someone known', mail.length === 1 && mail[0].to === NEW && /Subject: Sign in to Sayings/.test(mail[0].head) && /Date: \w{3}, \d\d \w{3} \d{4} /.test(mail[0].head), mail)
  await asks(here, NEW)
  check('but not again so soon', mail.length === 1)
  const link = mail[0].text.match(/http\S+/)[0], opened = await phone.newPage()
  await opened.goto(link)
  await until('says who as', async () => (await words(opened)).includes(NEW))
  await opened.click('button')
  await until('signed in on the phone', async () => opened.url().startsWith(`http://sayings.localhost:${PORT}/`) && await opened.$eval('#account p', e => e.textContent) === NEW)
  await asked.goto(link)
  await asked.click('button')
  check('only once', (await words(asked)).includes("doesn't work"))
  await asked.goto(link.replace(/token=.{20}/, 'token=x'))
  check('and only ours', (await words(asked)).includes("doesn't work"))

  // What a push shows, and where a tap on it leads. A browser without a screen has no notifications to look at.
  const heard = {}, shown = [], opened1 = [], waits = [], waitUntil = w => waits.push(w)
  const self = { location: new URL(`http://lines.localhost:${PORT}/sw.js`), addEventListener: (what, f) => { heard[what] = f }, registration: { showNotification: async title => shown.push(title) }, clients: { openWindow: async to => opened1.push(to) } }
  const heardWith = async fetch => {
    new Function('self', 'fetch', await (await p.context().request.get(`http://lines.localhost:${PORT}/sw.js`)).text())(self, fetch)
    heard.push({ waitUntil })
    await Promise.all(waits)
  }
  await heardWith(async () => ({ ok: true, json: async () => ({ title: 'A page went blank in Lists', body: 'x', tag: 'x' }) }))
  await heardWith(async () => { throw Error('no signal') })
  heard.notificationclick({ notification: { close() {} }, waitUntil })
  check('a push says what the server says, or something, and leads there', shown.join() === 'A page went blank in Lists,Your apps need a look' && opened1.join() === '/auth/admin', { shown, opened1 })
  await p.goto(`http://lines.localhost:${PORT}/`)
  await ready(p)
  await until('settled', async () => (await words(p)).includes('Add a script'))
  await p.waitForLoadState('networkidle')
  await p.reload()
  await p.click('#apps button')
  // Safari only has pushes in an app on the Home Screen.
  if ((process.env.BROWSER ?? 'chromium') === 'chromium') await until('offers to tell them', async () => await p.isVisible('#account >> text=Notify me of requests and breakages'))
  await shot(p, 'account')
  await p.keyboard.press('Escape')

  // All apps links to each app; Account remains available offline.
  await jump(p, 'Lists')
  await until('lists', async () => p.url().startsWith('http://list.family.') && (await words(p)).includes('New list'))
  await ready(p)
  await jump(p, 'Lines')
  await until('lines', async () => (await words(p)).includes('Add a script'))
  await ready(p)
  check('no server errors', serverErrors().length === 0, serverErrors())
  await Promise.all([p.waitForNavigation(), signOut(p)])
  await until('signed out', async () => await bar(p) === 'Lines,Buses,Physics,Traffic,Highlights,Blood Wins,Sayings,Santa,Butte,Discuss,OpenSpaces')

  // What a canvas page's worker (web/sw.js) keeps to open with no signal comes back if the browser throws it away. Physics keeps it,
  // a page of its own that stays as it is (BLOOD_WEB_TASKS.md, the cutover), opened afresh: WebKit stops keeping anything in a
  // browser that has been to this many sites, though it says it does.
  const kept = q => q.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).length)
  const last = await person('physics')
  await ready(last)
  const all = await kept(last)
  await last.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); for (const k of await c.keys()) await c.delete(k) })
  check('thrown away', all > 20 && await kept(last) === 0, all)
  await last.reload()
  await until('and kept again', async () => await kept(last) === all)
  await until('the bar', async () => await bar(last) === 'Lines,Buses,Physics,Traffic,Highlights,Blood Wins,Sayings,Santa,Butte,Discuss,OpenSpaces')
  await down()
  await last.reload()
  await until('the bar with the server gone', async () => await bar(last) === 'Lines,Buses,Physics,Traffic,Highlights,Blood Wins,Sayings,Santa,Butte,Discuss,OpenSpaces')
})
