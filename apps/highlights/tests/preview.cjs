// Both workers on one origin, with a different post selected on the way back.
const { HOME } = require('../../../e2e/next.cjs')('highlights')
const { run, check, until, down, up, tree } = require('../../../e2e/harness.cjs')
const [first, second] = require(require('node:path').resolve(process.env.WEB_DIR, 'highlights/next/highlights.json'))

run(async person => {
  const p = await person('highlights', 'reader@example.com', `/?show=${first.id}`)
  const version = name => p.getByRole('link', { name, exact: true }).click()
  const reading = post => () => p.getByRole('heading', { name: post.title, exact: true }).isVisible()
  await version('New version')
  await until('the preview opens on the same post', reading(first))
  await until('the preview worker controls the reader', () => p.evaluate(() =>
    navigator.serviceWorker.controller?.scriptURL === location.origin + '/next/sw.js'))
  await p.getByText('Next', { exact: true }).click()
  await until('Next stays in the preview', reading(second))
  check('the selected post has a preview address', p.url().endsWith(`${HOME}?show=${second.id}`))
  await down()
  await p.reload()
  await until('the preview and posts reopen offline', reading(second))
  await up()
  await version('Current version')
  await until('the canvas opens on the selected post', async () =>
    p.url().endsWith(`/?show=${second.id}`) && (await tree(p)).includes(second.title))
})
