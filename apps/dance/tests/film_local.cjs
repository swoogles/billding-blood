// The shared player on a file the device already has: the test picture is fetched in the page once, then played from its own
// object URL, with no request for its video or media after that. It seeks, loops and changes speed while playing; keeps its
// part on Stop when asked to, and clears it on request; says so and lets go when it won't play, without trying the network;
// and revokes each link when its film is replaced or closed. The video is a made-up test picture.
const fs = require('fs'), path = require('path')
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, held, nap, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`, id = `${n}-local`, key = `local/dance/videos/${id}/video.webm`
const bytes = fs.readFileSync(path.join(__dirname, '../../../e2e/colour-bars.webm'))
const film = (p, f) => p.evaluate(f => Function('v', `return ${f}`)(document.querySelector('#film video')), f)
const inFilm = (p, name) => p.locator('#film').getByRole('button', { name, exact: true })
// Media the page asked the network for: the video itself, its file route, or its bucket link.
const isMedia = r => /^https?:/.test(r.url()) && (r.resourceType() === 'media' || /\.webm|\/file(\?|$)/.test(r.url()))

// Playing from the file: a Play press if it hasn't started by itself. It may start between looks, so each look asks again.
async function playing(p) {
  await until('ready from the file', () => film(p, 'v.readyState >= 2'), LONG)
  await until('playing from the file', async () => {
    if (await film(p, '!v.paused && v.currentTime > .2')) return true
    if (await inFilm(p, 'Play').count()) await inFilm(p, 'Play').click({ timeout: 500 }).catch(() => {})
    return false
  }, LONG)
}

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  sql(`INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by) VALUES ('${id}', 'uprising', 'Local ${n}', 'x', '${key}', ${bytes.length}, 'ready', 'test')`)
  held.set(key, { type: 'video/webm', bytes })
  const p = await person('dance', ANA, `${HOME}?show=videos`)
  await until('the video', has(p, `Local ${n}`), LONG)

  // Its bytes, fetched in the page once, before anything is watched or counted.
  await p.evaluate(async id => { window.fixture = await (await fetch(`/api/dance/videos/${id}/file`)).blob() }, id)
  check('the test picture, as the page has it', await p.evaluate(() => window.fixture.size) === bytes.length)
  const requests = []
  p.on('request', r => requests.push(r))
  await p.evaluate(async () => {
    const { films } = await import('/next/film.js')
    // Every link made and revoked is written down, and each loop the player reports.
    window.made = []; window.revoked = []; window.loops = []; window.localErrors = 0; window.wraps = 0
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL
    URL.createObjectURL = o => { const u = create.call(URL, o); window.made.push(u); return u }
    URL.revokeObjectURL = u => { window.revoked.push(u); revoke.call(URL, u) }
    // A loop going round shows as the time going back.
    let last = 0
    setInterval(() => { const v = document.querySelector('#film video'); if (!v) return; if (v.currentTime < last - .5) window.wraps++; last = v.currentTime }, 20)
    window.player = films({ moved: loop => window.loops.push(loop), saved: new Map(), closed() {}, localError: () => window.localErrors++ })
  })
  // Shows a film from the page's copy, or from bytes that aren't a video.
  const showing = (title, garbage, more = {}) => p.evaluate(({ title, garbage, more }) => {
    const local = garbage ? new Blob([new Uint8Array(4096).fill(7)], { type: 'video/webm' }) : window.fixture
    window.player.show({ key: `local-${title}`, version: 'v1', title, local, ...more })
  }, { title, garbage, more })
  const since = mark => requests.slice(mark).filter(isMedia).length

  // A good file: seek, loop and change speed while it plays, with no request for it.
  const watched = requests.length
  await showing(`Local ${n} A`, false)
  await playing(p)
  await film(p, 'v.currentTime = 5')
  await until('sought while playing', () => film(p, '!v.paused && v.currentTime >= 5'), LONG)
  await inFilm(p, 'Loop: start here').click()
  await film(p, 'v.currentTime = 7.2')
  await inFilm(p, 'Loop: end here').click()
  const [a, b] = await until('a part from the file', () => p.evaluate(() => window.loops.at(-1)), LONG)
  await until('back at the start of it, playing', () => film(p, `!v.paused && Math.abs(v.currentTime - ${a}) < .3`), LONG)
  await p.evaluate(() => { window.wraps = 0 })
  await until('going round it', () => p.evaluate(() => window.wraps >= 1), LONG)
  const inside = await film(p, `v.currentTime >= ${a - .2} && v.currentTime <= ${b + .3}`)
  check('it stays in that part', inside)
  await inFilm(p, 'Speed 1×').click()
  await until('three quarters, still playing', () => film(p, 'v.playbackRate === .75 && !v.paused'))
  await inFilm(p, 'Speed ¾×').click()
  await until('half, still playing', () => film(p, 'v.playbackRate === .5 && !v.paused'))
  await inFilm(p, 'Speed ½×').click()
  await until('back to normal, still playing', () => film(p, 'v.playbackRate === 1 && !v.paused'))
  check('no request for its video or media while it played from the file', since(watched) === 0, requests.slice(watched).map(r => r.url()))

  // A file that won't play: it's said so, its link is revoked, and nothing is tried over the network. It replaces the first.
  const failing = requests.length
  await showing(`Garbage ${n}`, true)
  await until('the local error is heard once', () => p.evaluate(() => window.localErrors === 1), LONG)
  await until('it says it cannot be played', async () => /can't be played here/.test(await p.innerText('#film')), LONG)
  await until('the first link was revoked when it was replaced', () => p.evaluate(() => window.revoked.includes(window.made[0])), LONG)
  await until("the failed file's link was revoked on error", () => p.evaluate(() => window.revoked.includes(window.made[1])), LONG)
  await nap(500)
  check('no network request after the error', since(failing) === 0, requests.slice(failing).map(r => r.url()))
  check('still one error, not a retry', await p.evaluate(() => window.localErrors) === 1)

  // Stop keeps the part when keepOnStop asks: it stops going round and pauses, Resume starts it again, and Clear forgets it.
  await showing(`Kept ${n}`, false, { keepOnStop: true })
  await playing(p)
  await film(p, 'v.currentTime = 5')
  await until('sought again', () => film(p, '!v.paused && v.currentTime >= 5'), LONG)
  await inFilm(p, 'Loop: start here').click()
  await film(p, 'v.currentTime = 7.2')
  await inFilm(p, 'Loop: end here').click()
  const [ka, kb] = await until('a part to keep', () => p.evaluate(() => window.loops.at(-1)), LONG)
  await until('going round', () => film(p, `!v.paused && v.currentTime >= ${ka}`), LONG)
  await inFilm(p, 'Loop: stop').click()
  await until('stopped, paused, and the part kept', async () => await film(p, 'v.paused') && await inFilm(p, 'Loop: resume').count() === 1 && await p.locator('#film .loop-chip').isVisible())
  check('Stop keeps its boundaries', JSON.stringify(await p.evaluate(() => window.loops.at(-1))) === JSON.stringify([ka, kb]))
  const stoppedAt = await film(p, 'v.currentTime')
  await nap(400)
  check('and does not move on', Math.abs(await film(p, 'v.currentTime') - stoppedAt) < .05)
  await inFilm(p, 'Loop: resume').click()
  await until('resumed from the start of the part, going round', () => film(p, `!v.paused && Math.abs(v.currentTime - ${ka}) < 1`), LONG)
  await inFilm(p, 'Loop: stop').click()
  await inFilm(p, 'Clear the loop').click()
  await until('cleared: the part is forgotten', async () => await p.locator('#film .loop-chip').isHidden() && await inFilm(p, 'Loop: start here').count() === 1)
  check('clear tells the page there is no part', await p.evaluate(() => window.loops.at(-1) === null))

  // Without keepOnStop, Stop clears the part as it always has.
  await showing(`Default ${n}`, false)
  await playing(p)
  await film(p, 'v.currentTime = 5')
  await until('sought for the default', () => film(p, '!v.paused && v.currentTime >= 5'), LONG)
  await inFilm(p, 'Loop: start here').click()
  await film(p, 'v.currentTime = 7.2')
  await inFilm(p, 'Loop: end here').click()
  await until('a default part', () => p.evaluate(() => window.loops.at(-1) !== null), LONG)
  await inFilm(p, 'Loop: stop').click()
  await until('Stop clears it', async () => await p.locator('#film .loop-chip').isHidden() && await inFilm(p, 'Loop: start here').count() === 1)
  check('and tells the page there is none', await p.evaluate(() => window.loops.at(-1) === null))
  check('no Resume or Clear without keepOnStop', await inFilm(p, 'Loop: resume').count() === 0 && await inFilm(p, 'Clear the loop').count() === 0)

  // Closing the last film revokes its link too, and every link made was revoked by then.
  await inFilm(p, 'Close').click()
  await until('closed', async () => await p.locator('#film').count() === 0, LONG)
  await until('every link made is revoked', () => p.evaluate(() => window.made.length === 4 && window.made.every(u => window.revoked.includes(u))), LONG)
  check('no request for its video or media at any point', since(watched) === 0)
})
