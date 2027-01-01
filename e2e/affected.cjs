// Which browser suites a change can break, for `node e2e/all.cjs --changed` (e2e/all.cjs). It errs toward running more: a file
// it can't place runs everything. Each suite is { id, file, browser, app? }: server, page and fixture suites in Chromium by default,
// and each app's suites in apps/<app>/tests in Chromium and WebKit.
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '..')
const OWN = require('./suites.cjs')

// Not suites: screenshots, measurements, frame recordings, and Highlights' shared promises and upstream check.
const HELPERS = new Set(['shots', 'measure', 'frames', 'behavior', 'runtime_smoke', 'current'])

// Standalone suites that run in WebKit too.
const BOTH = ['page_trouble', 'bucket_transfer', 'local_media', 'media_transfer']

function all() {
  const out = OWN.flatMap(name => (BOTH.includes(name) ? ['chromium', 'webkit'] : ['chromium'])
    .map(browser => ({ id: `${name}${browser === 'webkit' ? '@webkit' : ''}`, file: `e2e/${name}.cjs`, browser })))
  for (const app of fs.readdirSync(path.join(ROOT, 'apps')).sort()) {
    const dir = path.join(ROOT, 'apps', app, 'tests')
    if (!fs.existsSync(dir)) continue
    for (const f of fs.readdirSync(dir).sort()) {
      const name = f.replace(/\.cjs$/, '')
      if (!f.endsWith('.cjs') || HELPERS.has(name)) continue
      for (const browser of ['chromium', 'webkit']) out.push({ id: `${app}/${name}${browser === 'webkit' ? '@webkit' : ''}`, file: `apps/${app}/tests/${f}`, browser, app })
    }
  }
  return out
}

// Suites in suites.cjs that belong to an app but don't start with its name.
const ALSO = { traffic: ['highway'], openspaces: ['mcp_openspaces'] }
// The folder an app's page is in, when that isn't its name.
const FOLDER = { distributeddiscussion: 'discuss', lists: 'list' }

