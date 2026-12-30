// Builds the blood-web CB Buses beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Bus).
//   node apps/bus/build.mjs          out/bus-preview/site, and out/bus-preview/dist: web/dist with the site at bus/next
//   node apps/bus/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at bus.<domain>/next/index.html, beside the canvas page at /. It asks the server nothing:
// the timetable is in the app, and trips stay on the device. Run ./build.sh first.
import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/bus/client')
  process.exit(0)
}
// --icon is a shape (a mask), not a color. The rides move with blood-web's springs, so it takes the runtime's motion part too:
// vendor/blood-motion.js is js/blood-motion.js unchanged from the commit vendor/blood-web is from (SHA-256 d95627bb…75a9).
await next({ app: 'bus', name: 'CB Buses', css: 'bus.css', own: ['icon'], extra: site => {
  fs.copyFileSync('apps/bus/vendor/blood-motion.js', `${site}/blood-motion.js`)
} })
