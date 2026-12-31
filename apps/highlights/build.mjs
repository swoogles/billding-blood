// By default build the standalone pilot. tools/previews.mjs sets BLOOD_WEB_INTO for /next/.
//   node apps/highlights/build.mjs          the site
//   node apps/highlights/build.mjs test     the client's Blood tests
// The client is a member of the repository's workspace, built with the rest by the same Blood. tools/blood_web.mjs does what every such app does.
import fs from 'node:fs'
import { highlights } from '../../tools/highlights.mjs'
import { run, wasm, site, seal, next } from '../../tools/blood_web.mjs'

const OUT = 'out/highlights-preview', SITE = `${OUT}/site`, HERE = 'apps/highlights'

if (process.argv[2] === 'test') {
  run('test', `${HERE}/client`)
  process.exit(0)
}

const reader = { css: 'reader.css', own: ['in', 'across', 'least', 'largest', 'hang'] }
const posts = dir => fs.writeFileSync(`${dir}/highlights.json`, JSON.stringify(highlights()))
if (process.env.BLOOD_WEB_INTO || process.argv[2] === 'next') {
  await next({ app: 'highlights', ...reader, extra(dir) {
    posts(dir)
    const file = `${dir}/app.webmanifest`
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    manifest.id = manifest.scope = '/next/'
    manifest.start_url = '/next/index.html'
    for (const icon of manifest.icons) icon.src = `/next${icon.src}`
    fs.writeFileSync(file, JSON.stringify(manifest))
    // The page names its files, and the island its posts, beside itself, as the pilot at / has them. Where it's the app's main page
    // at / (tools/main_page.mjs), its files are still here, so they're found from here; the island's own addresses begin with a /.
    const page = fs.readFileSync(`${dir}/index.html`, 'utf8')
    fs.writeFileSync(`${dir}/index.html`, page.replace('<head>', '<head>\n<base href="/next/">').replace('href="app.webmanifest"', 'href="/next/app.webmanifest"'))
  } })
  process.exit(0)
}

fs.mkdirSync(OUT, { recursive: true })
wasm('highlights.client.bw_call', `${OUT}/highlights.wasm`)
site({ name: 'highlights', site: SITE, publicDir: `${HERE}/public`, module: `${OUT}/highlights.wasm`, icons: 'highlights', ...reader })
// The same highlights.json as the current app's, from the same posts.
posts(SITE)
const kept = seal(SITE)
await WebAssembly.compile(fs.readFileSync(`${SITE}/highlights.wasm`))
console.log(`${SITE}: ${kept} files kept offline`)
