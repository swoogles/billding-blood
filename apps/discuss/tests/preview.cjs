// The blood-web DistributedDiscussion (BLOOD_WEB_PLAN.md, Discuss), served by the real server beside the canvas page, on a database of its
// own, with a pretend microphone: the promises of e2e/discuss.cjs (a discussion started, others let in by its link and nobody else, one
// stick at a time whichever page has it, turns recorded, heard first, sent and kept through a signal that drops, the episode), then
// signing in and out, leaving a recording, the device keeping what was seen, and the shared menu.
//   node apps/discuss/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/discuss/tests/preview.cjs     (BROWSER=webkit, SHOTS=<dir>)
const { HOME, BUILT, words, has, press, moved } = require('../../../e2e/next.cjs')('discuss')
const { run, held, hold, down, up, sql, check, until, shot, nap, ready, serverErrors, PORT } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = 'ana@example.com', BO = `bo@${at}`, CY = `cy@${at}`, DEE = `dee@${at}`
const webkit = process.env.BROWSER === 'webkit'
const hasNot = (p, word) => async () => !(await words(p)).includes(word)
const button = (p, name) => p.getByRole('button', { name, exact: true })

async function bar(p, ...actions) {
  const controls = p.locator('nav.actions button, #apps > :is(a, button):visible')
  const bounds = await controls.evaluateAll(buttons => buttons.map(b => {
    const { left, right, top, bottom, width } = b.getBoundingClientRect()
    const row = b.parentElement.getBoundingClientRect()
    const fits = width > 0 && b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight &&
      left >= Math.max(0, row.left) && right <= Math.min(innerWidth, row.right) && top >= 0 && bottom <= innerHeight
    const icon = !!b.querySelector('svg[aria-hidden="true"][stroke="currentColor"] path')
    return { label: b.textContent.trim(), icon, fits, left, right }
  }))
  // A switched app has no link to another version.
  const labels = [...actions, 'Account']
  check(`${labels.join(', ')} keep their words and icons and fit on the phone`,
    bounds.length === labels.length && labels.every(label => bounds.some(b => b.label === label && b.icon && b.fits)), bounds)
}

// WebKit has no pretend microphone, so there it's a stand-in that "records" two seconds of silence, as e2e/discuss.cjs does.
// Leaving a page while its worker installs leaves it installing for good in Playwright's WebKit, so each waits for it first (ready).
const microphone = p => p.addInitScript(webkit => {
  if (!webkit) return
  const devices = { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }
  Object.defineProperty(navigator, 'mediaDevices', { value: devices, configurable: true })
  const wav = () => {
    const rate = 8000, bytes = rate * 4, v = new DataView(new ArrayBuffer(44 + bytes)), put = (at, text) => [...text].forEach((c, i) => v.setUint8(at + i, c.charCodeAt()))
    put(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, bytes, true)
    return v.buffer
  }
  window.MediaRecorder = class {
    static isTypeSupported(k) { return k === 'audio/mp4' }
    state = 'inactive'
    start() { this.state = 'recording' }
    stop() { this.state = 'inactive'; setTimeout(() => { this.ondataavailable({ data: new Blob([wav()]) }); this.onstop() }) }
  }
}, webkit)
const fill = async (p, label, text, ok) => { await p.getByRole('textbox', { name: label }).fill(text); await press(p, ok) }
const playing = p => p.evaluate(() => { const a = document.querySelector('audio'); return !!a && (!a.paused || a.currentTime > 0) })
const search = p => new URL(p.url()).search

