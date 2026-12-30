// Builds the blood-web Secret Santa beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Santa).
//   node apps/santa/build.mjs          out/santa-preview/site, and out/santa-preview/dist: web/dist with the site at santa/next
//   node apps/santa/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at santa.<domain>/next/index.html, beside the canvas page at /, with the same sign-in,
// API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/santa/client')
  process.exit(0)
}
// Its worker keeps the last look at someone's own exchanges, apart from the canvas page's caches.
await next({ app: 'santa', name: 'Secret Santa', css: 'santa.css', kept: ['/api/home'] })
