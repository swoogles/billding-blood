// Puts together web/dist: the files every app shares, and a folder for each app in web/apps with its icons and manifest. Home, Physics
// and Traffic's highway get their page and service worker here too, made from the same templates; every other app's page is its
// blood-web one, which tools/previews.mjs adds (tools/main_page.mjs). The server looks in an app's folder first, so /icon.svg or
// /sw.js is that app's own.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { highlights, shineAt } from './highlights.mjs'
import { siteApps } from './apps.mjs'
import { checkColors, colors, themeCss, tones } from './theme.mjs'
import { withParts } from './parts.mjs'
import { APPS, BLOOD_WEB, folderOf } from './main_page.mjs'

const apps = siteApps()
const dist = 'web/dist'
fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })
for (const f of fs.readdirSync('web')) if (/\.(js|css)$/.test(f) && f !== 'sw.js') fs.copyFileSync(`web/${f}`, `${dist}/${f}`)
shineAt(`${dist}/shine.js`)
// The server draws with these, for the display.
fs.cpSync('web/fonts', `${dist}/fonts`, { recursive: true })

// The colors, from the one place they're written.
checkColors(fs.readdirSync('web').filter(f => f.endsWith('.css')).map(f => fs.readFileSync(`web/${f}`, 'utf8')).join())
fs.writeFileSync(`${dist}/theme.css`, themeCss())
// An app's own color, from its app.json's `accent`, for the browser's bar.
const own = about => tones.find(t => t.name === about.accent)?.accent
// The folders whose page is a blood-web one at / (tools/main_page.mjs): only their icons and manifest are made here. `ported` is the
// subset whose client is ported; tools/previews.mjs puts their island at /. // U3 partial build: U21 removes the `ported`/placeholder split.
const blood_web = BLOOD_WEB.filter(a => a !== 'traffic').map(folderOf)
const ported = APPS.map(folderOf)

// Every app's icon under its own name, for the bar that every app has.
for (const app of apps) fs.copyFileSync(`web/apps/${app}/icon.svg`, `${dist}/icon-${app}.svg`)

const list = dir => fs.readdirSync(`${dist}/${dir}`, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name).sort()
const shared = list('.').map(f => [`/${f}`, `${dist}/${f}`])
const html = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const json = s => JSON.stringify(s).slice(1, -1)

for (const app of apps) {
  const from = `web/apps/${app}`, to = `${dist}/${app}`
  const said = JSON.parse(fs.readFileSync(`${from}/app.json`, 'utf8'))
  const about = { ...colors, app, ...(own(said) ? { purple: own(said) } : {}), ...said }
  const whole = file => withParts(fs.readFileSync(`web/${file}`, 'utf8'))
  const fill = (file, escape) => whole(file).replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (typeof about[k] !== 'string') throw Error(`${from}/app.json has no ${k}`)
    return escape(about[k])
  })
  fs.mkdirSync(to)
  if (app === 'physics') fs.copyFileSync('out/physics.wasm', `${to}/physics.wasm`)
  if (app === 'traffic') fs.copyFileSync('out/highway.wasm', `${to}/highway.wasm`)
  const icons = ['icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']
  for (const f of fs.readdirSync(from)) if (f !== 'app.json' && (!blood_web.includes(app) || icons.includes(f))) fs.copyFileSync(`${from}/${f}`, `${to}/${f}`)
  // Its reports say which version they're from: the last commit to touch it, with a + for later changes.
  const reports = { physics: ['app.js', 'physics', 'web/apps/physics', 'web/physics.html'], traffic: ['highway.js', 'highway', 'traffic', 'web/apps/traffic'] }[app]
  if (reports) {
    const [name, ...paths] = reports, git = (...args) => execFileSync('git', [...args, '--', ...paths], { encoding: 'utf8' }).trim()
    const file = `${to}/${name}`, release = git('log', '-1', '--format=%h') + (git('status', '--porcelain') ? '+' : '')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('APP-RELEASE', release))
  }
  if (app === 'highlights') fs.writeFileSync(`${to}/highlights.json`, JSON.stringify(highlights()))
  for (const f of blood_web.includes(app) ? icons : ['app.js', ...icons]) if (!fs.existsSync(`${to}/${f}`)) throw Error(`${from} has no ${f}`)
  // An app that takes links from the share sheet (`"share": true`): they arrive in its address, as `?url=&text=&title=`.
  // One that takes photos and videos (`"share": "files"`): its service worker keeps them, and opens it at `?shared=1`.
  // An installed app learns of a new share target only when it's installed again.
  const manifest = JSON.parse(fill('app.webmanifest', json))
  if (about.share === 'files') manifest.share_target = { action: '/share-in', method: 'POST', enctype: 'multipart/form-data', params: { files: [{ name: 'media', accept: ['image/*', 'video/*'] }] } }
  else if (about.share) manifest.share_target = { action: '/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } }
  fs.writeFileSync(`${to}/app.webmanifest`, JSON.stringify(manifest, null, 2) + '\n')
  if (blood_web.includes(app)) {
    // U3 partial build: U21 removes this placeholder. An app whose client isn't ported yet has no island page (tools/previews.mjs
    // builds only `ported`), but the server needs /<app>/index.html to start (server/main.blood). A placeholder stands in until
    // its task ports it.
    if (!ported.includes(app)) fs.writeFileSync(`${to}/index.html`, `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${about.title}</title>
<p>${about.title} is moving to Blood.</p>
`)
    continue
  }
  fs.writeFileSync(`${to}/index.html`, fill(about.page, html))
  // The service worker's list of files, and a version that changes when any of them does.
  // It names the few shared files it uses.
  for (const f of about.files ?? []) if (!shared.some(([path]) => path === `/${f}`)) throw Error(`${from}/app.json names ${f}, which isn't there`)
  const files = [
    ...shared.filter(([path]) => path.startsWith('/icon-') || about.files.includes(path.slice(1))),
    ...list(app).filter(f => !f.endsWith('.png')).map(f => [f === 'index.html' ? '/' : `/${f}`, `${to}/${f}`]),
    ...about.offline.flatMap(dir => list(dir).map(f => [`/${dir}/${f}`, `${dist}/${dir}/${f}`])),
  ]
  const hash = createHash('sha256')
  for (const [path, file] of files) hash.update(path).update(fs.readFileSync(file))
  fs.writeFileSync(`${to}/sw.js`, fs.readFileSync('web/parts/push.js', 'utf8') + fs.readFileSync('web/parts/share-in.js', 'utf8') + fs.readFileSync('web/sw.js', 'utf8')
    .replace("'BUILD'", `'${hash.digest('hex').slice(0, 12)}'`).replace("['FILES']", JSON.stringify(files.map(([path]) => path))))
}