run(async person => {
  const site = `http://discuss.localhost:${PORT}`
  const requests = []

  // Nobody signed in: the page says so, links to signing in and back, and the API tells nobody anything.
  const out = await person('discuss', '', HOME)
  await until('signed out', has(out, 'Sign in to talk, and to hear the others.'))
  check('sign in comes back here', await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href') === `/auth/signin?return=${encodeURIComponent(BUILT)}`)
  check('their discussions are for people signed in', (await out.request.get(`${site}/api/talks`)).status() === 401)
  await ready(out)
  await out.goto(`${site}${HOME}?join=abc`)
  await until('and an invite, coming back to it', async () => (await out.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href')) === `/auth/signin?return=${encodeURIComponent(`${BUILT}?join=abc`)}`)

  const ana = await person('discuss', ANA, HOME)
  ana.on('request', r => requests.push(r.url()))
  await microphone(ana)
  await ready(ana)
  await ana.reload()
  await until('their own page', has(ana, 'Record a podcast together', 'Others see you as Ana', 'None yet'))
  await bar(ana, 'Start a discussion')
  await shot(ana, 'discuss-next-home')
  check('a heading, and the discussions a section', await ana.getByRole('heading', { level: 1 }).textContent() === 'Record a podcast together' && await ana.getByRole('region', { name: 'Your discussions' }).isVisible())
  await press(ana, 'Change')
  check('the name is there to change', await ana.getByRole('textbox', { name: 'Name' }).inputValue() === 'Ana')
  await fill(ana, 'Name', 'Ana Luna', 'Save')
  await until('a name of their own', has(ana, 'Others see you as Ana Luna'))
  await press(ana, 'Start a discussion')
  await fill(ana, 'What should we talk about?', `Tea or coffee ${n}`, 'Start it')
  await until('a discussion', has(ana, `Tea or coffee ${n}`, 'Nobody else is here yet', 'Nothing recorded yet', 'Record'))
  const talk = new URL(ana.url()).searchParams.get('talk')
  check('with its address', talk === sql(`SELECT id FROM distributed_discussion.discussions WHERE topic = 'Tea or coffee ${n}'`), talk)
  await shot(ana, 'discuss-next-new')
  await bar(ana, 'Record', 'Share invite')

  // Who gets in.
  const bo = await person('discuss', BO, HOME)
  await microphone(bo)
  await ready(bo)
  await bo.reload()
  await until("someone new can't start one", async () => { const t = await words(bo); return t.includes('open the invite link') && !t.includes('Start a discussion') })
  check('nor by asking the server', (await bo.api('POST', '/api/talks', { topic: 'Mine' })).status() === 403)
  check('nor joining by an ID they are not listed in', (await bo.api('POST', `/api/talks/join-id/${talk}`)).status() === 403)
  await press(bo, 'Open by ID')
  await fill(bo, 'Discussion ID', talk, 'Open')
  await until('an ID is not an invitation', has(bo, "You aren't in this discussion"))
  for (const [method, path] of [['GET', ''], ['GET', '/live'], ['GET', '/episode'], ['POST', '/take'], ['POST', '/invite'], ['POST', '/turns']]) {
    const got = (await bo.api(method, `/api/talks/${talk}${path}`)).status()
    check(`nor ${method} one they aren't in: ${path || 'all of it'}`, got === 403, got)
  }
  await ready(bo)
  await bo.goto(`${site}${HOME}?talk=${talk}`)
  await until('nor opening its address', has(bo, "You aren't in this discussion"))
  check('which shows nothing of it', !(await words(bo)).includes('Tea or coffee'))
  await press(ana, 'Share invite')
  const link = await until('a link', () => sql(`SELECT token FROM distributed_discussion.invite_links WHERE discussion_id = '${talk}'`))
  await until('shown to pass on', async () => (await ana.getByRole('textbox', { name: 'Invite link' }).inputValue()) === `${site}/join/${link}`)
  await bar(ana, 'Record', 'Share invite')
  await press(ana, 'Share invite')
  await nap(300)
  check('which is used again', sql(`SELECT count(*) FROM distributed_discussion.invite_links WHERE discussion_id = '${talk}'`) === '1')
  await ready(bo)
  await bo.goto(`${site}${HOME}?join=${link}`)
  await until('it lets them in', has(bo, `Tea or coffee ${n}`, 'With Ana Luna'))
  check('at its own address', search(bo) === `?talk=${talk}`, bo.url())
  await ready(bo)
  await bo.goto(`${site}${HOME}?id=${talk}`)
  await until('the ID opens the existing discussion', async () => search(bo) === `?talk=${talk}` && await has(bo, 'Tea or coffee', 'With Ana Luna')())
  await until('which the others see', has(ana, 'With Bo'))
  await ready(bo)
  await bo.goto(`${site}${HOME}?join=nonsense`)
  await until("a link that isn't one says so", has(bo, "isn't valid", 'Tea or coffee'))
  check('and leaves them on their own page', search(bo) === '', bo.url())
  await bo.getByRole('link', { name: new RegExp(`Tea or coffee ${n}`) }).click()
  await until('and they still have theirs', has(bo, 'With Ana Luna'))

  // Turns.
  await press(ana, 'Record')
  await until('recording', has(ana, 'Recording 0:00', 'Stop'))
  await bar(ana, 'Stop', 'Throw away')
  await shot(ana, 'discuss-next-recording')
  await until('the other waits', has(bo, 'Ana Luna is talking, for'))
  await shot(bo, 'discuss-next-waiting')
  check('with nothing to press', !(await button(bo, 'Record').count()))
  check('and is refused', (await bo.api('POST', `/api/talks/${talk}/take`)).status() === 409)
  await until('it counts', has(ana, 'Recording 0:02'))
  await press(ana, 'Stop')
  await until('something to hear first', has(ana, '0:02 recorded', 'Send', 'Throw away', 'Your recording'))
  await bar(ana, 'Send', 'Throw away')
  check('in the player', await ana.evaluate(() => document.querySelector('audio').src.startsWith('blob:')))
  await shot(ana, 'discuss-next-recorded')
  check('which is only on their page', held.size === 0 && sql(`SELECT count(*) FROM distributed_discussion.segments WHERE discussion_id = '${talk}'`) === '0')
  if (!webkit) {
    await ana.evaluate(() => document.querySelector('audio').play())
    await until('it plays', () => playing(ana))
  }
  // Done reading the recording first: WebKit's player, still reading it when the signal goes, fails as if it had to come from afar.
  await until('the player has the recording', () => ana.evaluate(() => { const a = document.querySelector('audio'); return a.readyState > 0 && a.networkState !== HTMLMediaElement.NETWORK_LOADING }))
  // A signal that comes and goes.
  hold.refuse = 9
  await ana.context().setOffline(true)
  await press(ana, 'Send')
  await until('no signal keeps it', has(ana, 'Your recording is still here', 'Send'), 6000)
  await ana.context().setOffline(false)
  hold.refuse = 0
  await press(ana, 'Send')
  await until('sent', has(ana, 'Being cleaned up', 'You · 0:02', "Sent. It joins the episode once it's cleaned up."))
  await shot(ana, 'discuss-next-sent')
  const key = sql(`SELECT storage_key FROM distributed_discussion.segments WHERE discussion_id = '${talk}'`)
  const raw = held.get(`local/discuss/${key}`)
  check('where the Scala app looks for it', raw?.bytes.length > 5 && raw.type === (webkit ? 'audio/mp4' : 'audio/webm') && key.endsWith(webkit ? '.mp4' : '.webm'), [key, ...held.keys()])
  check('waiting its turn to be cleaned up', sql(`SELECT state || ' ' || (duration_seconds BETWEEN 2 AND 4) FROM distributed_discussion.segments WHERE discussion_id = '${talk}'`) === 'waiting true')
  await until('the others see it', has(bo, 'Ana Luna · 0:02', 'Your turn, if you like', 'Record'))
  await until('and whoever spoke lets them go first', has(ana, 'You just had a turn. Yours again in'))
  check('whatever they send', (await ana.api('POST', `/api/talks/${talk}/take`)).status() === 429)
  if (!webkit) {
    await press(bo, 'Ana Luna · 0:02')
    await until('anyone in it can hear it', () => bo.evaluate(() => document.querySelector('audio')?.currentTime > 0))
    check('named in the player', await has(bo, 'Ana Luna · 0:02')() && await bo.locator('.player .playing').textContent() === 'Ana Luna')
  }
  const seg = key.split('/')[1].split('.')[0]
  check('and nobody else', (await (await person('discuss', DEE, HOME)).api('GET', `/api/talks/${talk}/turns/${seg}`)).status() === 403)

  // As the Scala app's server does.
  held.set(`local/discuss/${talk}/processed/${seg}.mp3`, raw)
  held.set(`local/discuss/${talk}/episode_draft.mp3`, raw)
  sql(`UPDATE distributed_discussion.segments SET state = 'ready', duration_seconds = 1.5 WHERE id = '${seg}'`)
  await until('it joins the episode once cleaned up', has(ana, 'Episode so far', 'Everything, joined · 0:01', 'Cleaned up, with the silences taken out'), 6000)
  await shot(ana, 'discuss-next-episode')
  const keptEpisode = () => ana.evaluate(async id => !!(await (await import('/next/files.js')).keptFile(`discuss-${id}`)), talk)
  // While it loads, how much has come is beside it, as on the canvas page (BLOOD_WEB_TASKS.md, T14): the bucket gives half and waits.
  hold.halfway = `${talk}/episode_draft`
  await press(ana, 'Everything, joined · 0:01')
  const loading = async () => (await words(ana)).match(/Loading… (\d+)%/)?.[1]
  await until('how much of it has loaded', async () => { const got = Number(await loading()); return got > 0 && got < 100 })
  check('beside the episode', (await ana.locator('#discuss section[aria-label="Episode so far"] .about').textContent()).startsWith('Cleaned up, with the silences taken out · Loading… '))
  await shot(ana, 'discuss-next-episode-loading')
  hold.halfway = ''
  await until('the whole episode is kept', keptEpisode)
  await until('and the percentage goes once it has', async () => (await loading()) === undefined)
  if (!webkit) await until('the episode plays', () => playing(ana))
  // A turn is kept whole too, under the canvas page's key and version (BLOOD_WEB_TASKS.md, C9).
  const keptTurn = () => ana.evaluate(async id => (await (await import('/next/files.js')).keptFile(`discuss-${id}`))?.version, seg)
  await ana.getByRole('button', { name: /^You · / }).click()
  await until('the whole turn is kept, as the canvas page keeps it', async () => (await keptTurn()) === 'ready')
  if (!webkit) await until('the turn plays', () => playing(ana))

  // Thrown away.
  await press(bo, 'Record')
  await until('another turn', has(bo, 'Recording 0:0'))
  await press(bo, 'Throw away')
  await until('thrown away', has(bo, 'Your turn, if you like'))
  await until('and the stick is free', () => sql(`SELECT count(*) FROM distributed_discussion.sticks WHERE discussion_id = '${talk}'`) === '0')
  // Leaving one asks first; staying keeps it, and leaving throws it away and frees the stick.
  await press(bo, 'Record')
  await until('another', has(bo, 'Recording 0:0'))
  await press(bo, 'Back')
  await until('asks first', has(bo, 'Throw away your recording?', "It hasn't been sent."))
  await press(bo, 'Keep it')
  await until('kept', async () => (await has(bo, 'Recording 0:0')()) && await hasNot(bo, 'Throw away your recording?')())
  await press(bo, 'Back')
  await press(bo, 'Throw it away')
  await until('back on their own page', async () => search(bo) === '' && await has(bo, 'Your discussions')())
  await until('and the stick is free again', () => sql(`SELECT count(*) FROM distributed_discussion.sticks WHERE discussion_id = '${talk}'`) === '0')
  await ready(bo)
  await bo.goBack()
  await until('the back button returns to it', has(bo, 'Your turn, if you like'))
  const cy = await person('discuss', CY, `${HOME}?join=${link}`)
  await microphone(cy)
  await until('a third comes', has(cy, 'With Ana Luna and Bo'))
  await press(bo, 'Record')
  await until('recording again', has(bo, 'Recording 0:0'))
  await press(bo, 'Throw away')
  await until('with enough waiting, that costs a wait', has(bo, 'Yours again in'))

  // A stick someone has in the canvas page, or the Scala app, which runs out by itself.
  sql(`INSERT INTO distributed_discussion.sticks (discussion_id, holder, recording, since, expires_at) SELECT '${talk}', id, true, now(), now() + interval '5 seconds' FROM distributed_discussion.participants WHERE email = '${BO}'
    ON CONFLICT (discussion_id) DO UPDATE SET holder = excluded.holder, expires_at = excluded.expires_at`)
  await until('one taken in the other version shows here', has(cy, 'Bo is talking, for'), 6000)
  await until('until its time is up', has(cy, 'Your turn, if you like'), 8000)

  // No microphone.
  await cy.evaluate(() => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: () => new Promise((_, reject) => { window.refuseMic = () => reject(new DOMException('no', 'NotAllowedError')) }),
  } }))
  await press(cy, 'Record')
  await until('asking for the microphone', has(cy, 'Waiting for the microphone'))
  await bar(cy, 'Cancel')
  await cy.evaluate(() => window.refuseMic())
  await until('a refused microphone says what to do', has(cy, 'Recording needs your microphone', 'Record'))
  check('without taking the stick', sql(`SELECT count(*) FROM distributed_discussion.sticks WHERE discussion_id = '${talk}' AND expires_at > now()`) === '0')

  // Kept on the device, under the canvas page's own keys: with the server gone, it opens with what it last saw, and says so.
  await ready(ana)
  check('kept as the canvas page keeps it', await ana.evaluate(t => !!localStorage.getItem(`distributeddiscussion.kept.talk ${t}`) && !!localStorage.getItem('distributeddiscussion.kept.home'), talk))
  check('caches of its own', (await ana.evaluate(() => caches.keys())).every(k => k.startsWith('discuss-next-') || k.startsWith('release-')))
  check('nothing of the canvas page', !requests.some(u => /surface\.wasm|client\.wasm|\/page\.js/.test(u)), requests.filter(u => /wasm|page\.js/.test(u)))

  // The live stream says when it's reconnecting (BLOOD_WEB_TASKS.md, T4): the notice appears once the server is gone, and
  // goes when it's back.
  await down()
  await until('the live stream says it is reconnecting', has(ana, "Reconnecting · others' changes may be missing"), 8000)
  check('said as a status a screen reader hears', await ana.getByRole('status').filter({ hasText: "Reconnecting · others' changes may be missing" }).count() === 1)
  await shot(ana, 'discuss-next-reconnecting')
  await up()
  await ready(ana)
  await until('and stops when the server is back', hasNot(ana, "Reconnecting · others' changes may be missing"), 12_000)

  await down()
  await ana.reload()
  await until('opens with the server gone', has(ana, `Tea or coffee ${n}`, 'Everything, joined', 'No connection'))
  await shot(ana, 'discuss-next-offline')
  await ana.getByRole('button', { name: /Everything, joined/ }).click()
  await until('the player opens the offline copy', () => ana.evaluate(() => document.querySelector('audio')?.src.startsWith('blob:')))
  if (!webkit) await until('it plays offline', () => playing(ana))
  const playsTurn = () => ana.evaluate(() => { const a = document.querySelector('audio'); return !!a?.dataset.src.includes('/turns/') && a.src.startsWith('blob:') })
  await ana.getByRole('button', { name: /^You · / }).click()
  await until('and the turn, from the device', playsTurn)
  if (!webkit) await until('the turn plays offline', () => playing(ana))
  await shot(ana, 'discuss-next-offline-turn')
  // An older copy than the one the page asks for still plays with no connection, as on the canvas page.
  await ana.evaluate(async id => (await import('/next/files.js')).updateRecord(`discuss-${id}`, kept => ({ ...kept, version: 'older' })), seg)
  await ana.getByRole('button', { name: /Everything, joined/ }).click()
  await until('back to the episode', () => ana.evaluate(() => document.querySelector('audio')?.dataset.src.includes('/episode')))
  await ana.getByRole('button', { name: /^You · / }).click()
  await until('an older copy plays when the newer one cannot come', playsTurn, 15_000)
  check('and nothing says it failed', await hasNot(ana, "That didn't play")())
  await ana.getByRole('button', { name: 'Back', exact: true }).click()
  // As the canvas page keeps it: their own page as it was when they last opened it.
  await until('and their own page', has(ana, 'Others see you as Ana Luna', 'No connection'))
  await up()
  await ready(ana)
  await ana.reload()
  await until('back, and fresh', async () => (await has(ana, 'Others see you as Ana Luna')()) && !(await words(ana)).includes('No connection'))

  sql(`UPDATE distributed_discussion.discussions SET status = 'closed' WHERE id = '${talk}'`)
  const late = await person('discuss', `late@${at}`, `${HOME}?join=${link}`)
  await until("one that's closed takes nobody new", has(late, "isn't taking new people"))

  // The menu every app shares.
  await ana.getByRole('button', { name: 'Account' }).click()
  await until('the menu', () => ana.isVisible('#account >> text=Sign out'))
  check('all apps are a step away', await ana.isVisible('#account >> text=All apps'))
  await ana.keyboard.press('Escape')
  await moved(ana)

  // Signing out forgets everything kept, so the next person on this device sees nothing of it, even with no signal.
  await ana.getByRole('button', { name: 'Account' }).click()
  await ana.click('#account >> text=Sign out')
  await until('signed out', async () => (await ana.request.get(`${ana.site}/api/me`)).status() !== 200)
  // Signing out takes the page back here by itself: a goto of our own would race it.
  await until('asks to sign in', has(ana, 'Sign in to talk, and to hear the others.'))
  check('back here', new URL(ana.url()).pathname === HOME, ana.url())
  check('signing out forgets the recording', !await keptEpisode())
  const left = await ana.evaluate(() => Object.keys(localStorage))
  check('nothing kept of who was here', left.every(k => !k.startsWith('distributeddiscussion.kept.') || k === 'distributeddiscussion.kept.apps'), JSON.stringify(left))
  await down()
  await ana.reload()
  await until('offline, still nothing', has(ana, "No connection, and this isn't on this device yet."))
  await up()
  check('no server errors', serverErrors().length === 0, serverErrors())
}, 150_000)
