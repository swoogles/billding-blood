// Builds the blood-web Sayings beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Sayings).
//   node apps/sayings/build.mjs          out/sayings-preview/site, and out/sayings-preview/dist: web/dist with the site at sayings/next
//   node apps/sayings/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at sayings.<domain>/next/index.html, beside the canvas page at /, with the same sign-in,
// API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/sayings/client')
  process.exit(0)
}
// Its worker keeps the last view drawn, and queues writing a saying down and deleting one until the server has them. Photos are
// chosen, made small and sent as on the canvas page (web/photos.js, with web/files.js), which come with the release.
await next({ app: 'sayings', name: 'Sayings', css: 'sayings.css', kept: ['/api/view', '/api/view/'], queued: ['/api/families/'], extra: site => {
  for (const f of ['photos.js', 'thumbs.js', 'files.js']) fs.copyFileSync(`web/${f}`, `${site}/${f}`)
} })
