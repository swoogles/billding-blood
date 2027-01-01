// Builds Lab's blood-web page.
//   node apps/lab/build.mjs          out/lab-preview/site, and out/lab-preview/dist: web/dist with the site at lab/next
//   node apps/lab/build.mjs test     the client's Blood tests
// Run ./build.sh first.
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/lab/client')
  process.exit(0)
}
// Its worker keeps the last look at the lab, so the steps read with no signal.
await next({ app: 'lab', name: 'Lab', css: 'lab.css', kept: ['/api/lab'] })
