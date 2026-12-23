// Running a gift exchange in a browser: starting one, who's in it, never-pairs, a new email, practice, the real draw,
// wish lists for others and reminders. The draw is only ever in the local database, among made-up people.
const { run, down, up, nap, sql, check, until, tree, tap, shot, mail, serverErrors } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, NAME = `Neighbors ${n}`, BOSS = 'admin@example.com'
const who = name => `${name}@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

run(async person => {
  sql(`DELETE FROM secret_santa.exchanges WHERE organizer = '${BOSS}'`)
  const p = await person('santa', BOSS)
  // Only what's near the screen can be pressed.
  const reach = async (name, down = true) => {
    await p.mouse.move(200, 400)
    for (let i = 0; i < 30; i++) {
      if (await p.evaluate(w => [...document.querySelectorAll('#access *')].some(e => !e.children.length && ((e.getAttribute('aria-label') ?? '') + e.textContent).includes(w)), name)) return tap(p, name)
      await p.mouse.wheel(0, down ? 300 : -300)
      await nap(60)
    }
    throw Error('never saw ' + name)
  }
  const top = async () => { await p.mouse.move(200, 400); await p.mouse.wheel(0, -9000); await nap(80) }
  const fill = async (...values) => {
    await p.waitForSelector('dialog[open]')
    const boxes = await p.$$('dialog .fields :is(input, select, textarea)')
    for (const [i, v] of values.entries()) if (v !== null) await (await boxes[i].evaluate(e => e.tagName) === 'SELECT' ? boxes[i].selectOption(v) : boxes[i].fill(v))
  }
  const ok = () => p.click('dialog [value=ok]')

  const guest = await person('santa', who('ana'))
  await until('nobody else can start one', has(guest, 'not in a gift exchange yet'))
  check('nor is offered to', !(await tree(guest)).includes('Start a gift') && (await guest.api('POST', '/api/exchanges', { name: 'x' })).status() === 403)

  await until('an admin may', has(p, 'Start a gift exchange'))
  await p.locator('#actions button', {hasText:'Start a gift exchange'}).click()
  await fill(NAME, '$50')
  await ok()
  await until('and is running it', has(p, 'Add people', 'Add at least two people first', 'Up to $50', 'People (0)'))
  const X = sql(`SELECT id FROM secret_santa.exchanges WHERE name = '${NAME}'`)
  check('at an address of its own', p.url().endsWith(`?organize=${X}`), p.url())

  await reach('Add people')
  await fill(`Ana, ${who('ana')}, A\nBen, not-an-email, A\nCam, ${who('cam')}, B`)
  await ok()
  await until('a slip saves nothing', has(p, "Line 2: the email address doesn't look right.", 'Nothing was saved', 'Fix the list'))
  check('at all', sql(`SELECT count(*) FROM secret_santa.members WHERE exchange_id = '${X}'`) === '0')
  await shot(p, 'santa-run-problem')
  await tap(p, 'Fix the list')
  check('and keeps what was typed', (await p.inputValue('dialog textarea')).includes('not-an-email'))
  await fill(['ana,A', 'ben,A', 'cam,B', 'dot,B', 'eli,C'].map(x => { const [a, home] = x.split(','); return `${a[0].toUpperCase()}${a.slice(1)}, ${who(a)}, ${home}` }).join('\n'))
  await ok()
  await until('then five are in it', has(p, 'People (5)', `${who('eli')} · C`, 'Practice draw'))
  await top()
  await shot(p, 'santa-run')

  await reach('Add a pair')
  await fill('Ana', 'Cam')
  await ok()
  await until('a never-pair, both ways', async () => sql(`SELECT count(*) FROM secret_santa.never_pairs WHERE exchange_id = '${X}'`) === '2')
  await reach('Remove')
  await until('one dropped', async () => sql(`SELECT count(*) FROM secret_santa.never_pairs WHERE exchange_id = '${X}'`) === '1')
  await p.click('text=Undo')
  await until('and put back', async () => sql(`SELECT count(*) FROM secret_santa.never_pairs WHERE exchange_id = '${X}'`) === '2')
  check('not with someone who is not in it', (await p.api('PUT', `/api/exchanges/${X}/never-pairs`, { pairs: [{ giver: who('ana'), receiver: 'x@example.com' }] })).status() === 400)

  await top()
  await reach('Practice draw')
  await until('a practice draw', has(p, 'Only practice', 'Your mission: get a gift for'))
  await shot(p, 'santa-run-practice')
  await reach('Show the 5 practice pairs')
  await until('its pairs, when asked', has(p, 'Ana gives to'))
  await top()
  await reach('Letter: The Human Resistance')
  await p.waitForSelector('dialog .picker')
  await p.click('dialog .picker >> text=Santissimo')
  await until('another letter', has(p, 'Letter: Santissimo'))
  const practice = async () => (await (await p.api('POST', `/api/exchanges/${X}/practice`, { letter: 'mafia' })).json())
  const some = await Promise.all(Array.from({ length: 12 }, practice))
  check('keeps to the rules', some.every(d => d.pairs.length === 5 && d.letter.includes('$50') && d.pairs.every(q => !['Ana Ben', 'Cam Dot', 'Ana Cam'].includes([q.giver, q.receiver].sort().join(' ')))), some)
  check('is kept nowhere, and nobody is emailed', sql(`SELECT count(*) FROM secret_santa.draws WHERE exchange_id = '${X}'`) === '0' && mail.length === 0)

  await reach('Draw names for real')
  await fill('Neighbours')
  await shot(p, 'santa-run-draw')
  await ok()
  await until('the real one needs its name typed', has(p, `Type the exchange's name, ${NAME}, to confirm`))
  check('or nothing happens', sql(`SELECT count(*) FROM secret_santa.draws WHERE exchange_id = '${X}'`) === '0')
  await reach('Draw names for real')
  await fill(NAME)
  await ok()
  await until('names drawn', has(p, 'Secret Santa is on', '0 of 5 wish lists in', 'Letter waiting', '5 letters still to go out', "Remind whoever's behind"))
  check('once', sql(`SELECT letter || ' ' || budget || ' ' || drawn_by FROM secret_santa.draws WHERE exchange_id = '${X}'`) === `mafia $50 ${BOSS}` && (await p.api('POST', `/api/exchanges/${X}/draws`, { letter: 'hr', confirm: NAME })).status() === 409)
  check('everyone gives and gets once, outside their household and the never-pairs', sql(`SELECT count(DISTINCT a.giver_email) || ' ' || count(DISTINCT a.receiver_email) || ' ' || count(*) FILTER (WHERE g.household = r.household OR EXISTS (SELECT 1 FROM secret_santa.never_pairs v WHERE v.exchange_id = '${X}' AND v.giver_email = a.giver_email AND v.receiver_email = a.receiver_email))
    FROM secret_santa.assignments a JOIN secret_santa.draws d ON d.id = a.draw_id AND d.exchange_id = '${X}' JOIN secret_santa.members g ON g.exchange_id = '${X}' AND g.email = a.giver_email JOIN secret_santa.members r ON r.exchange_id = '${X}' AND r.email = a.receiver_email`) === '5 5 0')
  await nap(500)
  check('with the letters left to the Scala app', mail.length === 0 && sql(`SELECT count(*) FROM secret_santa.assignments a JOIN secret_santa.draws d ON d.id = a.draw_id WHERE d.exchange_id = '${X}' AND a.emailed_at IS NULL AND a.send_failures = 0`) === '5')
  const told = await (await p.api('GET', `/api/exchanges/${X}`)).text()
  check('and the organizer not told who has whom', !/recipient|giver_|"receiver":"(?!ana|cam)/.test(told), told)
  await top()
  await shot(p, 'santa-run-on')

  const D = sql(`SELECT id FROM secret_santa.draws WHERE exchange_id = '${X}'`)
  const santaOf = name => sql(`SELECT giver_email FROM secret_santa.assignments WHERE draw_id = '${D}' AND receiver_email = '${who(name)}'`)
  await reach('Eli')
  await fill('A red scarf')
  await ok()
  await until('a list written for someone', has(p, '1 of 5 wish lists in'))
  await until('their Santa is told', () => mail.length === 1 && mail[0].to === santaOf('eli') && mail[0].text.includes('Eli just wrote'))
  mail.length = 0

  await reach("Remind whoever's behind")
  await p.waitForSelector('dialog[open]')
  await ok()
  await until('whoever is behind is reminded', () => mail.length === 5)
  check('of what they have to do', mail.filter(m => m.head.includes('what would you like?')).map(m => m.to).sort().join() === ['ana', 'ben', 'cam', 'dot'].map(who).join() && mail.filter(m => m.head.includes("Eli's list is in")).map(m => m.to).join() === santaOf('eli'), mail)
  const [a, b] = await Promise.all([p.api('POST', `/api/draws/${D}/remind`), p.api('POST', `/api/draws/${D}/remind`)])
  await nap(400)
  check('but not again the same day', mail.length === 5 && (await a.json()).said.includes('5 already sent') && b.ok(), [mail.length, await a.text(), b.status()])
  mail.length = 0

  await reach("Change someone's email")
  await fill('Eli', who('elias'))
  await ok()
  await until('a new email', has(p, `${who('elias')} · C`))
  const left = sql(`SELECT (SELECT count(*) FROM secret_santa.assignments WHERE '${who('eli')}' IN (giver_email, receiver_email)) + (SELECT count(*) FROM secret_santa.wishes WHERE email = '${who('eli')}') + (SELECT count(*) FROM secret_santa.nudges WHERE email = '${who('eli')}') + (SELECT count(*) FROM secret_santa.members WHERE email = '${who('eli')}')`)
  check('takes everything along', left === '0' && sql(`SELECT wishes FROM secret_santa.wishes WHERE email = '${who('elias')}'`) === 'A red scarf', left)
  check('unless someone has it', (await p.api('PUT', `/api/exchanges/${X}/email`, { from: who('elias'), to: who('ana') })).status() === 409)
  const drop = await (await p.api('PUT', `/api/exchanges/${X}/members`, { lines: `Ana, ${who('ana')}, A\nBen, ${who('ben')}, B` })).json()
  check("nobody drawn can be dropped", drop.problems.length === 3 && drop.members.length === 5 && drop.problems[0].includes('draw. To give them a new address'), drop)

  // Last year's pairs are kept out, unless they're allowed.
  sql(`UPDATE secret_santa.draws SET year = year - 1 WHERE id = '${D}'`)
  const last = new Set(sql(`SELECT giver_name || '>' || receiver_name FROM secret_santa.assignments WHERE draw_id = '${D}'`).split('\n'))
  const tries = async avoidLastYear => (await Promise.all(Array.from({ length: 20 }, () => p.api('POST', `/api/exchanges/${X}/practice`, { letter: 'hr', avoidLastYear }).then(r => r.ok() ? r.json() : { pairs: [] })))).some(d => d.pairs.some(q => last.has(`${q.giver}>${q.receiver}`)))
  check("last year's pairs don't come up", !(await tries(true)) && await tries(false))
  await p.reload()
  await until('and it says so', has(p, "Don't repeat anyone's", 'Practice draw'))

  check('no server errors', serverErrors().length === 0, serverErrors())
  await down()
  await reach('Practice draw')
  await until('with no signal it says so', has(p, "Couldn't reach the server"))
  await up()
  await top()
  await reach('Santa', false)
  await until('and back', has(p, 'Secret Santa', 'Start a gift exchange', `Organize ${NAME}`))
  sql(`DELETE FROM secret_santa.exchanges WHERE id = '${X}'`)
})
