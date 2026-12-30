// Builds the blood-web School beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, School).
//   node apps/school/build.mjs          out/school-preview/site, and out/school-preview/dist: web/dist with the site at school/next
//   node apps/school/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at school.family.<domain>/next/index.html, as it serves any app's files, beside the canvas page
// at /, with the same sign-in, API and data. Production's web/dist doesn't have it. Run ./build.sh first.
import fs from 'node:fs'
import { run, wasm, site, seal } from '../../tools/blood_web.mjs'

const OUT = 'out/school-preview', SITE = `${OUT}/site`, DIST = `${OUT}/dist`, HERE = 'apps/school'

if (process.argv[2] === 'test') {
  run('test', `${HERE}/client`)
  process.exit(0)
}
if (!fs.existsSync('web/dist/school/index.html')) throw Error('web/dist has no School page: run ./build.sh first')

fs.mkdirSync(OUT, { recursive: true })
wasm('school.client.bw_call', `${OUT}/school.wasm`)
// Its worker keeps the last lunches, apart from the canvas page's caches.
site({ name: 'school', site: SITE, publicDir: `${HERE}/public`, module: `${OUT}/school.wasm`, icons: 'school', css: 'school.css', cache: 'school-next', kept: ['/api/lunch'] })
const kept = seal(SITE, '/next')
await WebAssembly.compile(fs.readFileSync(`${SITE}/school.wasm`))

fs.rmSync(DIST, { recursive: true, force: true })
fs.cpSync('web/dist', DIST, { recursive: true })
fs.cpSync(SITE, `${DIST}/school/next`, { recursive: true })
console.log(`${SITE}: ${kept} files kept offline; WEB_DIR=${DIST}`)
