// Which browser suites a change can break, for `node e2e/all.cjs --changed` (e2e/all.cjs). It errs toward running more: a file
// it can't place runs everything. Each suite is { id, file, browser, app? }: the suites in suites.cjs (the server's, and the pages that
// aren't an app's blood-web one) in Chromium, and each app's suites in apps/<app>/tests in Chromium and WebKit.
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '..')
const OWN = require('./suites.cjs')
const { portedApps } = require('../tools/members.cjs')

// Not suites: screenshots, measurements, frame recordings, and Highlights' shared promises and upstream check.
const HELPERS = new Set(['shots', 'measure', 'frames', 'behavior', 'runtime_smoke', 'current'])

// Suites in suites.cjs that run in WebKit too.
const BOTH = ['page_trouble']

function all() {
  const ported = new Set(portedApps())
  const out = OWN.flatMap(name => {
    // U3 partial build: U21 removes. A suite that opens apps' pages runs only once every app it needs is ported (suites.cjs REQUIRES).
    const need = OWN.REQUIRES?.[name] ?? []
    if (need.some(app => !ported.has(app))) return []
    return (BOTH.includes(name) ? ['chromium', 'webkit'] : ['chromium'])
      .map(browser => ({ id: `${name}${browser === 'webkit' ? '@webkit' : ''}`, file: `e2e/${name}.cjs`, browser }))
  })
  // U3 partial build: U21 removes. Only the apps whose client is a workspace member have a built page to test.
  for (const app of portedApps()) {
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

/** The suites `files` (paths from the repository's root) can affect, and why each file chose what it did. */
function affected(files, suites = all()) {
  const picked = new Set(), why = []
  const take = (f, list, said) => { for (const s of list) picked.add(s); why.push(`${f}: ${said}`) }
  const everything = f => take(f, suites, 'everything')
  for (const f of files) {
    if (NOTHING.some(r => r.test(f))) { why.push(`${f}: nothing`); continue }
    if (PREVIEWS.some(r => r.test(f))) { take(f, suites.filter(s => s.app || s.id.startsWith('page_trouble')), 'every blood-web app'); continue }
    let m
    if ((m = /^apps\/([^/]+)\//.exec(f))) { take(f, suites.filter(s => s.app === m[1]), `${m[1]}'s blood-web suites`); continue }
    if ((m = /^e2e\/([a-z_]+)\.cjs$/.exec(f)) && OWN.includes(m[1])) { take(f, suites.filter(s => s.id.replace(/@webkit$/, '') === m[1]), 'itself'); continue }
    // An app's own files: its folder in web/apps, server, rules package or suites by name, and its blood-web suites too.
    const stem = (m = /^server\/([a-z]+)/.exec(f) ?? /^web\/apps\/([a-z]+)\//.exec(f) ?? /^([a-z]+)\/[^/]+\.blood$/.exec(f)) && m[1]
    if (stem) {
      const app = FOLDER[stem] ?? stem
      const base = app.replace(/s$/, '')
      const own = suites.filter(s => !s.app && (s.id === stem || s.id.startsWith(base) || (ALSO[base] ?? []).includes(s.id)))
      const next = suites.filter(s => s.app === app || s.app === base)
      if (own.length || next.length) { take(f, [...own, ...next], `${app}'s suites`); continue }
    }
    everything(f)
  }
  return { suites: suites.filter(s => picked.has(s)), why }
}

module.exports = { all, affected }
