// Secret Santa in a browser: who you give to, wish lists, gifts, progress, a year that's over, and who sees what.
const { run, down, up, stop, nap, sql, check, until, tree, tap, shot, ready, mail, serverErrors } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = `ana@${at}`, BEN = `ben@${at}`, CAM = `cam@${at}`, DOT = `dot@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const id = k => `00000000-0000-4000-8000-0${n}0000${k}`
const X = id(1), NOW = id(2), OLD = id(3), OTHER = id(4), OTHERS = id(5)

run(async person => {
  // A draw's year decides whether it's on, so this one is always still to come.
  const year = Number(sql(`SELECT extract(year FROM now() AT TIME ZONE 'America/Denver')`)) + 1
  const pairs = (draw, ...list) => list.map(([g, r]) => `('${draw}', '${g}', '${g.split('@')[0]}', '${r}', '${r.split('@')[0]}')`).join(',')
  sql(`INSERT INTO secret_santa.exchanges (id, name, organizer, budget) VALUES ('${X}', 'Cousins ${n}', '${ANA}', '$50'), ('${OTHER}', 'Strangers ${n}', '${DOT}', '');
    INSERT INTO secret_santa.members (exchange_id, email, name, household) VALUES ('${X}', '${ANA}', 'ana', 'a'), ('${X}', '${BEN}', 'ben', 'b'), ('${X}', '${CAM}', 'cam', 'c');
    INSERT INTO secret_santa.draws (id, exchange_id, year, letter, budget, drawn_by) VALUES ('${NOW}', '${X}', ${year}, 'x', '$50', '${ANA}'), ('${OLD}', '${X}', ${year - 2}, 'x', '$40', '${ANA}'), ('${OTHERS}', '${OTHER}', ${year}, 'x', '', '${DOT}');
    INSERT INTO secret_santa.assignments (draw_id, giver_email, giver_name, receiver_email, receiver_name) VALUES ${pairs(NOW, [ANA, BEN], [BEN, CAM], [CAM, ANA])}, ${pairs(OLD, [ANA, CAM], [CAM, ANA])}, ${pairs(OTHERS, [DOT, CAM])};
    INSERT INTO secret_santa.wishes (draw_id, email, wishes) VALUES ('${OLD}', '${CAM}', 'An old kite')`)

  const nobody = await person('santa', `eve@${at}`)
  await until('someone in none', has(nobody, "not in a gift exchange yet", `eve@${at}`))
  check("can't change one", (await nobody.api('PUT', `/api/draws/${NOW}/wishes`, { wishes: 'x' })).status() === 404 && (await nobody.api('PUT', `/api/draws/${NOW}/bought`, { bought: true })).status() === 404)
  check('nor one that never was', (await nobody.api('PUT', '/api/draws/x/bought', { bought: true })).status() === 404)

  const ana = await person('santa', ANA), ben = await person('santa', BEN)
  await until('who she gives to', has(ana, `Cousins ${n}`, `${year} Secret Santa is on`, "You're Santa for ben.", 'Up to $50', "hasn't written a wish list yet", '0 of 3 wish lists in · 0 of 3 gifts bought', 'Organize'))
  await until('who he does', has(ben, "You're Santa for cam."))
  const refused = await Promise.all([['GET', ''], ['PUT', '/members', { lines: '' }], ['POST', '/draws', { letter: 'hr', confirm: `Cousins ${n}` }], ['POST', '/practice', { letter: 'hr' }]].map(([how, what, body]) => ben.api(how, `/api/exchanges/${X}${what}`, body)))
  check('only its organizer gets in', refused.every(r => r.status() === 404) && (await ben.api('POST', `/api/draws/${NOW}/remind`)).status() === 404 && (await ben.api('PUT', `/api/draws/${NOW}/wishes-for`, { email: CAM, wishes: 'x' })).status() === 404)
  check('and no organizing', !(await tree(ben)).includes('Organize'))
  const sent = await (await ben.api('GET', '/api/home')).text()
  check('nobody else has whom, nor emails', !sent.includes(ANA) && !sent.includes(CAM) && (sent.match(/"recipient"/g) ?? []).length === 1 && !sent.includes('Strangers'), sent)

  await tap(ben, 'Write my wish list')
  await ben.fill('dialog textarea', 'Socks, size 9\nhttps://www.example.com/socks.')
  await shot(ben, 'santa-write')
  await ben.click('dialog [value=ok]')
  await until('his list', has(ben, 'Your wish list', 'Socks, size 9', 'This is what your Santa sees', 'Edit my wish list', '1 of 3 wish lists in'))
  check('saved', sql(`SELECT wishes FROM secret_santa.wishes WHERE draw_id = '${NOW}' AND email = '${BEN}'`).startsWith('Socks'))
  const told = () => sql(`SELECT string_agg(giver_email, ',') FROM secret_santa.assignments WHERE draw_id = '${NOW}' AND wishes_told_at IS NOT NULL`)
  const wish = wishes => ben.api('PUT', `/api/draws/${NOW}/wishes`, { wishes })
  await until('and his Santa is emailed', () => mail.length === 1)
  check('as Santa would', mail[0].to === ANA && mail[0].head.includes('From: "Santa" <post@') && mail[0].head.includes("Subject: Secret Santa: ben's wish list is in") && mail[0].text.includes('Hi ana,') && mail[0].text.includes('ben just wrote their wish list. See it at http://santa.localhost:8090.'), mail[0])
  check('which the Scala app can tell', told() === ANA, told())
  await wish(' Socks, size 9\nhttps://www.example.com/socks. ')
  await wish('Socks, size 9, and a hat')
  await nap(500)
  check('not for the same list, nor twice in an hour', mail.length === 1, mail)
  sql(`UPDATE secret_santa.assignments SET wishes_told_at = now() - interval '61 minutes' WHERE draw_id = '${NOW}' AND giver_email = '${ANA}'`)
  await wish('')
  await nap(500)
  check('nor for a list cleared', mail.length === 1, mail)
  // Two at once are one change to tell of.
  await Promise.all([wish('Socks, size 9\nhttps://www.example.com/socks.'), wish('Socks, size 9\nhttps://www.example.com/socks. ')])
  await until('a change is told, later on', () => mail.length === 2 && mail[1].to === ANA && mail[1].head.includes('ben updated their wish list') && mail[1].text.includes("See what's new at"))
  await ana.reload()
  await until('which his Santa sees', has(ana, "ben's wish list", 'Socks, size 9', 'Open example.com/socks'))
  await shot(ana, 'santa')

  await tap(ana, 'I bought it')
  await ana.waitForSelector('dialog button.danger, dialog [value=ok]')
  await shot(ana, 'santa-bought')
  await ana.click('dialog [value=ok]')
  await until('bought', has(ana, 'Bought ✓', '1 of 3 gifts bought'))
  check('in the database', sql(`SELECT giver_email FROM secret_santa.assignments WHERE draw_id = '${NOW}' AND bought_at IS NOT NULL`) === ANA)
  await tap(ana, 'Bought ✓')
  await ana.click('dialog [value=ok]')
  await until('or not after all', has(ana, 'I bought it', '0 of 3 gifts bought'))

  // Only what's near the screen can be pressed.
  await ana.mouse.move(200, 500)
  await ana.mouse.wheel(0, 3000)
  await until('further down', () => ana.evaluate(() => [...document.querySelectorAll('#access *')].some(e => ((e.getAttribute('aria-label') ?? '') + e.textContent).includes('Past years'))))
  await tap(ana, 'Past years')
  await until('a year gone by', has(ana, `Cousins ${n}, ${year - 2}`, 'An old kite', 'Not marked bought.'))
  await shot(ana, 'santa-past')
  check('is kept as it was', (await ana.api('PUT', `/api/draws/${OLD}/bought`, { bought: true })).status() === 409 && (await ana.api('PUT', `/api/draws/${OLD}/wishes`, { wishes: 'x' })).status() === 409)
  check('a list can be too long', (await ana.api('PUT', `/api/draws/${NOW}/wishes`, { wishes: 'x'.repeat(4001) })).status() === 400)

  // Typed with no server there, it isn't lost.
  await ready(ben)
  await down()
  await tap(ben, 'Edit my wish list')
  await ben.fill('dialog textarea', 'A better hat')
  await ben.click('dialog [value=ok]')
  await until('says it was not saved', has(ben, "wasn't saved", 'Try again'))
  await up()
  await tap(ben, 'Try again')
  check('and has what was typed', await ben.inputValue('dialog textarea') === 'A better hat')
  await ben.click('dialog [value=ok]')
  await until('then it is', has(ben, 'A better hat', 'Edit my wish list'))
  await tap(ben, 'Edit my wish list')
  await ben.fill('dialog textarea', '')
  await ben.click('dialog [value=ok]')
  await ben.waitForSelector('dialog button.danger')
  await ben.click('dialog button.danger')
  await until('cleared, once sure', has(ben, "You haven't written a wish list yet."))
  await ready(ben)
  await down()
  await ben.reload()
  await until('opens with the server gone', has(ben, "You're Santa for cam."))
  check('and nobody else was emailed', mail.length === 2, mail)
  // Someone listed who has never signed in may have a link sent; a stranger may not.
  await up()
  for (const [who, sent] of [[`eli@${at}`, false], [CAM, true]]) {
    const p = await person('santa'), before = mail.length
    await p.goto(`${p.site}/auth/signin?return=%2F`)
    await p.fill('form[action^="/email/send"] input[name=email]', who)
    await p.click('form[action^="/email/send"] button')
    await p.waitForSelector('text=Check your email')
    check(sent ? 'someone in an exchange can sign in by email' : 'a stranger is sent no link', mail.length - before === (sent ? 1 : 0), mail.slice(before))
  }
  // An email on its way when the server's told to stop still goes.
  const cam = await person('santa', CAM), had = mail.length
  await cam.api('PUT', `/api/draws/${NOW}/wishes`, { wishes: 'A lamp' })
  check('stopping sends what is left', await stop() === 0 && mail.length === had + 1 && mail[had].to === BEN, mail.slice(had))
  check('no server errors', serverErrors().length === 0, serverErrors())
  sql(`DELETE FROM secret_santa.exchanges WHERE id IN ('${X}', '${OTHER}')`)
})
