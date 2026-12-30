// Builds the blood-web TRMNL page beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, TRMNL).
//   node apps/trmnl/build.mjs          out/trmnl-preview/site, and out/trmnl-preview/dist: web/dist with the site at trmnl/next
//   node apps/trmnl/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at trmnl.<domain>/next/index.html, as it serves any app's files, beside the canvas page
// at /, with the same sign-in, API and data. The display's own pictures are the server's, unchanged. Run ./build.sh first.
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/trmnl/client')
  process.exit(0)
}
// Its worker keeps the last settings, apart from the canvas page's caches, and holds the changes that may wait for a connection
// (trmnl.client's HELD says which, and why the others can't).
await next({ app: 'trmnl', name: 'TRMNL', css: 'trmnl.css', kept: ['/api/state'], queued: ['/api/config', '/api/show', '/api/message', '/api/calendar', '/api/devices/'] })
