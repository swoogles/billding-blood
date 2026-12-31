// Puts together web/dist: the files every app shares, and a folder for each app in web/apps with its
// page, manifest and service worker, all made from the same templates. The server looks in an app's
// folder first, so /icon.svg or /sw.js is that app's own.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { highlights, shone } from './highlights.mjs'
import { siteApps } from './apps.mjs'
import { checkColors, colors, themeCss, tones } from './theme.mjs'
import { withParts } from './parts.mjs'

const apps = siteApps()
const dist = 'web/dist'
fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })
for (const f of fs.readdirSync('web')) if (/\.(js|css)$/.test(f) && f !== 'sw.js') fs.copyFileSync(`web/${f}`, `${dist}/${f}`)
// The apps whose blood-web version tools/previews.mjs puts at /next/, for the bar's way there (unless PREVIEWS=0 leaves them out).
const next = process.env.PREVIEWS === '0' ? [] : fs.readdirSync('apps').filter(a => fs.existsSync(`apps/${a}/build.mjs`))
  .map(a => /web: '([a-z]+)'/.exec(fs.readFileSync(`apps/${a}/build.mjs`, 'utf8'))?.[1] ?? a)
fs.writeFileSync(`${dist}/bar.js`, fs.readFileSync(`${dist}/bar.js`, 'utf8').replace('const NEXT = []', `const NEXT = ${JSON.stringify(next)}`))
// What the drop in the bar says and opens, for each highlight the code shines.
fs.writeFileSync(`${dist}/shine.js`, fs.readFileSync(`${dist}/shine.js`, 'utf8').replace('const SHONE = {}', `const SHONE = ${JSON.stringify(shone())}`))
for (const f of fs.readdirSync('web/vendor')) if (/\.(js|wgsl)$/.test(f)) fs.copyFileSync(`web/vendor/${f}`, `${dist}/${f}`)
fs.cpSync('web/plays', `${dist}/plays`, { recursive: true })
// The server draws with these, for the display.
fs.cpSync('web/fonts', `${dist}/fonts`, { recursive: true })
fs.copyFileSync('out/client.wasm', `${dist}/surface.wasm`)

// The colors, from the one place they're written.
checkColors(fs.readdirSync('web').filter(f => f.endsWith('.css')).map(f => fs.readFileSync(`web/${f}`, 'utf8')).join())
fs.writeFileSync(`${dist}/theme.css`, themeCss())
// An app's own color, from what it asks for in `begin`, for the browser's bar.
const own = app => { const m = /accent: '(\w+)'/.exec(fs.readFileSync(`web/apps/${app}/app.js`, 'utf8')); return tones.find(t => t.name === m?.[1])?.accent }

// Every app's icon under its own name, for the bar that every app has.
for (const app of apps) fs.copyFileSync(`web/apps/${app}/icon.svg`, `${dist}/icon-${app}.svg`)

const list = dir => fs.readdirSync(`${dist}/${dir}`, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name).sort()
const shared = list('.').map(f => [`/${f}`, `${dist}/${f}`])
const html = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const json = s => JSON.stringify(s).slice(1, -1)

for (const app of apps) {
  const from = `web/apps/${app}`, to = `${dist}/${app}`
  const about = { ...colors, app, ...(own(app) ? { purple: own(app) } : {}), ...JSON.parse(fs.readFileSync(`${from}/app.json`, 'utf8')) }
  const whole = file => withParts(fs.readFileSync(`web/${file}`, 'utf8'))
  const fill = (file, escape) => whole(file).replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (typeof about[k] !== 'string') throw Error(`${from}/app.json has no ${k}`)
    return escape(about[k])
  })
  fs.mkdirSync(to)
  if (app === 'physics') fs.copyFileSync('out/physics.wasm', `${to}/physics.wasm`)
  if (app === 'traffic') fs.copyFileSync('out/highway.wasm', `${to}/highway.wasm`)
  if (app === 'hali') fs.copyFileSync('out/reel.wasm', `${to}/reel.wasm`)
  for (const f of fs.readdirSync(from)) if (f !== 'app.json') fs.copyFileSync(`${from}/${f}`, `${to}/${f}`)
  // Its reports say which version they're from: the last commit to touch it, with a + for later changes.
  const reports = { physics: ['app.js', 'physics', 'web/apps/physics', 'web/physics.html'], traffic: ['highway.js', 'highway', 'traffic', 'web/apps/traffic'] }[app]
  if (reports) {
    const [name, ...paths] = reports, git = (...args) => execFileSync('git', [...args, '--', ...paths], { encoding: 'utf8' }).trim()
    const file = `${to}/${name}`, release = git('log', '-1', '--format=%h') + (git('status', '--porcelain') ? '+' : '')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('APP-RELEASE', release))
  }
  if (app === 'highlights') fs.writeFileSync(`${to}/highlights.json`, JSON.stringify(highlights()))
  for (const f of ['app.js', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) {
    if (!fs.existsSync(`${to}/${f}`)) throw Error(`${from} has no ${f}`)
  }
  fs.writeFileSync(`${to}/index.html`, fill(about.page ?? 'page.html', html))
  // An app that takes links from the share sheet (`"share": true`): they arrive in its address, as `?url=&text=&title=`.
  // One that takes photos and videos (`"share": "files"`): its service worker keeps them, and opens it at `?shared=1`.
  // An installed app learns of a new share target only when it's installed again.
  const manifest = JSON.parse(fill('app.webmanifest', json))
  if (about.share === 'files') manifest.share_target = { action: '/share-in', method: 'POST', enctype: 'multipart/form-data', params: { files: [{ name: 'media', accept: ['image/*', 'video/*'] }] } }
  else if (about.share) manifest.share_target = { action: '/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } }
  fs.writeFileSync(`${to}/app.webmanifest`, JSON.stringify(manifest, null, 2) + '\n')
  // The service worker's list of files, and a version that changes when any of them does.
  // An app that isn't drawn by the Blood module names the few shared files it uses.
  for (const f of about.files ?? []) if (!shared.some(([path]) => path === `/${f}`)) throw Error(`${from}/app.json names ${f}, which isn't there`)
  const files = [
    ...shared.filter(([path]) => !about.files || path.startsWith('/icon-') || about.files.includes(path.slice(1))),
    ...list(app).filter(f => !f.endsWith('.png')).map(f => [f === 'index.html' ? '/' : `/${f}`, `${to}/${f}`]),
    ...about.offline.flatMap(dir => list(dir).map(f => [`/${dir}/${f}`, `${dist}/${dir}/${f}`])),
  ]
  const hash = createHash('sha256')
  for (const [path, file] of files) hash.update(path).update(fs.readFileSync(file))
  fs.writeFileSync(`${to}/sw.js`, fs.readFileSync('web/parts/push.js', 'utf8') + fs.readFileSync('web/parts/share-in.js', 'utf8') + fs.readFileSync('web/sw.js', 'utf8')
    .replace("'BUILD'", `'${hash.digest('hex').slice(0, 12)}'`).replace("['FILES']", JSON.stringify(files.map(([path]) => path))))
}
