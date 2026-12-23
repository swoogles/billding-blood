// Watching a video in Move the Butte: a part of it round and round, slowly, from a link, and with no signal. The video is a made-up test picture.
const fs = require('fs'), path = require('path')
const { held, nap, run, down, sql, check, until, tree, tap, shot, ready, LONG } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`, id = `${n}-film`, key = `local/dance/videos/${id}/video.webm`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const film = (p, f, ...more) => p.evaluate(([f, more]) => Function('v', 'more', `return ${f}`)(document.querySelector('#film video'), more), [f, more])
const press = (p, name) => p.locator('#film').getByRole('button', { name, exact: true }).click()
const said = p => p.innerText('#film')

run(async person => {
  if (process.env.BUCKET_NAME) throw Error('This uses the stand-in bucket')
  sql(`INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by) VALUES ('${id}', 'uprising', 'Walk on ${n}', 'x', '${key}', 9, 'ready', 'test')`)
  const p = await person('dance', ANA)
  await ready(p)
  await until('home', has(p, 'Videos'))
  await tap(p, 'Videos')
  await until('the video', has(p, `Walk on ${n}`))

  await tap(p, `Walk on ${n}`)
  await until("says so when it isn't there", async () => /isn't there any more/.test(await said(p)))
  await press(p, 'Close')
  await until('closed', async () => !(await p.locator('#film').count()))
  held.set(key, { type: 'video/webm', bytes: fs.readFileSync(path.join(__dirname, 'colour-bars.webm')) })
  await tap(p, `Walk on ${n}`)
  await until('it opens and plays', () => film(p, 'v.currentTime > .3 && !v.paused'), LONG)
  check('at an address of its own', p.url().includes(`video=${id}`))
  await shot(p, 'film')

  // Marks a part, a second and a bit long.
  await film(p, 'v.pause() ?? (v.currentTime = 6)')
  await press(p, 'Repeat from here')
  await until('waits for the end', async () => /Repeat from 0:06/.test(await said(p)))
  await shot(p, 'film-mark')
  await film(p, 'v.currentTime = 7.2')
  await press(p, 'To here')
  await until('the part is set', async () => /0:06[\s\S]*0:07\.2/.test(await said(p)))
  await shot(p, 'film-loop')
  // How far it ever strays while it goes round twice. Safari takes about half a second to start again each time.
  const rounds = ms => p.evaluate(ms => new Promise(done => {
    const v = document.querySelector('#film video'), began = performance.now()
    let times = 0, was = v.currentTime, low = 1e9, high = 0
    const look = () => {
      const now = v.currentTime
      if (now < was - .5) times++
      was = now; low = Math.min(low, now); high = Math.max(high, now)
      if (times < 2 && performance.now() - began < ms) requestAnimationFrame(look); else done({ times, low, high })
    }
    look()
  }), ms)
  const r = await rounds(6000)
  check('it goes round and round, and only there', r.times === 2 && r.low > 5.8 && r.high < 7.5, r)
  await press(p, '½× speed')
  check('slowly', await film(p, 'v.playbackRate') === .5)
  await press(p, '1× speed')

  await press(p, 'Start half a second earlier')
  await until('the start moves, and plays from there', async () => /0:05\.5/.test(await said(p)) && await film(p, 'v.currentTime < 7'))
  for (let i = 0; i < 6; i++) await press(p, 'End half a second earlier')
  await until("the end can't pass the start", async () => /0:05\.5[\s\S]*0:06\n/.test(await said(p) + '\n'), LONG)
  await press(p, 'End half a second later')
  check('the address says which part', /from=5\.5&to=6\.5/.test(p.url()), p.url())
  await film(p, 'v.pause() ?? (v.currentTime = 12)')
  await nap(200)
  check('paused, it can be put anywhere', await film(p, 'v.currentTime') === 12)

  // The link to a part, as someone else opens it.
  await p.evaluate(() => { navigator.share = async it => { window.shared = it } })
  await press(p, 'Share this part')
  const sent = await p.evaluate(() => window.shared)
  check('a link to the part', sent.url.endsWith(`video=${id}&from=5.5&to=6.5`) && sent.text === `Walk on ${n} · 0:05.5–0:06.5`, sent)
  const q = await person('dance', `bea@${n}.example.com`, sent.url.slice(p.site.length))
  await until('opens at that part', async () => /0:05\.5[\s\S]*0:06\.5/.test(await said(q)) && await film(q, 'v.currentTime >= 5.4 && v.currentTime < 6.8'), LONG)
  const odd = await person('dance', `bea@${n}.example.com`, `/?show=videos&video=${id}&from=soon&to=-4`)
  await until('and one that makes no sense opens the video', async () => /Repeat from here/.test(await said(odd)), LONG)

  await press(p, 'Stop repeating')
  await until('plays on', async () => /Repeat from here/.test(await said(p)) && !/from=/.test(p.url()))
  await film(p, 'v.pause() ?? (v.currentTime = 9)')
  await nap(100)
  await press(p, 'Close')
  await until('closed, on the list', async () => !(await p.locator('#film').count()) && !p.url().includes('video=') && await has(p, `Walk on ${n}`)())
  // From here on, the phone's own copy.
  held.clear()
  await down()
  await p.reload()
  await until('the list with no signal', has(p, `Walk on ${n}`))
  await tap(p, `Walk on ${n}`)
  await until('it plays from the device, where they left off', () => film(p, 'v.currentTime >= 9 && v.currentTime < 12'), LONG)
  await p.goBack()
  await until('Back closes it', async () => !(await p.locator('#film').count()))
})
