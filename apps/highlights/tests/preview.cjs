// The reader where the server has it: the app's main page at / (tools/switched.mjs), with a different post selected on the way
// back from no signal, its old address and the canvas page beside it; or, while it's beside the canvas page, both workers on one
// origin. Then the display, which draws one of these. apps/highlights/tests/pilot.cjs has the rest of what Highlights promises.
const { HOME, SWITCHED, moved } = require('../../../e2e/next.cjs')('highlights')
const { run, check, until, down, up, tree, PORT } = require('../../../e2e/harness.cjs')
const [first, second] = require(require('node:path').resolve(process.env.WEB_DIR, 'highlights/next/highlights.json'))

run(async person => {
  const p = await person('highlights', 'reader@example.com', `/?show=${first.id}`)
  const version = name => p.getByRole('link', { name, exact: true }).click()
  const reading = post => () => p.getByRole('heading', { name: post.title, exact: true }).isVisible()
  const worker = at => () => p.evaluate(at => navigator.serviceWorker.controller?.scriptURL === location.origin + at, at)
  if (SWITCHED) {
    await until('the reader opens on the post the address names', reading(first))
    await until('its worker, at /, controls it', worker('/sw.js'))
    check('with no way to another version', await p.locator('#version').count() === 0)
  } else {
    await version('New version')
    await until('the preview opens on the same post', reading(first))
    await until('the preview worker controls the reader', worker('/next/sw.js'))
  }
  await p.getByText('Next', { exact: true }).click()
  await until('Next stays in the reader', reading(second))
  check('the selected post has its address', p.url().endsWith(`${HOME}?show=${second.id}`), p.url())
  await down()
  await p.reload()
  await until('the reader and posts reopen offline', reading(second))
  await up()
  if (SWITCHED) await moved(p)
  else {
    await version('Current version')
    await until('the canvas opens on the selected post', async () =>
      p.url().endsWith(`/?show=${second.id}`) && (await tree(p)).includes(second.title))
  }

  // The display's turn for fun is a saying, a recipe or one of these, by chance; with no sayings or recipes it's one of these.
  const family = await person('trmnl', 'admin@example.com')
  const picture = await family.request.get(`http://trmnl.localhost:${PORT}/api/preview/fun.png`)
  check('the display draws', picture.status() === 200 && (await picture.body()).length > 1000, picture.status())
})