// Nothing a browser sees.
const NOTHING = [/\.md$/, /^tools\/ship\.mjs$/, /^highlights\/posts\//, /(^|\/)\.DS_Store$/, /^migrations\/.*\.md$/]
// Every blood-web page, and what watches over them all (e2e/page_trouble.cjs).
const PREVIEWS = [/^web\/blood-web\//, /^web\/trouble\.js$/, /^vendor\/blood-web\//, /^tools\/(blood_web|previews|main_page)\.mjs$/, /^e2e\/next\.cjs$/]

// Where a shared page file in web/ can be named from: apps' pages and builds, web's own files and folders, and the tools.
function searched() {
  const out = [], walk = dir => {
    if (!fs.existsSync(path.join(ROOT, dir))) return
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const f = `${dir}/${e.name}`
      if (e.isDirectory()) { if (f !== 'web/dist' && e.name !== 'node_modules') walk(f) }
      else if (/\.(js|mjs|cjs|html|css|json|blood)$/.test(e.name)) out.push(f)
    }
  }
  for (const a of fs.readdirSync(path.join(ROOT, 'apps'))) { walk(`apps/${a}/public`); walk(`apps/${a}/client`); if (fs.existsSync(path.join(ROOT, `apps/${a}/build.mjs`))) out.push(`apps/${a}/build.mjs`) }
  walk('web')
  walk('tools')
  return out
}
let texts = null
/** The files that name `file` (a path in web/): by its name, or as `{{>name}}` for a part of a page in web/parts. A
 *  stylesheet only loads other stylesheets, so what it says of anything else is a comment. */
function namers(file) {
  texts ??= searched().map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')])
  const name = path.basename(file), part = /^web\/parts\//.test(file) && `{{>${name.replace(/\.html$/, '')}}}`
  const at = new RegExp(`(^|[^\\w.-])${name.replace(/[.]/g, '\\.')}($|[^\\w-])`)
  return texts.filter(([f, text]) => f !== file && (!f.endsWith('.css') || file.endsWith('.css')) && (at.test(text) || (part && text.includes(part)))).map(([f]) => f)
}
// The apps of the pages in web/ that aren't blood-web ones, when that isn't their name.
const PAGE = { front: 'home', highway: 'traffic' }

/** The suites `files` (paths from the repository's root) can affect, and why each file chose what it did. */
function affected(files, suites = all()) {
  const picked = new Set(), why = []
  const take = (f, list, said) => { for (const s of list) picked.add(s); why.push(`${f}: ${said}`) }
  const everything = f => take(f, suites, 'everything')
  const everyPage = suites.filter(s => s.app || s.id.startsWith('page_trouble'))
  // An app's own files: its folder in web/apps, server, rules package (dance or dance_ui) or suites by name, and its
  // blood-web suites too. Null for none of those.
  function appOf(f) {
    let m
    const stem = (m = /^server\/([a-z]+)/.exec(f) ?? /^web\/apps\/([a-z]+)\//.exec(f) ?? /^([a-z]+)(?:_[a-z]+)?\/[^/]+\.blood$/.exec(f)) && m[1]
    if (!stem) return null
    const app = FOLDER[stem] ?? stem
    const base = app.replace(/s$/, '')
    const own = suites.filter(s => !s.app && (s.id === stem || s.id.startsWith(base) || (ALSO[base] ?? []).includes(s.id)))
    const next = suites.filter(s => s.app === app || s.app === base)
    return own.length || next.length ? { app, suites: [...own, ...next] } : null
  }
  // A shared page file: the apps whose pages name it, or name a shared file that does, and so on. Null when something it
  // reaches can't be placed, or nothing names it.
  function sharedBy(f) {
    const list = new Set(), apps = new Set(), seen = new Set([f]), todo = [f]
    while (todo.length) {
      for (const by of namers(todo.pop())) {
        if (seen.has(by)) continue
        seen.add(by)
        let m
        if ((m = /^apps\/([^/]+)\//.exec(by))) { apps.add(m[1]); for (const s of suites) if (s.app === m[1]) list.add(s) }
        else if (PREVIEWS.some(r => r.test(by))) { apps.add('every blood-web app'); for (const s of everyPage) list.add(s) }
        else if ((m = /^web\/([a-z]+)\.html$/.exec(by)) && appOf(`web/apps/${PAGE[m[1]] ?? m[1]}/`)) { const o = appOf(`web/apps/${PAGE[m[1]] ?? m[1]}/`); apps.add(o.app); for (const s of o.suites) list.add(s) }
        else if (/^web\/([^/]+|parts\/[^/]+)$/.test(by)) todo.push(by)
        else if (appOf(by)) { const o = appOf(by); apps.add(o.app); for (const s of o.suites) list.add(s) }
        else return null
      }
    }
    return list.size ? { suites: [...list], apps: [...apps].sort() } : null
  }
  for (const f of files) {
    if (NOTHING.some(r => r.test(f))) { why.push(`${f}: nothing`); continue }
    if (PREVIEWS.some(r => r.test(f))) { take(f, everyPage, 'every blood-web app'); continue }
    let m
    if ((m = /^apps\/([^/]+)\//.exec(f))) { take(f, suites.filter(s => s.app === m[1]), `${m[1]}'s blood-web suites`); continue }
    if ((m = /^e2e\/([a-z_]+)\.cjs$/.exec(f)) && OWN.includes(m[1])) { take(f, suites.filter(s => s.id.replace(/@webkit$/, '') === m[1]), 'itself'); continue }
    const own = appOf(f)
    if (own) { take(f, own.suites, `${own.app}'s suites`); continue }
    const shared = /^web\/([^/]+|parts\/[^/]+)$/.test(f) && fs.existsSync(path.join(ROOT, f)) ? sharedBy(f) : null
    if (shared) { take(f, shared.suites, `shared by ${shared.apps.join(', ')}`); continue }
    everything(f)
  }
  return { suites: suites.filter(s => picked.has(s)), why }
}

module.exports = { all, affected, namers }
