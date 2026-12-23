// Getting around, and who may use what: the bar in every app, the page of apps, and the admin's pages.
const { mail, run, down, sql, check, until, tree, tap, signOut, shot, ready, serverErrors } = require('./harness.cjs')

const AUTH = 'http://auth.localhost:8090', NEW = 'new@example.com'
const bar = p => p.$$eval('#apps a', all => all.map(a => a.textContent).join())
const words = p => p.evaluate(() => document.body.innerText)
const jump = (p, name) => p.click(`#apps a:has-text("${name}")`)

run(async person => {
  sql(`DELETE FROM auth.grants WHERE email LIKE '%@example.com'; DELETE FROM auth.access_requests WHERE email LIKE '%@example.com'; DELETE FROM auth.identities WHERE email LIKE '%@example.com'`)

  // Somebody signed out sees the apps open to anyone.
  const anyone = await person('lines')
  await until('signed out, two apps', async () => await bar(anyone) === 'Lines,Sayings')
  await anyone.click('[aria-label=Account]')
  check('a way in', await anyone.isVisible('#account >> text=Sign in'))

  // Signed in once, every app is one tap away.
  const p = await person('school.family', 'admin@example.com')
  await until('every app', async () => await bar(p) === 'Lines,Lists,Feasts,School,Sayings')
  check('this one is marked', await p.$eval('#apps [aria-current]', a => a.textContent) === 'School')
  await shot(p, 'bar')
  await jump(p, 'Lines')
  await p.waitForURL('http://lines.localhost:8090/')
  await until('in, with nothing to sign', async () => (await tree(p)).includes('Add a script'))
  await tap(p, 'Hamlet')
  await until('a play open', async () => p.url().includes('play='))
  const at = p.url()
  await jump(p, 'Lists')
  await p.waitForURL('http://list.family.localhost:8090/')
  await until('its lists', async () => (await tree(p)).includes('New list'))
  await jump(p, 'Lines')
  await until('back where it was left', async () => p.url() === at)
  await jump(p, 'Lines')
  await until('its own tab is its front page', async () => p.url() === 'http://lines.localhost:8090/')

  // The account menu, the page of apps, and the bare address.
  await p.click('[aria-label=Account]')
  await shot(p, 'account')
  check('who', (await words(p)).includes('admin@example.com'))
  const [asked1] = await Promise.all([p.context().waitForEvent('request', r => r.url().startsWith('https://claude.ai/code/new')), p.click('#account >> text=Ask Claude')])
  check('Claude is told where', new URL(asked1.url()).searchParams.get('q').includes('In the lines app, at http://lines.localhost:8090/'), asked1.url())
  for (const other of p.context().pages()) if (other !== p) await other.close()
  await p.click('[aria-label=Account]')
  await p.click('#account >> text=All apps')
  await p.waitForURL(`${AUTH}/`)
  const home = await words(p)
  check('all of them', ['Learn your lines', 'Lists', 'Family Feasts', 'School', 'Sayings', 'Who can use what'].every(w => home.includes(w)), home)
  check('with pictures', await p.$$eval('main img', all => all.length === 5 && all.every(i => i.naturalWidth > 0)))
  await shot(p, 'home')
  await p.goto('http://localhost:8090/')
  check('the bare address leads there', p.url() === `${AUTH}/`, p.url())

  // Someone turned away is on the admin's page, who lets them in with a tap.
  const n = await person('list.family', NEW)
  await until('turned away', async () => (await tree(n)).includes('can let you in'))
  check('not offered it', await bar(n) === 'Lines,Sayings', await bar(n))
  await n.goto(`${AUTH}/admin`)
  check('no admin pages for them', (await words(n)).includes('Only an admin'))
  await p.click('text=Who can use what')
  await until('asking', async () => (await words(p)).includes('wants Lists'))
  await shot(p, 'admin')
  await p.click('text=Let into Lists')
  await until('let in', async () => !(await words(p)).includes('wants Lists'))
  check('kept', sql(`SELECT target || ' ' || granted_by FROM auth.grants WHERE email = '${NEW}'`) === 'app:list admin@example.com')
  await n.goto('http://list.family.localhost:8090/')
  await until('they can', async () => (await tree(n)).includes('New list') && await bar(n) === 'Lines,Lists,Sayings')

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

  // Someone who hasn't been here yet, whose email would do harm as HTML.
  await p.goto(`${AUTH}/admin`)
  await p.click('summary')
  await p.fill('input[type=email]', "o'brien&co@example.com")
  await p.check('input[value="app:school"]')
  await p.click('details button')
  await until('listed', async () => (await words(p)).includes("o'brien&co@example.com"))
  check('given', sql(`SELECT target FROM auth.grants WHERE email = 'o''brien&co@example.com'`) === 'app:school')

  // Only a page made for this admin can change anything.
  const send = (who, form) => who.context().request.post(`${AUTH}/admin/grants`, { form, maxRedirects: 0 })
  const forged = { do: 'add', email: NEW, target: 'all', back: '/admin' }
  await send(p, forged)
  await send(n, { ...forged, shown: await p.getAttribute('input[name=shown]', 'value') })
  check('nothing forged', sql(`SELECT count(*) FROM auth.grants WHERE email = '${NEW}'`) === '0')

  // Signing in by a link: only somebody known gets one, though the page never says.
  const asks = async (ctx, email) => {
    const e = await ctx.newPage()
    await e.goto('http://sayings.localhost:8090/auth/signin?return=/')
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
  await until('signed in on the phone', async () => opened.url().startsWith('http://sayings.localhost:8090/') && await opened.$eval('#account p', e => e.textContent) === NEW)
  await asked.goto(link)
  await asked.click('button')
  check('only once', (await words(asked)).includes("doesn't work"))
  await asked.goto(link.replace(/token=.{20}/, 'token=x'))
  check('and only ours', (await words(asked)).includes("doesn't work"))

  // With no signal the bar still goes from app to app.
  await jump(p, 'Lists')
  await until('lists', async () => (await tree(p)).includes('New list'))
  await ready(p)
  await jump(p, 'Lines')
  await until('lines', async () => (await tree(p)).includes('Add a script'))
  await ready(p)
  check('no server errors', serverErrors().length === 0, serverErrors())
  await Promise.all([p.waitForNavigation(), signOut(p)])
  await until('signed out', async () => await bar(p) === 'Lines,Sayings')
  await down()
  await p.reload()
  await until('the bar with the server gone', async () => await bar(p) === 'Lines,Sayings')
})
