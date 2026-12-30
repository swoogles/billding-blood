// Builds the blood-web Highlights pilot into out/highlights-preview/site, apart from web/dist and the server.
//   node apps/highlights/build.mjs          the site
//   node apps/highlights/build.mjs test     the client's Blood tests
// The client is a member of the repository's workspace, built with the rest by the same Blood. tools/blood_web.mjs does what every such app does.
import fs from 'node:fs'
import { highlights } from '../../tools/highlights.mjs'
import { run, wasm, site, seal } from '../../tools/blood_web.mjs'

const OUT = 'out/highlights-preview', SITE = `${OUT}/site`, HERE = 'apps/highlights'

if (process.argv[2] === 'test') {
  run('test', `${HERE}/client`)
  process.exit(0)
}

fs.mkdirSync(OUT, { recursive: true })
wasm('highlights.client.bw_call', `${OUT}/highlights.wasm`)
site({ name: 'highlights', site: SITE, publicDir: `${HERE}/public`, module: `${OUT}/highlights.wasm`, icons: 'highlights', css: 'reader.css', own: ['in', 'across', 'least', 'largest', 'hang'] })
// The same highlights.json as the current app's, from the same posts.
fs.writeFileSync(`${SITE}/highlights.json`, JSON.stringify(highlights()))
const kept = seal(SITE)
await WebAssembly.compile(fs.readFileSync(`${SITE}/highlights.wasm`))
console.log(`${SITE}: ${kept} files kept offline`)
