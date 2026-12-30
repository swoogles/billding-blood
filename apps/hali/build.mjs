// Builds the blood-web Hali beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Hali).
//   node apps/hali/build.mjs          out/hali-preview/site, and out/hali-preview/dist: web/dist with the site at hali/next
//   node apps/hali/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at hali.<domain>/next/index.html, as it serves any app's files, beside the canvas page at
// /, with the same sign-in, API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/hali/client')
  process.exit(0)
}
// Its worker keeps what's coming up, apart from the canvas page's caches. The film player is the canvas page's own, unchanged
// (reel.js, its look in card.css, and Blood's reel.wasm from ./build.sh); and the worker shows what's new as the canvas page's
// does, with web/sw.js's own push handling ahead of the shared worker.
await next({ app: 'hali', name: 'Hali', css: 'hali.css', kept: ['/api/hali/plans'], extra: site => {
  for (const f of ['reel.js', 'card.css', 'reel.wasm']) fs.copyFileSync(`web/dist/hali/${f}`, `${site}/${f}`)
  const shared = fs.readFileSync('web/sw.js', 'utf8'), push = shared.slice(0, shared.indexOf('// Opens an app with no signal'))
  if (!push.includes("addEventListener('push'")) throw Error("web/sw.js's push handling moved: look again at apps/hali/build.mjs")
  fs.writeFileSync(`${site}/sw.js`, `${push}${fs.readFileSync(`${site}/sw.js`, 'utf8')}`)
} })
