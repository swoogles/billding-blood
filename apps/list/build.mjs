// Builds the blood-web Lists beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Lists).
//   node apps/list/build.mjs          out/list-preview/site, and out/list-preview/dist: web/dist with the site at list/next
//   node apps/list/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at list.family.<domain>/next/index.html, beside the canvas page at /, with the same sign-in,
// API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import { run, next } from '../../tools/blood_web.mjs'
import fs from 'node:fs'

if (process.argv[2] === 'test') {
  run('test', 'apps/list/client')
  process.exit(0)
}
// Its worker keeps the last look at each list and at all of them, with the page's own changes, and who is signed in; and it holds the
// changes the server hasn't had yet, apart from the canvas page's outbox.
await next({ app: 'list', web: 'list', name: 'Lists', css: 'list.css',
  extra: site => fs.copyFileSync('web/display.js', `${site}/display.js`),
  kept: ['/api/lists', '/api/lists/', '/api/me'], queued: ['/api/lists', '/api/lists/', '/api/items/', '/api/trips/'] })
