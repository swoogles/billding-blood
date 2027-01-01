// What every blood-web app's build does (BLOOD_WEB_PLAN.md): its WASM, the runtime it's locked to, the menu every app shares,
// the colors, and a service worker that keeps the release whole. Each app's build.mjs says only what's its own.
import fs from 'node:fs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { checkColors, themeCss } from './theme.mjs'
import { withParts, shareInFor } from './parts.mjs'
import { MAIN, placeMain } from './main_page.mjs'
import { shineAt } from './highlights.mjs'

const blood = process.env.BLOOD ?? `${os.homedir()}/.blood/bin/blood`
// Full LTO needs LLD 23 or later, as build.sh says.
const brewLd = '/opt/homebrew/opt/lld/bin/wasm-ld'
const env = { ...process.env, ...(!process.env.BLOOD_WASM_LD && fs.existsSync(brewLd) ? { BLOOD_WASM_LD: brewLd } : {}) }
export const run = (...args) => execFileSync(blood, args, { env, stdio: 'inherit' })

/** Builds `entry` (a package's `bw_call`) into `wasm`. */
export const wasm = (entry, out) => run('build', entry, '-o', out, '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '--release', '--opt', 'z', '--lto', 'full')

/**
 * Fills `site` with the app's `public` files, the runtime, the shared menu and colors, its icons from `web/apps/<icons>`, and `module`
 * as `<name>.wasm`. `css` is its stylesheet and `own` that sheet's variables that aren't colors. The shared worker keeps its caches
 * under `cache`, and the last good answer from each of the API paths in `kept` (web/blood-web/sw.js). An address with one of `doors`
 * in its query is opened by the server, not the kept page.
 */
export function site({ name, site, publicDir, module, icons, css, own = [], cache = name, kept = [], queued = [], doors = [] }) {
  fs.rmSync(site, { recursive: true, force: true })
  fs.mkdirSync(site, { recursive: true })
  for (const f of fs.readdirSync(publicDir)) fs.copyFileSync(`${publicDir}/${f}`, `${site}/${f}`)
  for (const f of ['blood-boot.js', 'blood-core.js', 'blood-net.js', 'blood-motion.js', 'blood-host.js']) fs.copyFileSync(`vendor/blood-web/${f}`, `${site}/${f}`)
  // The menu every app shares.
  // blood-core imports blood-net.js (fetches, timers, routes) when the island first asks, and nothing catches that import failing: a
  // page that leaves meanwhile, as web/bar.js sends a stranger to ask, is a page error in Safari. Every island uses it, so blood-boot
  // loads it beside the WASM, where a failure is caught. An island that springs says data-bw-feat="net,motion" itself, and one that
  // uses blood-host.js's browser hooks (focus, scroll, title, storage, …) says data-bw-feat="net,host".
  // What goes wrong in the page is reported, and an island that never draws opens again (web/trouble.js): first of the page's
  // scripts, from where its blood-boot.js is, so it's listening before anything else can fail.
  const page = withParts(fs.readFileSync(`${publicDir}/index.html`, 'utf8'))
  const [, dir] = /["']([^"']*)blood-boot\.js["']/.exec(page) ?? []
  if (dir === undefined) throw Error(`${publicDir}/index.html doesn't load blood-boot.js`)
  fs.writeFileSync(`${site}/index.html`, page.replace(/(data-bw-island="[^"]*")(?![^>]*data-bw-feat)/g, '$1 data-bw-feat="net"')
    .replace('</head>', `<script type="module" src="${dir}trouble.js"></script>\n</head>`))
  for (const f of ['menu.js', 'bar.js', 'home.js', 'outbox.js', 'menu.css', 'trouble.js']) fs.copyFileSync(`web/${f}`, `${site}/${f}`)
  shineAt(`${site}/shine.js`)
  fs.copyFileSync('web/blood-web/start.js', `${site}/start.js`)
  if (fs.readFileSync(`${site}/index.html`, 'utf8').includes('bar.css"')) {
    fs.copyFileSync('web/blood-web/bar.css', `${site}/bar.css`)
  }
  // Pushes and the share sheet's files are answered by every worker the same way (web/parts), whatever the app.
  const said = JSON.parse(fs.readFileSync(`web/apps/${icons}/app.json`, 'utf8'))
  fs.writeFileSync(`${site}/sw.js`, fs.readFileSync('web/parts/push.js', 'utf8') + shareInFor(said, icons) + fs.readFileSync('web/blood-web/sw.js', 'utf8').replace("'NAME'", JSON.stringify(cache)).replace("['KEPT']", JSON.stringify(kept)).replace("['QUEUED']", JSON.stringify(queued)).replace("['DOORS']", JSON.stringify(doors)))
  for (const f of ['icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) fs.copyFileSync(`web/apps/${icons}/${f}`, `${site}/${f}`)
  fs.copyFileSync(module, `${site}/${name}.wasm`)
  checkColors(fs.readFileSync(`${site}/${css}`, 'utf8'), own)
  fs.writeFileSync(`${site}/theme.css`, themeCss())
}

/** Seals the release in `site`: the worker's list of files and the version they make, then the gzipped copies. Returns how many are kept. */
export function seal(site, prefix = '') {
  // Every file but the PNGs, which only installing uses, under a version that changes when any of them does.
  // At the top of a site the page is `/`; in a folder, the server only knows it by its name.
  const names = fs.readdirSync(site).filter(f => f !== 'sw.js' && !f.endsWith('.png') && !f.endsWith('.gz')).sort()
  const worker = fs.readFileSync(`${site}/sw.js`, 'utf8')
  const sealed = (page, from) => {
    const files = names.map(f => f === 'index.html' ? page : `${prefix}/${f}`)
    const hash = createHash('sha256')
    names.forEach((f, i) => hash.update(files[i]).update(fs.readFileSync(`${site}/${f}`)))
    return worker.replace("'BUILD'", `'${hash.digest('hex').slice(0, 12)}'`).replace("['FILES']", JSON.stringify(files)).replace("['FROM']", JSON.stringify(from))
  }
  fs.writeFileSync(`${site}/sw.js`, sealed(prefix ? `${prefix}/index.html` : '/', []))
  // In a folder, the same release as the app's main page too (tools/main_page.mjs): the page at `/`, with its worker there, and the
  // folder's own address for it sent there.
  if (prefix) fs.writeFileSync(`${site}/main-sw.js`, sealed('/', [`${prefix}/`, `${prefix}/index.html`]))
  for (const f of fs.readdirSync(site)) if (!f.endsWith('.gz')) fs.writeFileSync(`${site}/${f}.gz`, gzipSync(fs.readFileSync(`${site}/${f}`), { level: 9 }))
  return names.length
}

/**
 * Builds app `app`'s page (BLOOD_WEB_PLAN.md): `apps/<app>/client`'s `bw_call` as `<app>.wasm`, its `public` files, the shared pieces,
 * sealed for `/next/`. Then `out/<app>-preview/dist` is web/dist with it at `<app>/next`, and at `/` as production has it
 * (tools/main_page.mjs), a WEB_DIR for the server. `web` is its folder under web/apps when that isn't `app`. Run ./build.sh first
 * (PREVIEWS=0 is enough). Returns the dist folder.
 */
export async function next({ app, web = app, name, css, own = [], kept = [], queued = [], doors = [], extra = () => {} }) {
  const OUT = `out/${app}-preview`, SITE = `${OUT}/site`, DIST = `${OUT}/dist`, HERE = `apps/${app}`
  if (!fs.existsSync(`web/dist/${web}/app.webmanifest`)) throw Error(`web/dist has no ${web} folder: run ./build.sh first`)
  fs.mkdirSync(OUT, { recursive: true })
  wasm(`${app}.client.bw_call`, `${OUT}/${app}.wasm`)
  site({ name: app, site: SITE, publicDir: `${HERE}/public`, module: `${OUT}/${app}.wasm`, icons: web, css, own, cache: `${app}-next`, kept, queued, doors })
  extra(SITE)
  const kept_files = seal(SITE, '/next')
  await WebAssembly.compile(fs.readFileSync(`${SITE}/${app}.wasm`))
  // For production (tools/previews.mjs): straight into web/dist.
  const into = process.env.BLOOD_WEB_INTO
  if (into) {
    fs.cpSync(SITE, `${into}/${web}/next`, { recursive: true })
    console.log(`${SITE}: ${kept_files} files kept offline, at ${into}/${web}/next`)
    return into
  }
  fs.rmSync(DIST, { recursive: true, force: true })
  fs.cpSync('web/dist', DIST, { recursive: true })
  fs.cpSync(SITE, `${DIST}/${web}/next`, { recursive: true })
  // As production has it, whether or not web/dist was built with it there.
  if (MAIN.includes(app)) placeMain(DIST, app)
  console.log(`${SITE}: ${kept_files} files kept offline; WEB_DIR=${DIST}`)
  return DIST
}
