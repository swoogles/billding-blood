// The reader where the server has it: the app's main page at / (tools/main_page.mjs), with a different post selected on the way
// back from no signal, and its old address. Then the display, which draws one of these. apps/highlights/tests/pilot.cjs has the rest of what Highlights promises.
const { HOME, moved } = require('../../../e2e/next.cjs')('highlights')
const { run, check, until, down, up, PORT } = require('../../../e2e/harness.cjs')
const [first, second] = require(require('node:path').resolve(process.env.WEB_DIR, 'highlights/next/highlights.json'))

run(async person => {
  const p = await person('highlights', 'reader@example.com', `/?show=${first.id}`)
  const reading = post => () => p.getByRole('heading', { name: post.title, exact: true }).isVisible()
  const worker = at => () => p.evaluate(at => navigator.serviceWorker.controller?.scriptURL === location.origin + at, at)
  await until('the reader opens on the post the address names', reading(first))
  await until('its worker, at /, controls it', worker('/sw.js'))
  check('with no way to another version', await p.locator('#version').count() === 0)
  await p.getByText('Next', { exact: true }).click()
  await until('Next stays in the reader', reading(second))
  check('the selected post has its address', p.url().endsWith(`${HOME}?show=${second.id}`), p.url())
  await down()
  await p.reload()
  await until('the reader and posts reopen offline', reading(second))
  await up()
  await moved(p)

  // The display's turn for fun is a saying, a recipe or one of these, by chance; with no sayings or recipes it's one of these.
  const family = await person('trmnl', 'admin@example.com')
  const picture = await family.request.get(`http://trmnl.localhost:${PORT}/api/preview/fun.png`)
  check('the display draws', picture.status() === 200 && (await picture.body()).length > 1000, picture.status())
})
