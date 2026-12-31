// Move the Butte's crew links: a leader shares one piece, and whoever opens the link sees it as a dancer in only that
// piece does, with nobody signed in. A new link or turning it off stops the old one at once.
const { run, sql, check, until, tree, tap, reach, shot, ready, serverErrors } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, LEE = `lee@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const lacks = (p, ...words) => async () => { const t = await tree(p); return words.every(w => !t.includes(w)) }
// 10 in the morning in Colorado, the day before Roller Disco's Christmas rehearsal, wherever and whenever this runs.
const clock = async p => { await ready(p); await p.clock.install({ time: new Date('2026-12-24T17:00:00Z') }); await p.reload() }
const code = () => sql(`SELECT code FROM dance.crew_links WHERE piece = 'uprising' AND off_at IS NULL`)

const DATES = require('fs').readFileSync(__dirname + '/dance-schedule.json', 'utf8')
const tidy = () => sql(`DELETE FROM dance.todos WHERE added_by = 'test'; DELETE FROM dance.videos WHERE added_by = 'test';
  DELETE FROM dance.piece_leaders WHERE email LIKE '%@%.example.com'; DELETE FROM dance.people WHERE email LIKE '%@%.example.com';
  DELETE FROM dance.dancers_seen WHERE email LIKE '%@%.example.com'; DELETE FROM dance.crew_links WHERE made_by LIKE '%@%.example.com'`)

run(async person => {
  tidy()
  sql(`DELETE FROM dance.schedule; INSERT INTO dance.schedule (body) VALUES ('${DATES.replaceAll("'", "''")}')`)
  sql(`INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test');
    INSERT INTO dance.todos (id, text, piece, added_by) VALUES ('${n}-a', 'Skates ${n}', 'roller-disco', 'test'), ('${n}-b', 'Bios ${n}', NULL, 'test'), ('${n}-c', 'Knee pads ${n}', 'uprising', 'test');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, state, added_by) VALUES ('${n}-v', 'uprising', 'Walk on ${n}', 'x', 'local/dance/none.mp4', 'ready', 'test'), ('${n}-x', 'roller-disco', 'Spins ${n}', 'x', 'y', 'ready', 'test')`)

  // A leader shares their own piece, and only theirs.
  const lee = await person('dance', LEE)
  await clock(lee)
  await until('a leader can share their piece', has(lee, 'Share with dancers'))
  await reach(lee, 'Share Uprising', true, false)
  check('and not one they don\'t lead', !(await tree(lee)).includes('Share Roller Disco'))
  check('nor by asking', (await lee.api('POST', '/api/dance/crew/roller-disco', {})).status() === 403)
  await tap(lee, 'Share Uprising')
  await until('what the link does', async () => /Share with Uprising's dancers[\s\S]*works until Mar 6, 2027/.test(await lee.innerText('dialog')))
  await shot(lee, 'dance-crew-share')
  const first = code()
  check('one link, kept', first.length >= 20)
  await lee.keyboard.press('Escape')
  await tap(lee, 'Share Uprising')
  await until('the same link again', async () => (await lee.locator('dialog').count()) > 0)
  check('not another', code() === first)
  await lee.keyboard.press('Escape')

  // A dancer opens it with nobody signed in.
  const crew = await person('dance')
  await crew.goto(`${crew.site}/crew/${first}`)
  await clock(crew)
  await until('their piece, as a dancer in it', has(crew, '56 days', 'Uprising rehearsal', 'Videos', `Knee pads ${n}`, `Bios ${n}`))
  await until('and nothing of the other, nor any picking', lacks(crew, `Skates ${n}`, 'Which pieces', 'Your pieces', 'Sign in for the rehearsal music', 'Share Uprising'))
  await shot(crew, 'dance-crew-home')
  await tap(crew, 'Videos')
  await until('its videos', has(crew, `Walk on ${n}`))
  check('only its videos', !(await tree(crew)).includes(`Spins ${n}`))
  const asks = async (method, path, data) => (await crew.api(method, path, data)).status()
  check('another piece\'s video is refused', await asks('GET', `/api/dance/videos/${n}-x/file`) === 403)
  check('and its song', await asks('GET', '/api/dance/music/roller-disco/song?version=x&from=0') === 403)
  check('its own formations come', await asks('GET', '/api/dance/stage/uprising') === 200)
  check('nothing can be changed', await asks('POST', '/api/dance/changes', { kind: 'piece', id: 'roller-disco', on: true }) === 401 && await asks('POST', '/api/dance/crew/uprising', {}) === 401)
  await tap(crew, 'Home')
  await tap(crew, `Knee pads ${n}`)
  await crew.reload()
  await until('a tick stays on the device', has(crew, `✓  Knee pads ${n}`))
  check('and nowhere else', sql(`SELECT count(*) FROM dance.people WHERE email LIKE '%@${at}'`) === '0')

  // A new link stops the old one.
  await tap(lee, 'Share Uprising')
  await until('the sheet', async () => (await lee.locator('dialog').count()) > 0)
  await lee.click('dialog >> text=Make a new link')
  await until('asked first', async () => /stops working/.test(await lee.innerText('dialog')))
  await lee.click('dialog [value=ok]')
  await until('a new one', async () => code() !== first && code() !== '')
  check('the old one is off for the dancer at once', await asks('GET', '/api/dance') === 401)
  await crew.goto(`${crew.site}/crew/${first}`)
  await until('and says so when opened', async () => (await crew.content()).includes('This link has stopped working'))

  // Turning it off.
  await crew.goto(`${crew.site}/crew/${code()}`)
  check('the new one works', await asks('GET', '/api/dance') === 200)
  await lee.keyboard.press('Escape')
  await tap(lee, 'Share Uprising')
  await until('the sheet once more', async () => (await lee.locator('dialog').count()) > 0)
  await lee.click('dialog >> text=Turn the link off')
  await lee.click('dialog [value=ok]')
  await until('off', async () => sql(`SELECT count(*) FROM dance.crew_links WHERE piece = 'uprising' AND off_at IS NULL`) === '0')
  check('for the dancer too', await asks('GET', '/api/dance') === 401)

  check('no server errors', serverErrors().length === 0, serverErrors())
  tidy()
})
