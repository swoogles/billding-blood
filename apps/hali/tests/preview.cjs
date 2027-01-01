// The blood-web Hali (BLOOD_WEB_PLAN.md, Hali), served by the real server beside the canvas page, on a database of its own: the
// same promises as e2e/hali.cjs, with the same stand-ins for the calendars and Claude, then signing in and out, who may see it, the
// device keeping it, and the shared menu.
//   node apps/hali/build.mjs && PLAYWRIGHT=… node apps/hali/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const http = require('http')
const { HOME, BUILT, words, has, press, moved } = require('../../../e2e/next.cjs')('hali')
const { held, run, up, down, sql, pushes, pushAt, check, until, shot, ready, serverErrors, PORT } = require('../../../e2e/harness.cjs')
const films = require('../../../e2e/hali-films.cjs')

// A day `n` from today, as a calendar writes it.
const day = n => { const d = new Date(Date.now() + n * 86_400_000); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` }
const event = (uid, n, title, about) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:${day(n)}\r\nDTEND;VALUE=DATE:${day(n + 1)}\r\nSUMMARY:${title}\r\nDESCRIPTION:${about}\r\nEND:VEVENT\r\n`
const calendar = (...events) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events.join('')}END:VCALENDAR\r\n`
const named = (name, ...events) => calendar(...events).replace('VERSION:2.0\r\n', `VERSION:2.0\r\nX-WR-CALNAME:${name}\r\n`)
const CARD = { emoji: '⛸️', headline: 'Ice, cocoa and you', line: 'Mittens on: the pond is waiting.', colors: ['#1b2a4a', '#9fd3ff', '#f4fbff'], stage: films.coast }
// What a request to Claude says in words: with a photo, its content is the photo and then the words.
const said = a => { const c = a.messages[0].content; return typeof c === 'string' ? c : c.find(x => x.type === 'text').text }
// The `n`th button called exactly `name`.
const nth = (p, name, n) => p.getByRole('button', { name, exact: true }).nth(n).click()
const answer = p => p.click('form [type=submit]')

run(async person => {
  const asked = [], judged = []
  const cardReady = Promise.withResolvers()
  const elsewhere = http.createServer((q, r) => {
    if (q.url === '/mine.ics') return r.writeHead(200, { 'content-type': 'text/calendar' }).end(named('Mine', event('a', 3, 'Skating', 'Bring cocoa\\n#hali'), event('b', 2, 'Dentist', 'forms'), event('c', 9, 'Concert', '#hali front row'), event('d', -3, 'Picnic', '#hali'), event('e', 12, 'Anniversary dinner', 'table for two'), event('f', 15, 'Wine tasting', ''), event('g', 13, 'Car service', ''), event('j', 20, 'Josh Johnson - band camp', '')))
    // Same card inputs on both calendars: different notes change the card key,
    // and which key sorts first depends on the event date.
    if (q.url === '/hers.ics') return r.writeHead(200, { 'content-type': 'text/calendar' }).end(named('Hers', event('z', 9, 'Concert', '#HALI front row')))
    if (q.url === '/ours.ics') return r.writeHead(200, { 'content-type': 'text/calendar' }).end(calendar(event('m', 6, 'Movie night', 'popcorn #hali')))
    let body = ''
    q.on('data', d => { body += d }).on('end', () => {
      const sent = JSON.parse(body), title = /Plan: (.*)/.exec(said(sent))?.[1] ?? ''
      if (sent.system.includes('notice the fun plans')) {
        judged.push(sent)
        const picks = sent.messages[0].content.split('\n').map(l => /^(\d+)\. (.*)/.exec(l)).filter(m => m && /Anniversary|Wine/.test(m[2])).map(m => ({ n: +m[1], why: 'a night out for two' }))
        return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ picks }) }], stop_reason: 'end_turn', usage: {} }))
      }
      asked.push(sent)
      const card = title === 'Skating' || title === 'Dinner out' ? CARD : { ...CARD, headline: `${title}!`, stage: title === 'Concert' ? films.concert : films.dinner }
      const send = () => r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(card) }], stop_reason: 'end_turn', usage: {} }))
      if (title === 'Dinner out') cardReady.promise.then(send)
      else send()
    })
  })
  await new Promise(r => elsewhere.listen(0, '127.0.0.1', r))
  const at = `http://127.0.0.1:${elsewhere.address().port}`
  await down(); await up({ HALI_CALENDARS: `${at}/mine.ics`, ANTHROPIC_API_KEY: 'stub-key', ANTHROPIC_URL: `${at}/v1/messages` })
  const site = `http://hali.localhost:${PORT}`

  // Nobody signed in: the page says so, and links to signing in and back here.
  const out = await person('hali', '', HOME)
  await until('signed out', has(out, 'A few sweet things. Sign in to see them.'))
  check('sign in comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  check("what's ahead is for people signed in", (await out.request.get(`${site}/api/hali/plans`)).status() === 401)

  // Someone Hali hasn't let in is sent to ask, as on every page (web/bar.js), and the server tells them nothing. (Following that
  // redirect mid-load is a page error in Playwright's WebKit, so this reads what drives it.)
  const stranger = await person('hali', 'fam@example.com', '/api/me')
  check('somebody else is sent to ask', (await (await stranger.request.get(`${site}/api/apps`)).json()).ask.includes('/ask?app=hali&who='))
  check('and so is what they ask for', (await stranger.api('GET', '/api/hali/plans')).status() === 403 && (await stranger.api('GET', '/api/hali')).status() === 403)

  sql('DELETE FROM auth.request_alerts')
  // Asked before the page opens: opening it has the calendars looked through, and only what that look finds is told.
  const p = await person('hali', 'admin@example.com', '/api/me')
  check('an admin asks to be told', (await p.api('POST', '/api/alerts', { endpoint: pushAt('/hali'), on: true })).status() === 204)
  await p.goto(site + HOME)
  await until("what's coming up", has(p, 'Coming up', '2 fun things ahead', 'In 3 days', 'Skating', 'Concert'))
  check('a heading, then a card for each plan', await p.getByRole('heading', { level: 1 }).textContent() === 'Coming up' && await p.locator('article.plan').count() === 2)
  await until('the first visit begins at sunrise', () => p.evaluate(() => document.querySelector('.hali-reel .opening')?.innerText.trim() === 'Future Fun'))
  check('and the photos are put away for now', !(await words(p)).includes('Photos'))
  await p.waitForTimeout(3200)
  await shot(p, 'hali-next-welcome')
  await until('sunrise flows into the first plan automatically', () => p.evaluate(() => {
    const first = document.querySelector('.hali-reel .stage h2')
    return !document.querySelector('.opening') && first?.textContent === 'Ice, cocoa and you' && first.style.opacity === '1'
  }), 12000)
  await p.click('.hali-reel .away')
  await moved(p)
  await p.reload()
  await until('the next visit goes straight to the list', has(p, 'Skating', 'Concert'))
  check('the opening stays away', !await p.locator('.hali-reel').count())
  check('a calendar is only for admins to change', (await stranger.api('GET', '/api/hali/calendars')).status() === 403)

  // A form puts the keyboard in its first field, and Escape closes it while it's there, as Cancel does.
  await press(p, 'Find an event')
  await until('its first field has the focus', () => p.evaluate(() => document.activeElement?.name === 'words'))
  await shot(p, 'hali-next-focus')
  await p.keyboard.press('Escape')
  await until('Escape closes it', () => p.evaluate(() => !document.querySelector('.question')))

  await p.locator('.actions button', { hasText: 'Calendars' }).click()
  await until('the calendars by their own names, and how to find an address', has(p, 'Calendars', 'Mine', '127.0.0.1', '2 plans ahead', "in the server's settings", 'Secret address in iCal format'))
  check('without saying any address', !(await words(p)).includes('mine.ics'))
  check('the tab chosen says so', await p.locator('.actions button[aria-pressed=true]').textContent() === 'Calendars')
  await press(p, 'Add a calendar'); await p.fill('form input[name=url]', 'https://127.0.0.1:1/nothing.ics'); await answer(p)
  await until("one that isn't there isn't kept", has(p, "didn't answer with a calendar"))
  await press(p, 'Add a calendar'); await p.fill('form input[name=url]', `${at}/hers.ics`); await answer(p)
  await until('another is added, by its own name', has(p, '1 plan ahead', 'Hers'))
  await nth(p, 'Rename', 1)
  await p.fill('form input[name=name]', 'Her calendar'); await answer(p)
  await until('and it can be named', has(p, 'Her calendar'))
  check('the name kept sealed too', [...held.entries()].some(([k, v]) => k.endsWith('hali/calendars.sealed') && !v.bytes.toString('latin1').includes('Her calendar')))
  check('and kept sealed', [...held.entries()].some(([k, v]) => k.endsWith('hali/calendars.sealed') && !v.bytes.toString('latin1').includes('hers.ics')))

  await press(p, 'Try a card'); await p.fill('form input[name=what]', 'Dinner out'); await answer(p)
  await until('says Claude is making it', has(p, 'Claude is making its card and film'))
  cardReady.resolve()
  await until('a card to try opens with its film playing', () => p.evaluate(() => document.querySelector('.hali-reel .stage h2')?.textContent === 'Ice, cocoa and you'))
  check('written from what was typed, and when', asked.some(a => said(a).includes('Dinner out') && /When: \w+day \w+ \d+, all day, in 7 days/.test(a.messages[0].content)), asked.map(said))
  check('with room for its film', asked.every(a => a.max_tokens >= 8000 && a.output_config.format.schema.properties.stage))
  await p.waitForTimeout(2600)
  await shot(p, 'hali-next-ticket')
  await p.click('.hali-reel .away')
  await until('and goes away', () => p.evaluate(() => !document.querySelector('.hali-reel')))
  await p.locator('.actions button', { hasText: 'Coming up' }).click()
  const t = await words(p)
  check("only what's tagged, nothing that's over, and the tag never shows", !t.includes('Dentist') && !t.includes('Picnic') && !t.toLowerCase().includes('#hali'), t)
  await until('each gets its card', has(p, 'Ice, cocoa and you'), 15_000)
  check('the one tried is under Tried', await has(p, 'Tried', 'Dinner out')())
  check('one card for each plan, written from what it says, with what is on both calendars once, and the one tried', asked.length === 3 && asked.some(a => said(a).includes('Bring cocoa')) && !JSON.stringify(asked).includes('Dentist'), asked.length)
  await shot(p, 'hali-next-ahead')
  await nth(p, 'Open', 0)
  await until('and it opens over everything', () => p.evaluate(() => document.querySelector('.hali-reel .stage h2')?.textContent === 'Ice, cocoa and you'))
  await p.click('.hali-reel .away')
  await until('and it goes away', () => p.evaluate(() => !document.querySelector('.hali-reel')))
  await p.reload()
  await until('cards are kept, not made again', has(p, 'Ice, cocoa and you'))
  check('so Claude was asked no more', asked.length === 3, asked.length)
  check('and the one tried is gone', !(await words(p)).includes('Dinner out'))

  await press(p, 'Scroll through')
  await until('every plan in a scroll through', () => p.evaluate(() => document.querySelectorAll('.hali-reel .stage').length === 2))
  // Scrolls, then waits for the frame drawn after it, and the one after that.
  const scrollTo = g => p.evaluate(g => new Promise(done => {
    const s = document.querySelector('.hali-reel .scroller')
    s.addEventListener('scroll', () => requestAnimationFrame(() => requestAnimationFrame(done)), { once: true })
    s.scrollTop = g * 2.2 * innerHeight
  }), g)
  const showing = () => p.evaluate(() => [...document.querySelectorAll('.hali-reel .stage')].filter(s => s.style.visibility === 'visible' && +s.style.opacity > .5).map(s => s.querySelector('h2').textContent))
  const art = () => p.evaluate(() => document.querySelector('.hali-reel canvas').toDataURL())
  const headline = i => p.evaluate(i => +document.querySelectorAll('.hali-reel .stage h2')[i].style.opacity, i)
  check('it starts on what comes first, its words still to come', (await showing())[0] === 'Ice, cocoa and you' && await headline(0) < .1)
  const first = await art()
  await scrollTo(.5)
  check('scrolling moves its animation on and brings its words in', (await art()) !== first && await headline(0) === 1)
  await shot(p, 'hali-next-reel')
  await scrollTo(.9)
  check('and then it gives way to the next', (await p.evaluate(() => [...document.querySelectorAll('.hali-reel .stage')].filter(s => s.style.visibility === 'visible').length)) === 2)
  await scrollTo(1.3)
  check('which has its own card', (await showing())[0] === 'Concert!')
  check('each plan has a dot, named for it', (await p.evaluate(() => [...document.querySelectorAll('.hali-reel .dots button')].map(b => b.getAttribute('aria-label')).join('|'))) === 'Ice, cocoa and you|Concert!')
  await scrollTo(.5)
  check('and scrolling back plays it backwards', (await art()) !== first && (await showing())[0] === 'Ice, cocoa and you')
  await p.click('.hali-reel .dots li:nth-child(2) button')
  await until('tapping one goes to its plan, words and all', async () => (await showing())[0] === 'Concert!' && await headline(1) === 1)
  check('and its dot shows where it is', await p.evaluate(() => document.querySelectorAll('.hali-reel .dots li')[1].classList.contains('on')))
  await p.click('.hali-reel .dots li:nth-child(1) button')
  await until('and back', async () => (await showing())[0] === 'Ice, cocoa and you')
  await scrollTo(1.3)
  const was = await p.evaluate(() => localStorage.getItem('hali.arrangement') ?? '0')
  await p.click('.hali-reel .shuffle')
  await until('Shuffle arranges them another way, and says how', () => p.evaluate(was => document.querySelector('.hali-reel .named b')?.textContent && localStorage.getItem('hali.arrangement') !== was, was))
  await scrollTo(.9)
  await scrollTo(1.3)
  check('still on the same plan', (await showing())[0] === 'Concert!')
  await p.api('POST', '/api/hali/calendars', { url: `${at}/ours.ics` })
  // The page is shown again: blood-web has no event for it, so adapter.js presses for it.
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await until('a plan written in between takes its place', () => p.evaluate(() => [...document.querySelectorAll('.hali-reel .stage h2')].map(h => h.textContent).join('|').startsWith('Ice, cocoa and you|Movie night')))
  check('without moving the one being looked at', (await showing())[0] === 'Concert!')
  check('and says what came', await p.evaluate(() => document.querySelector('.hali-reel .named').textContent.includes('Movie night')))
  await until('its card comes in where it is', () => p.evaluate(() => document.querySelectorAll('.hali-reel .stage h2')[1].textContent === 'Movie night!'))
  await scrollTo(1.2)
  check('marked new when it shows', (await showing())[0] === 'Movie night!' && await p.evaluate(() => document.querySelectorAll('.hali-reel .stage')[1].classList.contains('fresh')))
  await shot(p, 'hali-next-reel-new')
  await p.click('.hali-reel .away')
  await until('and it closes', () => p.evaluate(() => !document.querySelector('.hali-reel')))

  // Nobody has to tag anything: Claude reads the calendars and asks an admin about what might be fun.
  await until('what Claude thinks might be fun is put to an admin', has(p, 'Might be fun', 'Anniversary dinner', 'Wine tasting', 'a night out for two', 'Mine'))
  const read = judged[0]?.messages[0].content ?? ''
  check('read with the cheap model, everything that is on but nothing tagged', judged[0]?.model === 'claude-haiku-5-5' && read.includes('Car service') && read.includes('Dentist') && !read.includes('Skating'), read)
  // The picks are kept before the phones are told, so the page can show them first.
  await until('and their phone is told', () => pushes.some(x => x.path === '/hali' && x.genuine))
  const news = await (await p.api('GET', '/api/alerts')).json()
  check('that Hali found something, which opens Hali', news.title === 'Something fun for Hali?' && news.body.includes('Anniversary dinner and 1 more') && news.url.startsWith('http://hali.'), news)
  const t2 = await words(p)
  check('nothing else suggested', !t2.includes('Car service') && !t2.includes('Dentist'))
  await nth(p, 'Not this one', 0)
  await until('one let go, and kept aside', async () => { const h = await (await p.api('GET', '/api/hali/plans')).json(); return h.suggested.length === 1 && h.suggested[0].title === 'Wine tasting' && h.let_go.some(k => k.title === 'Anniversary dinner') })

  // Someone Hali is for asks to be told of anything new.
  sql(`INSERT INTO auth.grants VALUES ('her@example.com', 'app:hali', 'test')`)
  const her = await person('hali', 'her@example.com', HOME)
  await until('she sees what is coming up, and can ask to be told of more', has(her, 'Skating', 'Tell me about new ones'))
  check('but not what Claude spotted, nor the calendars', !(await words(her)).includes('Might be fun') && !await her.locator('.actions').count())
  check('and is told', (await her.api('POST', '/api/hali/watch', { endpoint: pushAt('/her'), on: true })).status() === 200)
  await nth(p, 'Add', 0)
  await p.fill('form textarea[name=about]', 'A surprise for her birthday')
  await p.setInputFiles('form input[type=file]', { name: 'us.png', mimeType: 'image/png', buffer: await p.screenshot() })
  await until('the photo is made small to go along', () => p.evaluate(() => document.querySelector('form [name=picture]').value.length > 1000))
  await answer(p)
  await until('one added, and it is coming up with its card', async () => { const t = await words(p); return !t.includes('Might be fun') && t.includes('Wine tasting!') })
  check('made from what the admin said it is really about', asked.some(a => said(a).includes('Wine tasting') && said(a).includes('A surprise for her birthday')))
  check('which only an admin sees', (await words(p)).includes('You said: A surprise for her birthday') && (await words(p)).includes('With your photo'))
  const seen = asked.find(a => said(a).includes('Wine tasting'))
  check('and with the photo they gave, which Claude looks at', Array.isArray(seen.messages[0].content) && seen.messages[0].content[0].type === 'image' && seen.messages[0].content[0].source.data.length > 1000 && said(seen).includes('never as a likeness'))
  check('kept beside it in the bucket', [...held.keys()].some(k => /hali\/pictures\/\d+$/.test(k)))
  check('another look so soon reads nothing again', (await p.api('POST', '/api/hali/look')).status() === 204 && judged.length === 1, judged.length)

  await until('she is told it is there', () => pushes.some(x => x.path === '/her' && x.genuine))
  const hers = await (await her.api('GET', '/api/alerts')).json()
  check('with a link straight to it', hers.title === 'Something new to look forward to' && hers.body.includes('Wine tasting!') && hers.url.includes('?plan='), hers)
  const plans = await (await her.api('GET', '/api/hali/plans')).json()
  check('and what the calendar says, and the admin said, are never sent to her', plans.plans.every(x => !x.note && !x.context))
  // The link names the canvas page; the same address here opens the same plan.
  await her.goto(`${site}${HOME}${new URL(hers.url).search}`)
  await until('the link opens it in the scroll through', () => her.evaluate(() => [...document.querySelectorAll('.hali-reel .stage')].some(s => s.style.visibility === 'visible' && s.querySelector('h2').textContent === 'Wine tasting!')))
  check('and leaves the address plain', !her.url().includes('plan=') && her.url().endsWith(HOME), her.url())
  check('with no opening film', !await her.locator('.hali-reel .opening').count())

  // An admin changes what Claude wrote, or what it's about, or takes it out.
  await nth(p, 'Change', 0)
  check('the form has its words to change', await p.inputValue('form input[name=headline]') === 'Ice, cocoa and you')
  await shot(p, 'hali-next-change')
  await p.fill('form input[name=headline]', 'Skates and cocoa')
  await answer(p)
  await until('its words changed', has(p, 'Skates and cocoa'))
  const before = asked.length
  check('without Claude', asked.length === before)
  await nth(p, 'Change', 0)
  await p.fill('form textarea[name=about]', 'At the outdoor rink downtown, with friends')
  await answer(p)
  await until('what it is really about makes its card again', async () => { const t = await words(p); return t.includes('You said: At the outdoor rink') && t.includes('Ice, cocoa and you') })
  check('from that', asked.length === before + 1 && said(asked[asked.length - 1]).includes('outdoor rink downtown'))
  check('and that is not news to her', pushes.filter(x => x.path === '/her').length === 1)
  await nth(p, 'Take out', 1)
  await p.getByRole('button', { name: 'Take it out', exact: true }).click()
  await until('one taken out, though it stays on its calendar', async () => { const t = await words(p); return t.includes('Taken out') && t.includes('Anniversary dinner') && !t.includes('In 6 days') })
  await her.reload()
  await until('taken out for her too', async () => { const t = await words(her); return t.includes('Skating') && !t.includes('Movie night') })
  await nth(p, 'Put back', 0)
  await until('and put back', async () => (await (await p.api('GET', '/api/hali/plans')).json()).plans.some(x => x.title === 'Movie night'))

  // Some words always come to an admin, whatever Claude would think.
  await p.locator('.actions button', { hasText: 'Calendars' }).click()
  await until('words to always ask about', has(p, 'Always ask about', 'Nothing yet'))
  await press(p, 'Change')
  await p.fill('form input[name=words]', 'service, Steve')
  await answer(p)
  await until('saved', has(p, 'service, Steve'))
  await p.locator('.actions button', { hasText: 'Coming up' }).click()
  await until('an event with one is put to the admin as it is', has(p, 'Might be fun', 'Car service', 'It says service'))
  check('without Claude reading it again', judged.length === 1, judged.length)

  // What Claude passed over can be found.
  check('Claude passed one over', !(await words(p)).includes('band camp'))
  await press(p, 'Find an event')
  await p.fill('form input[name=words]', 'Band Camp')
  await answer(p)
  await until('and it is found, and put to the admin', has(p, 'Might be fun', 'Josh Johnson - band camp', 'You looked for it'))

  // The menu every app shares.
  await p.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => p.isVisible('#account >> text=Sign out'))
  check('all apps are a step away', await p.isVisible('#account >> text=All apps'))
  await p.keyboard.press('Escape')

  // Kept on the device: with the server gone, it opens with what was coming up, and plays its films.
  await ready(p)
  await p.reload()
  await until('again, through the worker', has(p, 'Ice, cocoa and you'))
  await until('the worker kept what is coming up', () => p.evaluate(async () => !!(await (await caches.open('hali-next-data')).match('/api/hali/plans'))))
  check('the canvas page and this one keep their own caches', (await p.evaluate(() => caches.keys())).every(k => k.startsWith('hali-next-') || k.startsWith('release-')))
  const fetched = await p.evaluate(() => performance.getEntriesByType('resource').map(e => new URL(e.name).pathname))
  check("nothing of the canvas page's is fetched", !fetched.some(f => /surface\.wasm|\/page\.js|\/app\.js/.test(f)), fetched)
  await down()
  await p.reload()
  await until('opens with the server gone', has(p, 'Coming up', 'Ice, cocoa and you', 'No connection'))
  await shot(p, 'hali-next-offline')
  await press(p, 'Scroll through')
  await until('and its films play', () => p.evaluate(() => document.querySelectorAll('.hali-reel .stage').length >= 3))
  await p.click('.hali-reel .away')
  await up()
  await p.reload()
  await until('back, and fresh', async () => (await has(p, 'Ice, cocoa and you')()) && !(await words(p)).includes('No connection'))

  // Signing out forgets everything kept, so the next person on this device sees nothing of it, even with no signal.
  await p.getByRole('button', { name: 'Account' }).click()
  await p.click('#account >> text=Sign out')
  // At / already once Hali is switched, so it's the server that says when signing out is done.
  await until('signed out', async () => (await p.request.get(`${site}/api/me`)).status() !== 200)
  // Signing out takes the page back here by itself: a goto of our own would race it.
  await until('asks to sign in', has(p, 'Sign in to see them.'))
  await until('back here, and awake', () => p.evaluate(home => location.pathname === home && !!document.querySelector('[data-bw-hydrated="1"]'), HOME))
  const left = await p.evaluate(async () => ({ caches: await caches.keys(), kept: Object.keys(localStorage) }))
  check('nothing kept of who was here', !left.caches.includes('hali-next-data') && left.kept.every(k => !k.startsWith('hali.kept.') || k === 'hali.kept.apps'), JSON.stringify(left))
  await down()
  await p.reload()
  await until("offline, still nothing", has(p, "No connection, and what's coming up isn't on this device yet."))
  await up()

  // Photos are put away, but still kept safely.
  check('a photo must be a photo', (await her.api('POST', '/api/hali/photos', { kind: 'text/html', size: 5 })).status() === 400)
  const sly = (await her.api('GET', '/api/hali/photos/..%2Falbum.json')).status()
  check('nor a key of its own making', sly >= 400 && sly < 500, sly)
  check('nothing went wrong', serverErrors().length === 0, serverErrors())
  elsewhere.close()
}, 180_000)
