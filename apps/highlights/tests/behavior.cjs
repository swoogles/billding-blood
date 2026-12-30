// What Highlights promises, whichever way it's drawn: the current canvas app (current.cjs) and the blood-web pilot (pilot.cjs)
// both pass these, from the same highlights.json. Each gives a driver:
//   open(query)     goes to the app's page with that query, as a fresh visit
//   says(...words)  whether everything on screen (what a screen reader is told) includes all of them
//   choose(name)    presses the control with that name
//   press(key)      a key on the keyboard
//   surface         where a finger swipes
// `check` and `until` are the runner's.

// What's shared goes nowhere: it's kept to look at.
const KEEP = () => {
  window.__shared = []
  navigator.share = async what => { window.__shared.push(what) }
}

async function swipe(p, surface, dx) {
  const box = await p.locator(surface).first().boundingBox()
  const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 300)
  await p.locator(surface).first().evaluate((e, [x, y, dx]) => {
    const at = (type, cx) => e.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', isPrimary: true, pointerId: 7, bubbles: true, cancelable: true, clientX: cx, clientY: y, button: 0 }))
    at('pointerdown', x); at('pointermove', x + dx / 3); at('pointermove', x + dx * 2 / 3); at('pointerup', x + dx)
  }, [x, y, dx])
}

async function behaves(d, all, { check, until }) {
  const p = d.page, n = all.length
  const shows = h => () => d.says(h.title, h.file)
  const query = () => new URL(p.url()).search
  check('some to show', n > 2, n)

  await d.open('')
  await until('opens on the newest without signing in', shows(all[0]))
  await d.choose('Next')
  await until('Next shows the next', shows(all[1]))
  check('and puts it in the address', query() === `?show=${all[1].id}`, query())
  await d.press('ArrowLeft')
  await until('ArrowLeft goes back', shows(all[0]))
  await d.press('ArrowLeft')
  await until('and round to the last', shows(all[n - 1]))
  await d.press('ArrowRight')
  await until('ArrowRight goes round to the first', shows(all[0]))
  await d.choose('Back')
  await until('Back goes round to the last', shows(all[n - 1]))

  await swipe(p, d.surface, -160)
  await until('a swipe to the left is the next', shows(all[0]))
  await swipe(p, d.surface, 160)
  await until('a swipe to the right goes back', shows(all[n - 1]))

  // GitHub is stood in for, so this needs no network.
  await p.context().route('https://github.com/**', r => r.fulfill({ contentType: 'text/html', body: 'GitHub' }))
  const [source] = await Promise.all([p.context().waitForEvent('page'), d.choose('See the source')])
  await until('its source opens in a tab of its own', async () => source.url() === all[n - 1].link)
  await source.close()
  check('at the lines it shows', /^https:\/\/github\.com\/swoogles\/billding-blood\/blob\/[0-9a-f]+\/\S+#L\d+-L\d+$/.test(all[n - 1].link), all[n - 1].link)
  await d.choose('Share')
  await until('Share passes on its link', async () => (await p.evaluate(() => window.__shared)).some(s => new URL(s.url).search === `?show=${all[n - 1].id}`))

  await d.choose('All of them')
  await until('All of them lists every one', () => d.says(...all.map(h => h.title)))
  check('in the address', new URLSearchParams(query()).get('screen') === 'all', query())
  await d.choose(all[2].title)
  await until('one chosen from the list', shows(all[2]))
  check('is in the address', query() === `?show=${all[2].id}`, query())
  await p.goBack()
  await until('browser Back returns to the list', () => d.says(...all.map(h => h.title)))
  await d.press('Escape')
  await until('Escape closes the list on the one it was on', shows(all[n - 1]))

  await d.open(`?show=${all[3].id}`)
  await until('a link to one opens it', shows(all[3]))
  await d.open(`?show=${all[3].id}&screen=all`)
  await until('a link to the list opens it', () => d.says(...all.map(h => h.title)))
  await d.open('?show=no-such-highlight')
  await until('a link to one that is gone opens the newest', shows(all[0]))
}

module.exports = { KEEP, behaves, swipe }
