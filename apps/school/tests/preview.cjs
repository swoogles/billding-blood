// The blood-web School (BLOOD_WEB_PLAN.md, School), served by the real server, on a database of its own: the lunches and the school's
// own menus, then signing in and out, who may see it, the device keeping it, the shared menu, and where its other pages are.
//   node apps/school/build.mjs && PLAYWRIGHT=… node apps/school/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, SWITCHED, words, has, press, moved } = require('../../../e2e/next.cjs')('school')
const { run, up, down, sql, check, until, shot, ready, serverErrors, PORT } = require('../../../e2e/harness.cjs')


run(async person => {
  const today = "(now() AT TIME ZONE 'America/Denver')::date"
  sql(`DELETE FROM school.menus; INSERT INTO school.menus (month, source_url, pdf, daily_note, read_by) VALUES (date_trunc('month', ${today}), 'https://example.com/menu.pdf', '%PDF-1.4 test', 'Milk every day.', 'ana@example.com');
    INSERT INTO school.lunch_days (day, month, no_school, items, vegetarian, allergens, note) VALUES
      (${today} - 1, date_trunc('month', ${today}), false, '{Yesterday stew}', false, '{}', NULL),
      (${today}, date_trunc('month', ${today}), false, '{Bean chili,Cornbread}', true, '{milk,wheat}', NULL),
      (${today} + 1, date_trunc('month', ${today}), true, '{}', false, '{}', 'Winter break'),
      (${today} + 2, date_trunc('month', ${today}), true, '{}', false, '{}', NULL)`)

  // Nobody signed in: the page says so, links to signing in and back, and the API tells nobody anything.
  const out = await person('school.family', '', HOME)
  await until('signed out', has(out, 'Sign in to see the lunch menu.'))
  check('sign in comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  check('the lunches are for people signed in', (await out.request.get(`http://school.family.localhost:${PORT}/api/lunch`)).status() === 401)

  // The same lunches as the canvas page.
  const p = await person('school.family', 'admin@example.com', HOME)
  await until('today on', has(p, 'School lunch', 'Milk every day.', 'Today', 'Bean chili', 'Vegetarian'))
  check('the main action uses the accent', await p.locator('.actions .primary').evaluate(el => {
    const color = getComputedStyle(el).color
    el.style.color = 'var(--purple)'
    const accent = getComputedStyle(el).color
    el.style.removeProperty('color')
    return color === accent
  }))
  const t = await words(p)
  check("not yesterday's", !t.includes('Yesterday stew'), t)
  check('days off together', /no school · Winter break/.test(t) && t.match(/no school/g).length === 1, t)
  check('the next menu is missing', t.includes("menu isn't in yet"), t)
  check('a heading, then one for each week', await p.getByRole('heading', { level: 1 }).textContent() === 'School lunch' && await p.getByRole('heading', { level: 2 }).count() >= 1)
  check("a card for each day, today's saying so", await p.locator('article').count() === 1 && (await p.locator('article.today h3').textContent()).endsWith('Today'))
  await shot(p, 'school-preview')
  // The add form puts focus in its field as soon as it opens, and Cancel closes it.
  await press(p, 'Add a menu')
  await until('the add form puts focus in its field', () => p.evaluate(() => document.activeElement?.name === 'link'))
  await shot(p, 'school-preview-add')
  await press(p, 'Cancel')
  await until('and Cancel closes it', async () => await p.locator('input[name=link]').count() === 0)
  await press(p, 'Allergens')
  await until('allergens', has(p, 'Allergens: milk, wheat'))
  // Shown again, or back online, it looks again (web/blood-web/start.js), without waiting for its five minutes.
  sql(`UPDATE school.lunch_days SET items = '{Bean chili,Cornbread,Apple slices}' WHERE day = ${today}`)
  await p.evaluate(() => dispatchEvent(new Event('online')))
  await until('looks again when the connection is back', has(p, 'Apple slices', 'Bean chili'))
  check('and hides them again', await p.getByRole('button', { name: 'Hide', exact: true }).isVisible())
  const month = sql(`SELECT to_char(${today}, 'YYYY-MM')`), monthName = sql(`SELECT trim(to_char(${today}, 'Month'))`)
  check("the school's own menu, by name", await p.getByRole('link', { name: `${monthName} (PDF)` }).getAttribute('href') === `/menus/${month}/pdf`)
  const pdf = await p.api('GET', `/menus/${month}/pdf`)
  check("the school's own menu", pdf.status() === 200 && pdf.headers()['content-type'] === 'application/pdf' && await pdf.text() === '%PDF-1.4 test', pdf.status())
  check('no such menu', (await p.api('GET', '/menus/2001-01/pdf')).status() === 404 && (await p.api('GET', '/menus/x/pdf')).status() === 404)
  if (SWITCHED) await moved(await person('school.family', 'admin@example.com', HOME))
  else check('the canvas page is still at /', (await (await p.request.get(`${p.site}/`)).text()).includes('surface'))

  // The menu every app shares.
  await p.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => p.isVisible('#account >> text=Sign out'))
  check('all apps are a step away', await p.isVisible('#account >> text=All apps'))
  await p.keyboard.press('Escape')

  // Kept on the device: with the server gone, it opens with the lunches it last saw, and says so.
  await ready(p)
  await p.reload()
  await until('again, through the worker', has(p, 'Bean chili'))
  await until('the worker kept the lunches', () => p.evaluate(async () => !!(await (await caches.open('school-next-data')).match('/api/lunch'))))
  check('the canvas page and this one keep their own caches', (await p.evaluate(() => caches.keys())).every(k => k.startsWith('school-next-') || k.startsWith('release-')))
  await down()
  await p.reload()
  await until('opens with the server gone', has(p, 'Bean chili', 'No connection'))
  await shot(p, 'school-preview-offline')
  await up()
  await p.reload()
  await until('back, and fresh', async () => (await has(p, 'Bean chili')()) && !(await words(p)).includes('No connection'))

  // Someone School hasn't let in is asked how they know the owner, as on every page (web/bar.js), and the server tells them nothing.
  // (Following that redirect mid-load is a page error in Playwright's WebKit, so this reads what drives it.)
  const cy = await person('school.family', 'cy@example.com', '/api/me')
  const site = `http://school.family.localhost:${PORT}`
  check('the menu sends them to ask', (await (await cy.request.get(`${site}/api/apps`)).json()).ask.includes('/ask?app=school&who='))
  check('the lunches are only for people let in', (await cy.request.get(`${site}/api/lunch`)).status() === 403)

  // Signing out forgets everything kept, so the next person on this device sees nothing of it, even with no signal.
  await p.getByRole('button', { name: 'Account' }).click()
  // The main page already starts at /. Wait for the logout redirect, not the old page's URL.
  await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), p.click('#account >> text=Sign out')])
  if (!SWITCHED) await p.goto(`${p.site}${HOME}`)
  await until('signed out', has(p, 'Sign in to see the lunch menu.'))
  // The menu keeps what /api/apps says now, which is that nobody is signed in.
  const left = await p.evaluate(async () => ({ caches: await caches.keys(), kept: Object.keys(localStorage), who: JSON.parse(localStorage.getItem('school.kept.apps') ?? '{}').who }))
  check('nothing kept of who was here', !left.caches.includes('school-next-data') && left.kept.every(k => !k.startsWith('school.kept.') || k === 'school.kept.apps') && !left.who, JSON.stringify(left))
  await down()
  await p.reload()
  await until('offline, still nothing', has(p, "No connection, and the menu isn't on this device yet."))
  check('no server errors', serverErrors().length === 0, serverErrors())
})
