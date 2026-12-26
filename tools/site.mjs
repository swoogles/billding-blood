// Puts together web/dist: the files every app shares, and a folder for each app in web/apps with its
// page, manifest and service worker, all made from the same templates. The server looks in an app's
// folder first, so /icon.svg or /sw.js is that app's own.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { highlights } from './highlights.mjs'

const dist = 'web/dist'
fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })
for (const f of fs.readdirSync('web')) if (/\.(js|css)$/.test(f) && f !== 'sw.js') fs.copyFileSync(`web/${f}`, `${dist}/${f}`)
for (const f of fs.readdirSync('web/vendor')) if (/\.(js|wgsl)$/.test(f)) fs.copyFileSync(`web/vendor/${f}`, `${dist}/${f}`)
fs.cpSync('web/plays', `${dist}/plays`, { recursive: true })
// The server draws with these, for the display.
fs.cpSync('web/fonts', `${dist}/fonts`, { recursive: true })
fs.copyFileSync('out/client.wasm', `${dist}/surface.wasm`)

// The colors, from the one place they're written.
const colors = Object.fromEntries([...fs.readFileSync('kit/theme.blood', 'utf8').matchAll(/^pub const (\w+): u32 = 0x(\w{6})$/gm)].map(([, name, rgb]) => [name.toLowerCase(), `#${rgb.toLowerCase()}`]))
const used = [...fs.readdirSync('web').filter(f => f.endsWith('.css')).map(f => fs.readFileSync(`web/${f}`, 'utf8')).join().matchAll(/var\(--(\w+)\)/g)]
for (const [, name] of used) if (!colors[name]) throw Error(`kit/theme.blood has no color for --${name}`)
// Each app's own color and paper, as kit.TONES has them, for the page an app asks for one with `accent` in `begin`.
const tones = [...fs.readFileSync('kit/theme.blood', 'utf8').matchAll(/Tone \{ name: "(\w+)", accent: (\w+), paper: (\w+), pop_paper: (\w+) \}/g)]
  .map(([, name, accent, paper, pop]) => ({ name, accent: colors[accent.toLowerCase()], paper: colors[paper.toLowerCase()], pop: colors[pop.toLowerCase()] }))
if (!tones.length || tones.some(t => !t.accent || !t.paper || !t.pop)) throw Error('kit/theme.blood: a Tone names a color it has no const for')
// A wash of the color over its paper, as kit.mixed makes it with kit.WASH.
const wash = Number(/^pub const WASH: f32 = ([\d.]+)$/m.exec(fs.readFileSync('kit/theme.blood', 'utf8'))[1])
const mixed = (a, b) => '#' + [1, 3, 5].map(i => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * wash).toString(16).padStart(2, '0') }).join('')
fs.writeFileSync(`${dist}/theme.css`, `:root { ${Object.entries(colors).map(([k, v]) => `--${k}: ${v}`).join('; ')} }\n` +
  tones.map(t => `:root[data-accent=${t.name}] { --purple: ${t.accent}; --paper: ${t.paper}; --tint: ${mixed(t.paper, t.accent)} }\n:root[data-theme=pop][data-accent=${t.name}] { --purple: ${t.accent}; --paper: ${t.pop} }\n`).join(''))
// An app's own color, from what it asks for in `begin`, for the browser's bar.
const own = app => { const m = /accent: '(\w+)'/.exec(fs.readFileSync(`web/apps/${app}/app.js`, 'utf8')); return tones.find(t => t.name === m?.[1])?.accent }

// Not what Finder leaves behind.
const apps = fs.readdirSync('web/apps', { withFileTypes: true }).filter(f => f.isDirectory()).map(f => f.name)
// Every app's icon under its own name, for the bar that every app has.
for (const app of apps) fs.copyFileSync(`web/apps/${app}/icon.svg`, `${dist}/icon-${app}.svg`)

const list = dir => fs.readdirSync(`${dist}/${dir}`, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name).sort()
const shared = list('.').map(f => [`/${f}`, `${dist}/${f}`])
const html = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const json = s => JSON.stringify(s).slice(1, -1)

for (const app of apps) {
  const from = `web/apps/${app}`, to = `${dist}/${app}`
  const about = { ...colors, ...(own(app) ? { purple: own(app) } : {}), ...JSON.parse(fs.readFileSync(`${from}/app.json`, 'utf8')) }
  const whole = file => fs.readFileSync(`web/${file}`, 'utf8').replace(/\{\{>(\w+)\}\}\n/g, (_, part) => fs.readFileSync(`web/parts/${part}.html`, 'utf8'))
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
  const manifest = JSON.parse(fill('app.webmanifest', json))
  if (about.share) manifest.share_target = { action: '/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } }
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
  fs.writeFileSync(`${to}/sw.js`, fs.readFileSync('web/sw.js', 'utf8')
    .replace("'BUILD'", `'${hash.digest('hex').slice(0, 12)}'`).replace("['FILES']", JSON.stringify(files.map(([path]) => path))))
}
