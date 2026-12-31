// Adding a month's menu in the blood-web School: typed in, shared to the page, shared before signing in, refused, and the connection dropping
// on the way there or back, which never makes a second copy and never sends later by itself (as the canvas page: a menu needs a connection).
// Stand-ins for the school's file host and for Claude, as in e2e/school_read.cjs; nothing reaches either.
//   node apps/school/build.mjs && PLAYWRIGHT=… node apps/school/tests/menus.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, words, has, press } = require('../../../e2e/next.cjs')('school')
const http = require('http'), crypto = require('crypto')
const { run, up, down, sql, check, until, shot, nap, serverErrors } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`
// Opens the form unless it's open (it stays open when what was typed has no link), types `link` and sends it.
async function add(p, link) {
  const open = p.getByRole('button', { name: 'Add a menu' })
  if (await open.isVisible()) await open.click()
  await p.getByRole('textbox', { name: 'Link' }).fill(link)
  await p.getByRole('button', { name: 'Read it' }).click()
}
const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n% a made-up menu\n'), crypto.randomBytes(20_000)])
const MENU = '```json\n' + JSON.stringify({ month: '2028-02', dailyNote: 'Fruit daily.', days: [
  { day: 1, items: ['Bean soup', 'Roll'], vegetarian: true, allergens: ['wheat'] }, { day: 2, items: ['Pasta'] }, { day: 3, noSchool: true }, { day: 2, items: ['Again'] },
] }) + '\n```'

