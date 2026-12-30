// Builds the blood-web Highlights pilot into out/highlights-preview/site, apart from web/dist and the server.
//   node apps/highlights/build.mjs          the site
//   node apps/highlights/build.mjs test     the client's Blood tests
// The client is a member of the repository's workspace, built with the rest by the same Blood.
import fs from 'node:fs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { highlights } from '../../tools/highlights.mjs'
import { checkColors, themeCss } from '../../tools/theme.mjs'
import { withParts } from '../../tools/parts.mjs'

const OUT = 'out/highlights-preview', SITE = `${OUT}/site`, HERE = 'apps/highlights'
const blood = process.env.BLOOD ?? `${os.homedir()}/.blood/bin/blood`
// The newest wasm-ld here may be Rust's, as build.sh finds it.
const rustLd = `${os.homedir()}/.rustup/toolchains/stable-aarch64-apple-darwin/lib/rustlib/aarch64-apple-darwin/bin/gcc-ld/wasm-ld`
const env = { ...process.env, ...(!process.env.BLOOD_WASM_LD && fs.existsSync(rustLd) ? { BLOOD_WASM_LD: rustLd } : {}) }
const run = (...args) => execFileSync(blood, args, { env, stdio: 'inherit' })

if (process.argv[2] === 'test') {
  run('test', `${HERE}/client`)
  process.exit(0)
}

fs.mkdirSync(OUT, { recursive: true })
run('build', 'highlights.client.bw_call', '-o', `${OUT}/highlights.wasm`, '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '--dev', '--opt', 's')

fs.rmSync(SITE, { recursive: true, force: true })
fs.mkdirSync(SITE, { recursive: true })
for (const f of fs.readdirSync(`${HERE}/public`)) fs.copyFileSync(`${HERE}/public/${f}`, `${SITE}/${f}`)
for (const f of ['blood-boot.js', 'blood-core.js', 'blood-net.js']) fs.copyFileSync(`${HERE}/vendor/blood-web/${f}`, `${SITE}/${f}`)
// The menu every app shares, as the canvas pages have it.
fs.writeFileSync(`${SITE}/index.html`, withParts(fs.readFileSync(`${HERE}/public/index.html`, 'utf8')))
for (const f of ['menu.js', 'bar.js', 'home.js', 'outbox.js', 'menu.css']) fs.copyFileSync(`web/${f}`, `${SITE}/${f}`)
for (const f of ['icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) fs.copyFileSync(`web/apps/highlights/${f}`, `${SITE}/${f}`)
fs.copyFileSync(`${OUT}/highlights.wasm`, `${SITE}/highlights.wasm`)
// The same highlights.json as the current app's, from the same posts.
fs.writeFileSync(`${SITE}/highlights.json`, JSON.stringify(highlights()))
checkColors(fs.readFileSync(`${SITE}/reader.css`, 'utf8'), ['in', 'across', 'least', 'largest', 'hang'])
fs.writeFileSync(`${SITE}/theme.css`, themeCss())

// The service worker keeps every file but the PNGs, which only installing uses, under a version that changes when any of them does.
const files = fs.readdirSync(SITE).filter(f => f !== 'sw.js' && !f.endsWith('.png')).sort().map(f => f === 'index.html' ? '/' : `/${f}`)
const hash = createHash('sha256')
for (const path of files) hash.update(path).update(fs.readFileSync(`${SITE}${path === '/' ? '/index.html' : path}`))
fs.writeFileSync(`${SITE}/sw.js`, fs.readFileSync(`${SITE}/sw.js`, 'utf8').replace("'BUILD'", `'${hash.digest('hex').slice(0, 12)}'`).replace("['FILES']", JSON.stringify(files)))

for (const f of fs.readdirSync(SITE)) fs.writeFileSync(`${SITE}/${f}.gz`, gzipSync(fs.readFileSync(`${SITE}/${f}`), { level: 9 }))
await WebAssembly.compile(fs.readFileSync(`${SITE}/highlights.wasm`))
console.log(`${SITE}: ${files.length} files kept offline`)
