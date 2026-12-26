// School reading a month's menu from a link: shared to the page or typed into it, fetched from a stand-in for the school's file host,
// read by a stand-in for Claude, checked, and saved with the PDF. Nothing here reaches the real school or the real Claude.
const http = require('http'), crypto = require('crypto')
const { run, up, down, sql, check, until, tree, tap, shot, serverErrors, PORT } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n% a made-up menu\n'), crypto.randomBytes(40_000)])
const menu = days => '```json\n' + JSON.stringify({ month: '2028-02', dailyNote: ' Fruit daily. ', days }) + '\n```'
const FIRST = menu([
  { day: 1, items: ['Bean soup', ' ', 'Roll'], vegetarian: true, allergens: [' Wheat ', 'wheat'] },
  { day: 2, items: ['Pasta'], allergens: ['egg'] }, { day: 3, noSchool: true, note: 'Teachers away' },
  { day: 5, items: ['Weekend'] }, { day: 31, items: ['Nowhere'] }, { day: 2, items: ['Again'] },
])
const AGAIN = menu([{ day: 7, items: ['Rice'] }])

run(async person => {
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'group:family', 'test') ON CONFLICT DO NOTHING`)
  sql(`DELETE FROM school.menus; INSERT INTO school.menus (month, source_url, pdf, read_by) VALUES ('2028-03-01', 'https://x.finalsite.net/march.pdf', '%PDF-1.4 other', 'ana@example.com');
    INSERT INTO school.lunch_days (day, month, items) VALUES ('2028-03-01', '2028-03-01', '{March stew}')`)

  const heard = []
  let reply = { status: 200, body: { stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 }, content: [{ type: 'text', text: FIRST }] } }
  const fetched = []
  const host = http.createServer((q, r) => {
    if (q.method === 'POST') {
      let body = ''
      return q.on('data', d => { body += d }).on('end', () => { heard.push({ key: q.headers['x-api-key'], ...JSON.parse(body) }); r.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body)) })
    }
    fetched.push(q.url)
    const path = q.url.split('?')[0]
    if (path === '/menu.pdf') return r.writeHead(200, { 'content-type': 'application/pdf' }).end(pdf)
    if (path === '/moved.pdf') return r.writeHead(302, { location: '/menu.pdf' }).end()
    if (path === '/html.pdf') return r.writeHead(200, { 'content-type': 'text/html' }).end('<html>Not a menu</html>')
    if (path === '/big.pdf') return r.writeHead(200, { 'content-type': 'application/pdf' }).end(Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(15 * 1024 * 1024 + 8)]))
    r.writeHead(404).end('no')
  })
  await new Promise(r => host.listen(0, '127.0.0.1', r))
  const here = `http://127.0.0.1:${host.address().port}`
  const days = () => sql(`SELECT string_agg(day::text || ':' || no_school::text || ':' || array_to_string(items, '/') || ':' || vegetarian::text || ':' || array_to_string(allergens, '/') || ':' || coalesce(note, ''), ' ' ORDER BY day) FROM school.lunch_days WHERE month = '2028-02-01'`)

  // Without a key, it says so and fetches nothing.
  let p = await person('school.family', ANA)
  await until('the lunches', has(p, 'School lunch'))
  const add = (link, as = p) => as.api('POST', '/api/menus', { url: link })
  check('not set up', (await add(`${here}/menu.pdf`)).status() === 503 && fetched.length === 0)

  await down(); await up({ ANTHROPIC_API_KEY: 'stub-key', ANTHROPIC_URL: `${here}/v1/messages` })
  p = await person('school.family', ANA)
  await until('the lunches again', has(p, 'School lunch'))

  // Only the school's file host, only PDFs, only sensible ones; none of it reaches Claude.
  const nobody = await person('school.family', `cy@${at}`)
  check('only people who may use School', (await add(`${here}/menu.pdf`, nobody)).status() === 403 && heard.length === 0 && fetched.length === 0)
  for (const [link, status, what] of [
    ['https://example.com/menu.pdf', 400, 'another host'], ['http://x.finalsite.net/menu.pdf', 400, 'not https'], ['nonsense', 400, 'not a link'],
    [`${here}/menu.html`, 400, 'not a PDF link'], [`${here}/missing.pdf`, 422, 'a page that is gone'], [`${here}/moved.pdf`, 422, 'a redirect, which is not followed'],
    [`${here}/html.pdf`, 422, 'a file that is no PDF'], [`${here}/big.pdf`, 422, 'a file that is too big'],
  ]) {
    const r = await add(link)
    check(`refuses ${what}`, r.status() === status, `${r.status()} ${await r.text()}`)
  }
  check('nothing went to Claude, or was saved', heard.length === 0 && sql(`SELECT count(*) FROM school.menus WHERE month = '2028-02-01'`) === '0')
  check('it said why', (await (await add('https://example.com/menu.pdf')).text()).includes("isn't a link to the school's menu file"))
  check('no link at all', (await p.api('POST', '/api/menus', {})).status() === 400)

  // Claude says nonsense: refused, and nothing saved.
  reply = { status: 200, body: { stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 }, content: [{ type: 'text', text: 'I cannot read this.' }] } }
  const bad = await add(`${here}/menu.pdf`)
  check('a reply that is no menu', bad.status() === 502 && (await bad.text()).includes("wasn't a menu") && sql(`SELECT count(*) FROM school.menus WHERE month = '2028-02-01'`) === '0', bad.status())
  reply = { status: 529, body: { error: { message: 'Overloaded' } } }
  check('Claude busy', (await add(`${here}/menu.pdf`)).status() >= 500 && sql(`SELECT count(*) FROM school.menus WHERE month = '2028-02-01'`) === '0')

  // Typed into the page.
  reply = { status: 200, body: { stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 }, content: [{ type: 'text', text: FIRST }] } }
  heard.length = 0
  await tap(p, 'Add a menu')
  await shot(p, 'school-add')
  await p.fill('dialog input', `${here}/menu.pdf`)
  await p.click('dialog [value=ok]')
  await until('says what was read', has(p, 'Read February 2028', 'without school', 'Check it against the PDF'))
  await shot(p, 'school-read')
  check('Claude got the PDF whole, from the cheap model', heard.length === 1 && heard[0].key === 'stub-key' && heard[0].model === 'claude-haiku-5-5'
    && heard[0].messages[0].content[0].type === 'document' && Buffer.from(heard[0].messages[0].content[0].source.data, 'base64').equals(pdf)
    && heard[0].messages[0].content[1].text.includes('one square per weekday'), heard.length)
  check('saved as one month, checked against the calendar', days() === '2028-02-01:false:Bean soup/Roll:true:wheat: 2028-02-02:false:Pasta:false:egg: 2028-02-03:true::false::Teachers away', days())
  check('with its PDF, link, note and reader', sql(`SELECT source_url = '${here}/menu.pdf' AND daily_note = 'Fruit daily.' AND read_by = '${ANA}' AND pdf = decode('${pdf.toString('hex')}', 'hex') FROM school.menus WHERE month = '2028-02-01'`) === 't')
  check('another month is untouched', sql(`SELECT items[1] FROM school.lunch_days WHERE day = '2028-03-01'`) === 'March stew')
  const saved = await p.api('GET', '/menus/2028-02/pdf')
  check('the PDF can be checked', saved.status() === 200 && (await saved.body()).equals(pdf))
  const note = await tree(p)
  check('warnings are shown, to check against the PDF', note.includes('Nothing was read for') && note.includes('appeared twice'), note)

  // Read again: the month is replaced, not added to.
  reply = { status: 200, body: { stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 }, content: [{ type: 'text', text: AGAIN }] } }
  const again = await add(`${here}/menu.pdf?v=2`)
  const said = await again.json()
  check('read again, replacing the month', again.status() === 200 && said.month === '2028-02' && said.schoolDays === 1 && said.noSchoolDays === 0 && days() === '2028-02-07:false:Rice:false::', `${again.status()} ${days()}`)
  check('the link was fetched as given, with no redirect followed', fetched.includes('/menu.pdf?v=2') && !fetched.includes('/menu.pdf?v=2/'))

  // Shared to the installed page: the link is in the text, among words.
  reply = { status: 200, body: { stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 }, content: [{ type: 'text', text: FIRST }] } }
  const before = heard.length
  await p.goto(`http://school.family.localhost:${PORT}/?title=Menu&text=${encodeURIComponent(`Lunch menu: ${here}/menu.pdf?shared=1.`)}`)
  await until('the share is read', has(p, 'Read February 2028'))
  check('it reached Claude once, and the address is clean', heard.length === before + 1 && !p.url().includes('text=') && days().startsWith('2028-02-01:'), p.url())
  await p.goto(`http://school.family.localhost:${PORT}/?text=just+some+words`)
  await until('a share with no link says so', has(p, "didn't include a link"))
  check('and read nothing', heard.length === before + 1)

  const manifest = await (await p.api('GET', '/app.webmanifest')).json()
  check('the page takes shares', manifest.share_target?.action === '/' && manifest.share_target.method === 'GET' && manifest.share_target.params.url === 'url' && manifest.share_target.params.text === 'text', JSON.stringify(manifest.share_target))
  check('only the busy one was an error, and the key is never logged', serverErrors().length === 1 && serverErrors()[0].includes('school-menu') && !serverErrors().join().includes('stub-key'), serverErrors())
  host.close()
})
