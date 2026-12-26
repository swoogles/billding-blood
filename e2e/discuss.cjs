// DistributedDiscussion in a browser, with a pretend microphone: someone starts a discussion, others join by its link, and they
// take turns. One person has the stick at a time, whichever version of the app they're in.
const { run, held, hold, sql, check, until, tree, tap, shot, nap, serverErrors, HELP_DATA_KEY, ...h } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), at = `${n}.example.com`, ANA = 'ana@example.com', BO = `bo@${at}`, CY = `cy@${at}`, DEE = `dee@${at}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const hasNot = (p, word) => async () => !(await tree(p)).includes(word)
const webkit = process.env.BROWSER === 'webkit'

// WebKit has no pretend microphone, so there it's a stand-in that "records" two seconds of silence, as a WAV.
const microphone = p => p.addInitScript(webkit => {
  const Real = window.Audio
  window.Audio = function () { return window.player = new Real() }
  if (!webkit) return
  const devices = { getUserMedia: async () => ({ getTracks: () => [{ stop() { window.letGo = true } }] }) }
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
// A real press, since a browser plays nothing without one.
async function press(p, name) {
  const box = await p.evaluate(n => {
    const e = [...document.querySelectorAll('#access *, #actions button')].find(e => (e.tagName === 'BUTTON' || !e.children.length) && ((e.getAttribute('aria-label') ?? '') + e.textContent).includes(n))
    if (!e) throw Error('no ' + n)
    const { x, y, width, height } = e.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  }, name)
  await p.mouse.click(box.x, box.y)
}

run(async person => {
  const ana = await person('discuss', ANA)
  await microphone(ana)
  await ana.reload()
  await until('their own page', has(ana, 'Record a podcast together', 'Others see you as Ana', 'None yet'))
  await tap(ana, 'Change')
  await ana.fill('dialog input', 'Ana Luna')
  await ana.click('dialog [value=ok]')
  await until('a name of their own', has(ana, 'Others see you as Ana Luna'))
  await tap(ana, 'Start a discussion')
  await ana.fill('dialog input', `Tea or coffee ${n}`)
  await ana.click('dialog [value=ok]')
  await until('a discussion', has(ana, 'Tea or coffee', 'Nobody else is here yet', 'Nothing recorded yet', 'Record'))
  const talk = new URL(ana.url()).searchParams.get('talk')
  check('with its address', talk === sql(`SELECT id FROM distributed_discussion.discussions WHERE topic = 'Tea or coffee ${n}'`), talk)
  await shot(ana, 'discuss-new')

  // Who gets in.
  const bo = await person('discuss', BO)
  await microphone(bo)
  await bo.reload()
  await until("someone new can't start one", async () => { const t = await tree(bo); return t.includes('open the invite link') && !t.includes('Start a discussion') })
  check('nor by asking the server', (await bo.api('POST', '/api/talks', { topic: 'Mine' })).status() === 403)
  check('nor joining by an ID they are not listed in', (await bo.api('POST', `/api/talks/join-id/${talk}`)).status() === 403)
  await tap(bo, 'Open by ID')
  await bo.fill('dialog input', talk)
  await bo.click('dialog [value=ok]')
  await until('an ID is not an invitation', has(bo, "You aren't in this discussion"))
  for (const [method, path] of [['GET', ''], ['GET', '/live'], ['GET', '/episode'], ['POST', '/take'], ['POST', '/invite'], ['POST', '/turns']]) {
    const got = (await bo.api(method, `/api/talks/${talk}${path}`)).status()
    check(`nor ${method} one they aren't in: ${path || 'all of it'}`, got === 403, got)
  }
  await tap(ana, 'Share invite')
  const link = await until('a link', () => sql(`SELECT token FROM distributed_discussion.invite_links WHERE discussion_id = '${talk}'`))
  await nap(100)
  if (await ana.isVisible('dialog[open]')) await ana.click('dialog [value=ok]')
  await tap(ana, 'Share invite')
  await nap(300)
  check('which is used again', sql(`SELECT count(*) FROM distributed_discussion.invite_links WHERE discussion_id = '${talk}'`) === '1')
  if (await ana.isVisible('dialog[open]')) await ana.click('dialog [value=ok]')
  await bo.goto(`${bo.site}/join/${link}`)
  await until('it lets them in', has(bo, 'Tea or coffee', 'With Ana Luna'))
  check('at its own address', new URL(bo.url()).search === `?talk=${talk}`, bo.url())
  check('an existing participant can open it by ID', (await bo.api('POST', `/api/talks/join-id/${talk}`)).status() === 200)
  await bo.goto(`${bo.site}/?id=${talk}`)
  await until('the ID opens the existing discussion', async () => new URL(bo.url()).search === `?talk=${talk}` && await has(bo, 'Tea or coffee', 'With Ana Luna')())
  await until('which the others see', has(ana, 'With Bo'))
  await bo.goto(`${bo.site}/join/nonsense`)
  await until("a link that isn't one says so", has(bo, "isn't valid", 'Tea or coffee'))
  await tap(bo, 'Tea or coffee')
  await until('and they still have theirs', has(bo, 'With Ana Luna'))

  // Turns.
  await press(ana, 'Record')
  await until('recording', has(ana, 'Recording 0:00', 'Stop'))
  await shot(ana, 'discuss-recording')
  await until('the other waits', has(bo, 'Ana Luna is talking, for'))
  await shot(bo, 'discuss-waiting')
  check('with nothing to press', await hasNot(bo, 'Record\n')())
  check('and is refused', (await bo.api('POST', `/api/talks/${talk}/take`)).status() === 409)
  await until('it counts', has(ana, 'Recording 0:02'))
  await tap(ana, 'Stop')
  await until('something to hear first', has(ana, '0:02 recorded', 'Send', 'Throw away', 'Play'))
  await shot(ana, 'discuss-recorded')
  check('which is only on their page', held.size === 0 && sql(`SELECT count(*) FROM distributed_discussion.segments WHERE discussion_id = '${talk}'`) === '0')
  if (!webkit) {
    await press(ana, 'Play')
    await until('it plays', () => ana.evaluate(() => !window.player.paused || window.player.currentTime > 0))
  }
  // A signal that comes and goes.
  hold.refuse = 9
  await ana.context().setOffline(true)
  await tap(ana, 'Send')
  await until('no signal keeps it', has(ana, 'Your recording is still here', 'Send'), 6000)
  await ana.context().setOffline(false)
  hold.refuse = 0
  await tap(ana, 'Send')
  await until('sent', has(ana, 'Being cleaned up', 'You · 0:02'))
  await shot(ana, 'discuss-sent')
  const key = sql(`SELECT storage_key FROM distributed_discussion.segments WHERE discussion_id = '${talk}'`)
  const raw = held.get(`local/discuss/${key}`)
  check("where the Scala app looks for it", raw?.bytes.length > 5 && raw.type === (webkit ? 'audio/mp4' : 'audio/webm') && key.endsWith(webkit ? '.mp4' : '.webm'), [key, ...held.keys()])
  check('waiting its turn to be cleaned up', sql(`SELECT state || ' ' || (duration_seconds BETWEEN 2 AND 4) FROM distributed_discussion.segments WHERE discussion_id = '${talk}'`) === 'waiting true')
  await until('the others see it', has(bo, 'Ana Luna · 0:02', 'Your turn, if you like', 'Record'))
  await until('and whoever spoke lets them go first', has(ana, 'You just had a turn. Yours again in'))
  check('whatever they send', (await ana.api('POST', `/api/talks/${talk}/take`)).status() === 429)
  if (!webkit) {
    await press(bo, 'Ana Luna · 0:02')
    await until('anyone in it can hear it', () => bo.evaluate(() => window.player?.currentTime > 0))
  }
  const seg = key.split('/')[1].split('.')[0]
  check('and nobody else', (await (await person('discuss', DEE)).api('GET', `/api/talks/${talk}/turns/${seg}`)).status() === 403)

  // As the Scala app's server does.
  held.set(`local/discuss/${talk}/processed/${seg}.mp3`, raw)
  held.set(`local/discuss/${talk}/episode_draft.mp3`, raw)
  sql(`UPDATE distributed_discussion.segments SET state = 'ready', duration_seconds = 1.5 WHERE id = '${seg}'`)
  await until('it joins the episode once cleaned up', has(ana, 'Episode so far', 'Everything, joined · 0:01', 'Play'), 6000)
  await shot(ana, 'discuss-episode')

  // Thrown away.
  await press(bo, 'Record')
  await until('another turn', has(bo, 'Recording 0:0'))
  await tap(bo, 'Throw away')
  await until('thrown away', has(bo, 'Your turn, if you like'))
  await until('and the stick is free', () => sql(`SELECT count(*) FROM distributed_discussion.sticks WHERE discussion_id = '${talk}'`) === '0')
  const cy = await person('discuss', CY, `/join/${link}`)
  await until('a third comes', has(cy, 'With Ana Luna and Bo'))
  await press(bo, 'Record')
  await until('recording again', has(bo, 'Recording 0:0'))
  await tap(bo, 'Throw away')
  await until('with enough waiting, that costs a wait', has(bo, 'Yours again in'))

  // A stick someone has in the Scala app, which runs out by itself.
  sql(`INSERT INTO distributed_discussion.sticks (discussion_id, holder, recording, since, expires_at) SELECT '${talk}', id, true, now(), now() + interval '5 seconds' FROM distributed_discussion.participants WHERE email = '${BO}'`)
  await until('one taken in the other version shows here', has(cy, 'Bo is talking, for'), 6000)
  await until('until its time is up', has(cy, 'Your turn, if you like'), 8000)

  // No microphone.
  await cy.evaluate(() => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { throw new DOMException('no', 'NotAllowedError') } } }))
  await tap(cy, 'Record')
  await until('a refused microphone says what to do', has(cy, 'Recording needs your microphone', 'Record'))
  check('without taking the stick', sql(`SELECT count(*) FROM distributed_discussion.sticks WHERE discussion_id = '${talk}' AND expires_at > now()`) === '0')

  sql(`UPDATE distributed_discussion.discussions SET status = 'closed' WHERE id = '${talk}'`)
  const late = await person('discuss', `late@${at}`, `/join/${link}`)
  await until("one that's closed takes nobody new", has(late, "isn't taking new people"))
  check('no server errors', serverErrors().length === 0, serverErrors())
}, 80_000)