run(async person => {
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'group:family', 'test') ON CONFLICT DO NOTHING; DELETE FROM school.menus`)
  // Claude takes a moment, so reading can be seen.
  const heard = [], fetched = []
  let wait = 0
  const host = http.createServer((q, r) => {
    if (q.method === 'POST') {
      let body = ''
      return q.on('data', d => { body += d }).on('end', async () => {
        heard.push(JSON.parse(body))
        await nap(wait)
        r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 }, content: [{ type: 'text', text: MENU }] }))
      })
    }
    fetched.push(q.url)
    if (q.url.split('?')[0] === '/menu.pdf') return r.writeHead(200, { 'content-type': 'application/pdf' }).end(pdf)
    r.writeHead(404).end('no')
  })
  await new Promise(r => host.listen(0, '127.0.0.1', r))
  const here = `http://127.0.0.1:${host.address().port}`
  await down(); await up({ ANTHROPIC_API_KEY: 'stub-key', ANTHROPIC_URL: `${here}/v1/messages` })
  const saved = () => sql(`SELECT count(*) || ':' || (SELECT count(*) FROM school.lunch_days WHERE month = '2028-02-01') FROM school.menus WHERE month = '2028-02-01'`)

  // Typed in: it says it's reading, then what it read, with the PDF to check it against.
  const p = await person('school.family', ANA, HOME)
  await until('the lunches', has(p, 'School lunch'))
  await p.getByRole('button', { name: 'Add a menu' }).click()
  await p.getByRole('textbox', { name: 'Link' }).fill(`${here}/menu.pdf`)
  await shot(p, 'school-preview-add')
  wait = 800
  await p.getByRole('button', { name: 'Read it' }).click()
  await until('reading', has(p, 'Reading the menu. This can take up to a minute.'))
  check('with a progress bar, and no second menu at once', await p.locator('progress').count() === 1 && await p.getByRole('button', { name: 'Add a menu' }).isDisabled())
  await until('says what was read', has(p, 'Read February 2028: 2 school days, 1 without school.', 'Check it against the PDF'), 4000)
  await shot(p, 'school-preview-read')
  wait = 0
  check('read once, and saved', heard.length === 1 && saved() === '1:3', `${heard.length} ${saved()}`)
  check('its warnings are shown', (await words(p)).includes('appeared twice'))
  check('the PDF to check it against', await p.getByRole('link', { name: 'Check it against the PDF' }).getAttribute('href') === '/menus/2028-02/pdf')

  // Refused, in the server's words; and no link at all is caught before asking.
  await add(p, 'https://example.com/menu.pdf')
  await until('refused', has(p, "isn't a link to the school's menu file"))
  await add(p, 'the menu')
  await until('no link', has(p, 'Paste the whole link to the menu PDF, starting with https://'))
  check('neither reached Claude', heard.length === 1)

  // The connection drops after the server has it: the menu is saved, the page says to try again, and trying again saves over it.
  // Playwright's WebKit can't intercept a page its service worker controls, so only Chromium drops the reply.
  if (process.env.BROWSER === 'webkit') console.log('skip the dropped reply: WebKit')
  else {
    await p.route('**/api/menus', async route => { await route.fetch(); await route.abort('connectionreset') })
    await add(p, `${here}/menu.pdf?v=2`)
    await until('dropped', has(p, "The connection dropped, so the menu wasn't read. Try again."))
    await p.unroute('**/api/menus')
    await nap(300)
    check('it was read, and nothing more is sent by itself', heard.length === 2 && saved() === '1:3', `${heard.length} ${saved()}`)
    await add(p, `${here}/menu.pdf?v=2`)
    await until('read again', has(p, 'Read February 2028'))
    check('one month, not two', heard.length === 3 && saved() === '1:3', `${heard.length} ${saved()}`)
  }

  // With the server gone: it says so, and nothing goes when it's back.
  const before = heard.length
  await down()
  await add(p, `${here}/menu.pdf?v=3`)
  await until('no connection', has(p, "The connection dropped, so the menu wasn't read. Try again."))
  await up()
  await p.reload()
  await until('back', has(p, 'School lunch'))
  await nap(500)
  check('nothing was kept to send later', heard.length === before && !fetched.some(f => f.includes('v=3')), fetched)

  // Shared to the installed page: read once, and the address is clean, so reloading reads nothing.
  await p.goto(`${p.site}${HOME}?title=Menu&text=${encodeURIComponent(`Lunch menu: ${here}/menu.pdf?shared=1.`)}`)
  await until('the share is read', has(p, 'Read February 2028'))
  check('once, and the address is clean', heard.length === before + 1 && new URL(p.url()).search === '' && fetched.includes('/menu.pdf?shared=1'), p.url())
  await p.reload()
  await until('reloaded', has(p, 'School lunch'))
  await nap(300)
  check('reloading reads nothing', heard.length === before + 1)
  await p.goto(`${p.site}${HOME}?text=just+some+words`)
  await until('a share with no link says so', has(p, "didn't include a link"))
  check('and reads nothing', heard.length === before + 1)

  // Shared before signing in: it waits, goes through signing in, and is read once there.
  const later = await person('school.family', '', `${HOME}?url=${encodeURIComponent(`${here}/menu.pdf?later=1`)}`)
  await until('waits for signing in', has(later, 'Sign in to see the lunch menu.', 'The menu you shared will be read once you\'re in.'))
  await later.getByRole('link', { name: 'Sign in', exact: true }).click()
  await later.fill('form[action^="/dev-login"] input', ANA)
  await later.click('form[action^="/dev-login"] button')
  await until('read after signing in', has(later, 'Read February 2028'), 4000)
  check('once', heard.length === before + 2 && fetched.includes('/menu.pdf?later=1') && new URL(later.url()).search === '', later.url())

  // The manifest the page names: the canvas page's, once this is the app's main page, as a home-screen copy of the app has it.
  const manifest = await (await p.request.get(await p.evaluate(() => document.querySelector('link[rel=manifest]').href))).json()
  check('the installed page takes shares', manifest.share_target?.action === HOME && manifest.share_target.method === 'GET' && manifest.share_target.params.url === 'url' && manifest.share_target.params.text === 'text')
  check('no server errors', serverErrors().length === 0, serverErrors())
  host.close()
})
