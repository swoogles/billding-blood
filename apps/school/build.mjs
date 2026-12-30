// Builds the blood-web School beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, School).
//   node apps/school/build.mjs          out/school-preview/site, and out/school-preview/dist: web/dist with the site at school/next
//   node apps/school/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at school.family.<domain>/next/index.html, as it serves any app's files, beside the canvas page
// at /, with the same sign-in, API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/school/client')
  process.exit(0)
}
// Its worker keeps the last lunches, apart from the canvas page's caches.
await next({ app: 'school', name: 'School', css: 'school.css', kept: ['/api/lunch'] })
