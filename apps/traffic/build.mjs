// Builds the blood-web Embouteillage small roads beside the canvas page (BLOOD_WEB_PLAN.md, Traffic).
//   node apps/traffic/build.mjs          out/traffic-preview/site, and out/traffic-preview/dist: web/dist with the site at traffic/next
//   node apps/traffic/build.mjs test     the client's Blood tests
// The living highway stays the front page at /, drawn by its own module (web/apps/traffic/highway.js). Run ./build.sh first.
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/traffic/client')
  process.exit(0)
}
// Nothing to fetch: every road is in the release.
await next({ app: 'traffic', name: 'Traffic', css: 'traffic.css' })
