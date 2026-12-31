// What a browser test of an app's page (apps/<app>, BLOOD_WEB_PLAN.md) reads and presses: the page itself, as a person and a screen
// reader have it. Require it before harness.cjs: it points the server at the app's preview WEB_DIR, made by `node apps/<app>/build.mjs`.
// HOME is where the page is: `/`, its app's main page (tools/main_page.mjs), but Traffic's at /next/. It still calls itself by the
// address it was built for, BUILT, which lands on HOME (web/blood-web/start.js).
//   const { HOME, words, has, press } = require('../../../e2e/next.cjs')('school')
const { MAIN } = require('../tools/main_page.mjs')

module.exports = app => {
  process.env.WEB_DIR ??= `out/${app}-preview/dist`
  const words = p => p.evaluate(() => document.body.innerText)
  const at = p => { const u = new URL(p.url()); return u.pathname + u.search }
  return {
    HOME: MAIN.includes(app) ? '/' : '/next/index.html',
    BUILT: '/next/index.html',
    words,
    /** Whether the page says every one of `said`, for until(). */
    has: (p, ...said) => async () => { const t = await words(p); return said.every(w => t.includes(w)) },
    /** Presses the button whose accessible name is `name`. */
    press: (p, name) => p.getByRole('button', { name, exact: true }).click(),
    /** Page `p` checks the app's old addresses land on its main page with their query, and offer no other version. It leaves `p`
     *  back where it was. */
    async moved(p) {
      const { until, check, shot } = require('./harness.cjs')
      // Woken, not only drawn, so leaving doesn't cut its loading short.
      const island = () => p.evaluate(() => !!document.querySelector('[data-bw-island][data-bw-hydrated="1"]'))
      const was = p.url()
      await p.goto(`${p.site}/next/?x=1`)
      await until('/next/?x=1 lands on /?x=1', async () => at(p) === '/?x=1' && await island(), 6000)
      await shot(p, `${app}-main`)
      await p.goto(`${p.site}/next/index.html?y=2`)
      await until('and /next/index.html?y=2 on /?y=2', async () => at(p) === '/?y=2' && await island(), 6000)
      check('offering no other version', await p.locator('#version').count() === 0)
      const old = await p.request.get(`${p.site}/old/`)
      check('and nothing at /old/', old.status() === 404, old.status())
      await p.goto(was)
      await until('and back where it was', island, 6000)
    },
  }
}
