// Builds the blood-web DistributedDiscussion beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Discuss).
//   node apps/discuss/build.mjs          out/discuss-preview/site, and out/discuss-preview/dist: web/dist with the site at distributeddiscussion/next
//   node apps/discuss/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at discuss.<domain>/next/index.html, beside the canvas page at /, with the same sign-in,
// API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/discuss/client')
  process.exit(0)
}
// Nothing goes through the worker's kept reads: what was seen is kept under the canvas page's own keys (adapter.js), and the live
// stream and the recordings must pass it by. What the adapter shares with the canvas page comes with the release: the microphone,
// hearing of changes, and sending a recording straight to the bucket.
await next({ app: 'discuss', web: 'distributeddiscussion', name: 'DistributedDiscussion', css: 'discuss.css', kept: [], extra: site => {
  for (const f of ['tape.js', 'awake.js', 'live.js', 'files.js']) fs.copyFileSync(`web/${f}`, `${site}/${f}`)
} })
