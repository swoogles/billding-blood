// Highlights in a browser: one to a screen, going through them, each with its source, on a phone and a tablet, with no signal, and on the display.
const { run, check, until, tree, tap, shot, ready, down, serverErrors, PORT } = require('./harness.cjs')

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

run(async person => {
  const p = await person('highlights')
  const all = await p.evaluate(() => fetch('/highlights.json').then(r => r.json())), n = all.length
  check('some to show', n > 1, n)
  await until('opens on the newest without signing in', has(p, all[0].title, all[0].file))
  await shot(p, 'highlights')
  await tap(p, 'Next')
  await until('the next', has(p, all[1].title))
  check('in the address', p.url().endsWith(`?show=${all[1].id}`), p.url())
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft')
  await until('round to the last', has(p, all[n - 1].title))

  const [source] = await Promise.all([p.context().waitForEvent('page'), p.click('#actions >> text=See the source')])
  check('its source', /^https:\/\/github\.com\/swoogles\/billding-blood\/blob\/[0-9a-f]+\/\S+#L\d+-L\d+$/.test(all[n - 1].link) && (source.url() === 'about:blank' || source.url().startsWith('https://github.com/')), [all[n - 1].link, source.url()])
  await source.close()

  await p.click('#actions >> text=All of them')
  await until('all of them', has(p, ...all.map(h => h.title.slice(0, 20))))
  await shot(p, 'highlights-all')
  await tap(p, all[1].title.slice(0, 20))
  await until('one from the list', has(p, all[1].title))

  // Every one, on each kind of screen, to look at.
  for (const [name, width, height] of [['phone', 390, 760], ['tablet', 1180, 760], ['laptop', 1728, 960]]) {
    await p.setViewportSize({ width, height })
    for (const h of all) {
      await p.goto(`${p.site}/?show=${h.id}`)
      await until(`${h.id} on a ${name}`, has(p, h.title, h.file))
      await shot(p, `highlights-${name}-${h.id}`)
    }
  }

  await ready(p)
  await p.waitForLoadState('networkidle')
  // Leaving a page that fast can cut off its menu's request.
  const odd = p.log.filter(l => !/"bar-apps".*(Failed to fetch|Load failed)/.test(l))
  check('nothing on the console', odd.length === 0, odd)

  // The display's turn for fun is a saying, a recipe or one of these, by chance; with no sayings or recipes it's one of these.
  const family = await person('trmnl', 'admin@example.com')
  const picture = await family.request.get(`http://trmnl.localhost:${PORT}/api/preview/fun.png`)
  check('the display draws', picture.status() === 200 && (await picture.body()).length > 1000, picture.status())

  await down()
  await p.reload()
  await until('opens with no server', has(p, all[n - 1].title))
  check('no server errors', serverErrors().length === 0, serverErrors())
})
