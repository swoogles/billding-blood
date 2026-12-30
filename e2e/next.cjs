// What a browser test of a blood-web page (an app's /next/ version, BLOOD_WEB_PLAN.md) reads and presses: the page itself, as a
// person and a screen reader have it, not a canvas's #access layer. Require it before harness.cjs: it points the server at the app's
// preview WEB_DIR, made by `node apps/<app>/build.mjs`.
//   const { HOME, words, has, press } = require('../../../e2e/next.cjs')('school')
module.exports = app => {
  process.env.WEB_DIR ??= `out/${app}-preview/dist`
  const words = p => p.evaluate(() => document.body.innerText)
  return {
    HOME: '/next/index.html',
    words,
    /** Whether the page says every one of `said`, for until(). */
    has: (p, ...said) => async () => { const t = await words(p); return said.every(w => t.includes(w)) },
    /** Presses the button whose accessible name is `name`. */
    press: (p, name) => p.getByRole('button', { name, exact: true }).click(),
  }
}
