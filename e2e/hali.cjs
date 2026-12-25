// Hali in a browser: what's coming up from two calendars, only what's tagged, each with a card Claude makes and that
// opens over the page; adding photos from a phone, seeing them big, taking one out; and that nobody else gets in.
const http = require('http')
const { held, run, up, down, check, until, tree, tap, shot, serverErrors } = require('./harness.cjs')

// A day `n` from today, as a calendar writes it.
const day = n => { const d = new Date(Date.now() + n * 86_400_000); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` }
const event = (uid, n, title, about) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:${day(n)}\r\nDTEND;VALUE=DATE:${day(n + 1)}\r\nSUMMARY:${title}\r\nDESCRIPTION:${about}\r\nEND:VEVENT\r\n`
const calendar = (...events) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events.join('')}END:VCALENDAR\r\n`
const named = (name, ...events) => calendar(...events).replace('VERSION:2.0\r\n', `VERSION:2.0\r\nX-WR-CALNAME:${name}\r\n`)
const films = require('./hali-films.cjs')
const CARD = { emoji: '⛸️', headline: 'Ice, cocoa and you', line: 'Mittens on: the pond is waiting.', colors: ['#1b2a4a', '#9fd3ff', '#f4fbff'], stage: films.coast }

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

run(async person => {
  const asked = []
  const elsewhere = http.createServer((q, r) => {
    if (q.url === '/mine.ics') return r.writeHead(200, { 'content-type': 'text/calendar' }).end(named('Mine', event('a', 3, 'Skating', 'Bring cocoa\\n#hali'), event('b', 2, 'Dentist', 'forms'), event('c', 9, 'Concert', '#hali front row'), event('d', -3, 'Picnic', '#hali')))
    if (q.url === '/hers.ics') return r.writeHead(200, { 'content-type': 'text/calendar' }).end(named('Hers', event('z', 9, 'Concert', 'tickets in email #HALI')))
    if (q.url === '/ours.ics') return r.writeHead(200, { 'content-type': 'text/calendar' }).end(calendar(event('m', 6, 'Movie night', 'popcorn #hali')))
    let body = ''
    q.on('data', d => { body += d }).on('end', () => {
      const sent = JSON.parse(body), title = /Plan: (.*)/.exec(sent.messages[0].content)?.[1] ?? ''
      asked.push(sent)
      // Each plan gets a card of its own, so the scroll through can tell them apart.
      const card = title === 'Skating' || title === 'Dinner out' ? CARD : { ...CARD, headline: `${title}!`, stage: title === 'Concert' ? films.concert : films.dinner }
      // Claude takes a while over a film: the one tried takes longer than the page usually waits.
      setTimeout(() => r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(card) }], stop_reason: 'end_turn', usage: {} })), title === 'Dinner out' ? 16_000 : 0)
    })
  })
  await new Promise(r => elsewhere.listen(0, '127.0.0.1', r))
  const at = `http://127.0.0.1:${elsewhere.address().port}`
  await down(); await up({ HALI_CALENDARS: `${at}/mine.ics`, ANTHROPIC_API_KEY: 'stub-key', ANTHROPIC_URL: `${at}/v1/messages` })

  const stranger = await person('hali', 'fam@example.com')
  await until('somebody else is turned away', () => stranger.url().includes('/ask'))
  check('and so is what they ask for', (await stranger.api('GET', '/api/hali')).status() === 403)

  const p = await person('hali', 'admin@example.com')
  await until("what's coming up", has(p, 'Coming up', '2 fun things ahead', 'In 3 days', 'Skating', 'Concert'))
  check('a calendar is only for admins to change', (await stranger.api('GET', '/api/hali/calendars')).status() === 403)
  await p.locator('#actions button', { hasText: 'Calendars' }).click()
  await until('the calendars by their own names, and how to find an address', has(p, 'Calendars', 'Mine', '127.0.0.1', '2 plans ahead', "in the server's settings", 'Secret address in iCal format'))
  check('without saying any address', !(await tree(p)).includes('mine.ics'))
  await tap(p, 'Add a calendar'); await p.fill('dialog input', 'https://127.0.0.1:1/nothing.ics'); await p.click('dialog [value=ok]')
  await until("one that isn't there isn't kept", has(p, "didn't answer with a calendar"))
  await tap(p, 'Add a calendar'); await p.fill('dialog input', `${at}/hers.ics`); await p.click('dialog [value=ok]')
  await until('another is added, by its own name', has(p, '1 plan ahead', 'Hers'))
  await p.evaluate(() => [...document.querySelectorAll('#access *')].filter(e => !e.children.length && ((e.getAttribute('aria-label') ?? '') + e.textContent).includes('Rename'))[1].click())
  await p.fill('dialog input', 'Her calendar'); await p.click('dialog [value=ok]')
  await until('and it can be named', has(p, 'Her calendar'))
  check('the name kept sealed too', [...held.entries()].some(([k, v]) => k.endsWith('hali/calendars.sealed') && !v.bytes.toString('latin1').includes('Her calendar')))
  check('and kept sealed', [...held.entries()].some(([k, v]) => k.endsWith('hali/calendars.sealed') && !v.bytes.toString('latin1').includes('hers.ics')))
  await tap(p, 'Try a card'); await p.fill('dialog input', 'Dinner out'); await p.click('dialog [value=ok]')
  await until('a card to try opens over everything, its own film playing, however long Claude takes', () => p.evaluate(() => document.querySelector('.hali-reel .stage h2')?.textContent === 'Ice, cocoa and you'), 25_000)
  check('written from what was typed, and when', asked.some(a => a.messages[0].content.includes('Dinner out') && /When: \w+day \w+ \d+, all day, in 7 days/.test(a.messages[0].content)), asked.map(a => a.messages[0].content))
  check('with room for its film', asked.every(a => a.max_tokens >= 8000 && a.output_config.format.schema.properties.stage))
  await p.waitForTimeout(2600)
  await shot(p, 'hali-ticket')
  await p.click('.hali-reel .away')
  await until('and goes away', () => p.evaluate(() => !document.querySelector('.hali-reel')))
  await p.locator('#actions button', { hasText: 'Coming up' }).click()
  const t = await tree(p)
  check("only what's tagged, nothing that's over, and the tag never shows", !t.includes('Dentist') && !t.includes('Picnic') && !t.toLowerCase().includes('#hali'), t)
  await until('each gets its card', has(p, 'Ice, cocoa and you'), 15_000)
  check('one card for each plan, written from what it says, with what is on both calendars once, and the one tried', asked.length === 3 && asked.some(a => a.messages[0].content.includes('Bring cocoa')) && !JSON.stringify(asked).includes('Dentist'), asked.length)
  await shot(p, 'hali-ahead')
  await tap(p, 'Open')
  await until('and it opens over everything', () => p.evaluate(() => document.querySelector('.hali-reel .stage h2')?.textContent === 'Ice, cocoa and you'))
  await p.waitForTimeout(1500)
  await shot(p, 'hali-card')
  await p.click('.hali-reel .away')
  await until('and it goes away', () => p.evaluate(() => !document.querySelector('.hali-reel')))
  await p.reload()
  await until('cards are kept, not made again', has(p, 'Ice, cocoa and you'))
  check('so Claude was asked no more', asked.length === 3, asked.length)

  await tap(p, 'Scroll through')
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
  await shot(p, 'hali-reel')
  await scrollTo(.9)
  check('and then it gives way to the next', (await p.evaluate(() => [...document.querySelectorAll('.hali-reel .stage')].filter(s => s.style.visibility === 'visible').length)) === 2)
  await scrollTo(1.3)
  check('which has its own card', (await showing())[0] === 'Concert!')
  await scrollTo(.5)
  check('and scrolling back plays it backwards', (await art()) !== first && (await showing())[0] === 'Ice, cocoa and you')
  await scrollTo(1.3)
  const was = await p.evaluate(() => localStorage.getItem('hali.arrangement') ?? '0')
  await p.click('.hali-reel .shuffle')
  await until('Shuffle arranges them another way, and says how', () => p.evaluate(was => document.querySelector('.hali-reel .named b')?.textContent && localStorage.getItem('hali.arrangement') !== was, was))
  await scrollTo(.9)
  await scrollTo(1.3)
  check('still on the same plan', (await showing())[0] === 'Concert!')
  await p.api('POST', '/api/hali/calendars', { url: `${at}/ours.ics` })
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await until('a plan written in between takes its place', () => p.evaluate(() => [...document.querySelectorAll('.hali-reel .stage h2')].map(h => h.textContent).join('|').startsWith('Ice, cocoa and you|Movie night')))
  check('without moving the one being looked at', (await showing())[0] === 'Concert!')
  check('and says what came', await p.evaluate(() => document.querySelector('.hali-reel .named').textContent.includes('Movie night')))
  await until('its card comes in where it is', () => p.evaluate(() => document.querySelectorAll('.hali-reel .stage h2')[1].textContent === 'Movie night!'))
  await scrollTo(1.2)
  check('marked new when it shows', (await showing())[0] === 'Movie night!' && await p.evaluate(() => document.querySelectorAll('.hali-reel .stage')[1].classList.contains('fresh')))
  await shot(p, 'hali-reel-new')
  await p.click('.hali-reel .away')
  await until('and it closes', () => p.evaluate(() => !document.querySelector('.hali-reel')))

  await p.locator('#actions button', { hasText: 'Photos' }).click()
  await until('an empty album', has(p, 'Photos', 'No photos yet'))
  await shot(p, 'hali-empty')
  const picture = { name: 'sunset.png', mimeType: 'image/png', buffer: await p.screenshot() }
  await p.locator('#actions button', { hasText: 'Add photos' }).click()
  await p.setInputFiles('dialog input[type=file]', [picture, picture])
  await p.click('dialog [value=ok]')
  await until('both are in', has(p, '2 favorites'), 15_000)
  await until('and showing', () => p.evaluate(() => [...document.querySelectorAll('#native img.photo')].filter(i => i.complete && i.naturalWidth > 100).length === 2))
  await shot(p, 'hali-photos')
  check('kept in the bucket, with the album beside them', [...held.keys()].filter(k => k.includes('hali/photos/')).length === 2 && [...held.keys()].some(k => k.endsWith('hali/album.json')))

  const album = await (await p.api('GET', '/api/hali')).json()
  check('newest first', album.photos.length === 2 && album.photos[0].at >= album.photos[1].at, album)
  check('not something else', (await p.api('POST', '/api/hali/photos', { kind: 'text/html', size: 5 })).status() === 400)
  check("nor one that didn't arrive", (await p.api('PUT', `/api/hali/photos/${'0'.repeat(32)}`, { kind: 'image/png', size: 5 })).status() === 400)
  const sly = (await p.api('GET', '/api/hali/photos/..%2Falbum.json')).status()
  check('nor a key of its own making', sly >= 400 && sly < 500, sly)

  await tap(p, 'See it big')
  await until('it opens', () => p.evaluate(() => document.querySelector('#photos img')?.complete && document.querySelector('#photos img').naturalWidth > 100))
  await p.click('#photos button')

  await p.locator('#actions button', { hasText: 'Edit' }).click()
  await tap(p, 'Remove')
  await p.click('#form.sheet button:has-text("Remove it")')
  await until('one taken out', has(p, 'One favorite'), 15_000)
  check('and gone from the bucket', [...held.keys()].filter(k => k.includes('hali/photos/')).length === 1)
  check('nothing went wrong', serverErrors().length === 0, serverErrors())
  elsewhere.close()
})
