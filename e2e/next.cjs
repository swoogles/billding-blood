// What a browser test of a blood-web page (an app's /next/ version, BLOOD_WEB_PLAN.md) reads and presses: the page itself, as a
// person and a screen reader have it, not a canvas's #access layer. Require it before harness.cjs: it points the server at the app's
// preview WEB_DIR, made by `node apps/<app>/build.mjs`. HOME is where the page is: `/` once it's the app's main page (tools/switched.mjs),
// though it still calls itself by the address it was built for, BUILT, which lands on HOME (web/blood-web/start.js).
//   const { HOME, words, has, press } = require('../../../e2e/next.cjs')('school')
const { SWITCHED } = require('../tools/switched.mjs')

module.exports = app => {
  process.env.WEB_DIR ??= `out/${app}-preview/dist`
  const words = p => p.evaluate(() => document.body.innerText)
  const at = p => { const u = new URL(p.url()); return u.pathname + u.search }
  return {
    HOME: SWITCHED.includes(app) ? '/' : '/next/index.html',
    BUILT: '/next/index.html',
    SWITCHED: SWITCHED.includes(app),
    words,
    /** Whether the page says every one of `said`, for until(). */
    has: (p, ...said) => async () => { const t = await words(p); return said.every(w => t.includes(w)) },
    /** Presses the button whose accessible name is `name`. */
    press: (p, name) => p.getByRole('button', { name, exact: true }).click(),
    /** Where it's the app's main page, page `p` checks what the plan says to ("Switching an app"): the old address lands on it with
     *  its query, and the canvas page is at /old/, offering no other version. It leaves `p` back where it was. */
    async moved(p) {
      const { until, check, shot } = require('./harness.cjs')
      const island = () => p.evaluate(() => !!document.querySelector('[data-bw-island] *'))
      const was = p.url()
      await p.goto(`${p.site}/next/?x=1`)
      await until('/next/?x=1 lands on /?x=1', async () => at(p) === '/?x=1' && await island(), 6000)
      await shot(p, `${app}-main`)
      await p.goto(`${p.site}/next/index.html?y=2`)
      await until('and /next/index.html?y=2 on /?y=2', async () => at(p) === '/?y=2' && await island(), 6000)
      await p.goto(`${p.site}/old/`)
      await until('/old/ is the canvas page', () => p.evaluate(() => !!document.querySelector('#words *, #access *, #actions *')), 6000)
      await shot(p, `${app}-old`)
      check('offering no other version', await p.evaluate(() => !document.getElementById('version') || document.getElementById('version').hidden))
      await p.goto(was)
      await until('and back where it was', island, 6000)
    },
  }
}
