// Builds the blood-web Blood Wins beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Bloodwins).
//   node apps/bloodwins/build.mjs          out/bloodwins-preview/site, and out/bloodwins-preview/dist: web/dist with the site at bloodwins/next
//   node apps/bloodwins/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at bloodwins.<domain>/next/index.html, as it serves any app's files, beside the canvas page
// at /, with the same API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/bloodwins/client')
  process.exit(0)
}
// Its worker keeps the last counts of both races, apart from the canvas page's caches.
await next({ app: 'bloodwins', name: 'Blood Wins', css: 'bloodwins.css', kept: ['/api/stars', '/api/lines'] })
