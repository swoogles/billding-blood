// Builds the blood-web Help beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Help).
//   node apps/help/build.mjs          out/help-preview/site, and out/help-preview/dist: web/dist with the site at help/next
//   node apps/help/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at help.<domain>/next/index.html, beside the canvas page at /, with the same sign-in, API and
// data. Production's web/dist doesn't have it. Run ./build.sh first.
import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/help/client')
  process.exit(0)
}
// Nothing is kept on the device. What the adapter shares with the canvas page comes with the release: sending a file a piece at a time,
// and the check-in sounds and moves.
await next({ app: 'help', name: 'Help', css: 'help.css', kept: [], extra: site => {
  fs.copyFileSync('web/files.js', `${site}/files.js`)
  fs.copyFileSync('web/apps/help/chimes.js', `${site}/chimes.js`)
  fs.copyFileSync('web/apps/help/depths.js', `${site}/depths.js`)
} })
