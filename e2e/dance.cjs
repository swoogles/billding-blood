// Move the Butte in a browser: the countdown and schedule with no one signed in, picks that follow a person, leaders' to-dos, and no signal.
const { run, down, up, sql, check, until, tree, tap, status, shot, ready, serverErrors } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, LEE = `lee@${at}`, OLD = `old@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const lacks = (p, word) => async () => !(await tree(p)).includes(word)
const prefs = who => JSON.parse(sql(`SELECT body FROM dance.people WHERE email = '${who}'`) || '{}')
// 10 in the morning in Colorado, the day before Roller Disco's Christmas rehearsal, wherever and whenever this runs.
const clock = async p => { await p.clock.install({ time: new Date('2026-12-24T17:00:00Z') }); await p.reload() }
const add = async (p, text, whose) => {
  await tap(p, 'Add a to-do')
  await p.fill('dialog input', text)
  if (whose) await p.locator('dialog select').selectOption(whose)
  await p.click('dialog [value=ok]')
}

run(async person => {
  sql(`INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test');
    INSERT INTO dance.people (email, body) VALUES ('${OLD}', '{"pieces":["uprising"],"done":[],"own":[{"id":"a","text":"From before","done":true}]}');
    INSERT INTO dance.todos (id, text, piece, added_by) VALUES ('${n}-a', 'Skates ${n}', 'roller-disco', 'test'), ('${n}-b', 'Bios ${n}', NULL, 'test');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, state, added_by) VALUES ('${n}-v', 'uprising', 'Walk on ${n}', 'x', 'local/dance/none.mp4', 'ready', 'test'), ('${n}-w', 'uprising', 'Lifts ${n}', 'x', NULL, 'processing', 'test'), ('${n}-x', 'roller-disco', 'Spins ${n}', 'x', 'y', 'ready', 'test')`)

  const p = await person('dance')
  await clock(p)
  await until('opens without signing in', has(p, '56 days', 'until opening night', 'Which pieces are you in?', 'Roller Disco rehearsal', 'Tomorrow', 'Sign in'))
  await shot(p, 'dance-new')
  await tap(p, 'Pick your pieces')
  await until('the pieces', has(p, 'Uprising', 'Theatrical Lyrical', 'Fridays'))
  await tap(p, 'Uprising')
  await shot(p, 'dance-pieces')
  await tap(p, 'Back')
  await until("then what's next is theirs", has(p, 'Uprising rehearsal', 'Sun, Dec 27', 'In 3 days'))
  check('and is asked no more', !(await tree(p)).includes('Which pieces'))
  await add(p, 'Knee pads')
  await until('a to-do of their own', has(p, 'Knee pads'))
  await tap(p, 'Whole schedule')
  await until('the schedule', has(p, '5 rehearsals left, 1 before the first showing', 'First Showing', 'Dress rehearsal', 'Finale', 'Show 2 past dates'))
  check('without the other piece', !(await tree(p)).includes('Roller Disco rehearsal'))
  await shot(p, 'dance-schedule')
  await tap(p, 'past dates')
  await until('with what has been', has(p, 'Sun, Dec 13'))
  await p.goBack()
  await until('back home', has(p, 'Add a to-do'))
  await p.reload()
  await until('kept on the device', has(p, 'Uprising rehearsal', 'Knee pads'))
  check('nobody signed out can change anything', (await p.api('GET', '/api/dance')).status() === 401 && (await p.api('POST', '/api/dance/changes', { kind: 'skip' })).status() === 401)

  // The same browser, now signed in.
  await p.goto(p.site + '/auth/signin?return=/')
  await p.fill('form[action^="/dev-login"] input', ANA)
  await p.click('form[action^="/dev-login"] button')
  await p.waitForURL(u => u.host.startsWith('dance'))
  await until('signing in brings them along', () => { const d = prefs(ANA); return d.pieces?.[0] === 'uprising' && d.own?.[0]?.text === 'Knee pads' && d.chosen })
  await until("and shows what leaders posted", has(p, `Bios ${n}`, 'Knee pads'))
  check("but not for a piece they aren't in", !(await tree(p)).includes(`Skates ${n}`))
  await tap(p, 'Videos')
  await until('the videos for their piece', has(p, `Walk on ${n}`, `Lifts ${n}`, 'Still being made'))
  check('and no others', !(await tree(p)).includes(`Spins ${n}`))
  const film = id => p.context().request.get(`${p.site}/api/dance/videos/${id}/file`, { maxRedirects: 0 }).then(r => r.status())
  check('one opens where the bucket is known', await film(`${n}-v`) === (process.env.BUCKET_NAME ? 303 : 503), await film(`${n}-v`))
  check("and one that isn't made doesn't", await film(`${n}-w`) === 404)
  await p.goBack()
  await tap(p, `Bios ${n}`)
  await until('ticked', () => prefs(ANA).done.includes(`${n}-b`))
  check('known to the leaders', sql(`SELECT count(*) FROM dance.dancers_seen WHERE email = '${ANA}'`) === '1')
  check("but can't post", (await p.api('PUT', `/api/dance/todos/${n}-c`, { text: 'x', piece: 'uprising' })).status() === 403 && (await p.api('DELETE', `/api/dance/todos/${n}-b`)).status() === 403)

  const old = await person('dance', OLD)
  await until('reads what the Scala app saved', has(old, 'From before', 'Uprising'))
  check('and asks nothing', !(await tree(old)).includes('Which pieces'))

  const lee = await person('dance', LEE)
  await clock(lee)
  await until('a leader', has(lee, `Skates ${n}`))
  // Only what's near the screen can be pressed.
  await lee.mouse.move(200, 500)
  await lee.mouse.wheel(0, 3000)
  await add(lee, `Hair up ${n}`, 'Uprising dancers')
  await until('posts one', () => sql(`SELECT piece FROM dance.todos WHERE text = 'Hair up ${n}'`) === 'uprising')
  check('for that piece only', (await lee.api('PUT', `/api/dance/todos/${n}-a`, { text: 'x', piece: 'uprising' })).status() === 403 && (await lee.api('PUT', `/api/dance/todos/${n}-c`, { text: 'x', piece: 'roller-disco' })).status() === 403)
  await shot(lee, 'dance-leader')
  await tap(lee, 'Edit')
  await lee.fill('dialog input', `Hair down ${n}`)
  await lee.click('dialog [value=ok]')
  await until('and rewords it', () => sql(`SELECT count(*) FROM dance.todos WHERE text = 'Hair down ${n}'`) === '1')

  await p.reload()
  await until('which dancers see', has(p, `Hair down ${n}`))
  await ready(p)
  await down()
  await p.reload()
  await until('opens with the server gone', has(p, '56 days', 'Knee pads', `Hair down ${n}`))
  await tap(p, 'Knee pads')
  await until('a change waits', async () => /1 waiting/.test(await status(p)))
  await shot(p, 'dance')
  await up()
  // The page's own clock stands still here, so it's moved on for it.
  await p.clock.runFor(60000)
  await until('and is sent', () => prefs(ANA).own[0].done === true, 40000)
  await until('nothing waiting', async () => await status(p) === '')
  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM dance.todos WHERE text LIKE '%${n}'; DELETE FROM dance.videos WHERE added_by = 'test'; DELETE FROM dance.piece_leaders WHERE email = '${LEE}'; DELETE FROM dance.people WHERE email LIKE '%@${at}'; DELETE FROM dance.dancers_seen WHERE email LIKE '%@${at}'`)
})
