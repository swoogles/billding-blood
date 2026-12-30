// The promises in behavior.cjs, kept by the current canvas app: through what it tells a screen reader, as e2e/highlights.cjs reads it.
//   PLAYWRIGHT=out/browser-tests/node_modules/playwright node apps/highlights/tests/current.cjs
const { run, check, until, tree, tap } = require('../../../e2e/harness.cjs')
const { KEEP, behaves } = require('./behavior.cjs')

run(async person => {
  const page = await person('highlights')
  await page.addInitScript(KEEP)
  const all = await page.evaluate(() => fetch('/highlights.json').then(r => r.json()))
  await behaves({
    page,
    surface: '#surface',
    open: query => page.goto(`${page.site}/${query}`),
    says: async (...words) => { const t = await tree(page); return words.every(w => t.includes(w)) },
    // A long title's button is named only as far as it fits, ending "…", so this goes by how it begins.
    choose: name => tap(page, name.slice(0, 30)),
    press: key => page.keyboard.press(key),
  }, all, { check, until })
})
