// Which browser suites a change can break, for `node e2e/all.cjs --changed` (e2e/all.cjs). It errs toward running more: a file
// it can't place runs everything. Each suite is { id, file, browser, app? }: the canvas suites in suites.cjs in Chromium, and each
// blood-web app's suites in apps/<app>/tests in Chromium and WebKit.
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '..')
const CANVAS = require('./suites.cjs')

// Not suites: screenshots, measurements, frame recordings, and Highlights' shared promises and upstream check.
const HELPERS = new Set(['shots', 'measure', 'frames', 'behavior', 'runtime_smoke', 'current'])

// Canvas suites that run in WebKit too: making an app's new page its main app has to work in Safari (tools/switched.mjs).
const BOTH = ['switch']

function all() {
  const out = CANVAS.flatMap(name => (BOTH.includes(name) ? ['chromium', 'webkit'] : ['chromium'])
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

// Canvas suites that belong to an app but don't start with its name.
const ALSO = { list: ['cart_flight', 'display'], dance: CANVAS.filter(s => s.startsWith('stage')), traffic: ['highway'], openspaces: ['mcp_openspaces'] }
// The folder an app's canvas page is in, when that isn't its name.
const FOLDER = { distributeddiscussion: 'discuss', lists: 'list' }

// Nothing a browser sees.
const NOTHING = [/\.md$/, /^tools\/ship\.mjs$/, /^highlights\/posts\//, /(^|\/)\.DS_Store$/, /^migrations\/.*\.md$/]
// Every blood-web page, and nothing else. tools/switched.mjs isn't one: which app's main page is which reaches the canvas suites that
// visit those apps too, so it runs everything.
const PREVIEWS = [/^web\/blood-web\//, /^vendor\/blood-web\//, /^tools\/(blood_web|previews)\.mjs$/, /^e2e\/next\.cjs$/]

/** The suites `files` (paths from the repository's root) can affect, and why each file chose what it did. */
function affected(files, suites = all()) {
  const picked = new Set(), why = []
  const take = (f, list, said) => { for (const s of list) picked.add(s); why.push(`${f}: ${said}`) }
  const everything = f => take(f, suites, 'everything')
  for (const f of files) {
    if (NOTHING.some(r => r.test(f))) { why.push(`${f}: nothing`); continue }
    if (PREVIEWS.some(r => r.test(f))) { take(f, suites.filter(s => s.app || s.id.startsWith('switch') || s.id === 'versions'), 'every blood-web app, and switching'); continue }
    let m
    if ((m = /^apps\/([^/]+)\//.exec(f))) { take(f, suites.filter(s => s.app === m[1]), `${m[1]}'s blood-web suites`); continue }
    if ((m = /^e2e\/([a-z_]+)\.cjs$/.exec(f)) && CANVAS.includes(m[1])) { take(f, suites.filter(s => s.id.replace(/@webkit$/, '') === m[1]), 'itself'); continue }
    // An app's own files: its canvas page, server, rules package or canvas suites by name, and its blood-web suites too.
    const stem = (m = /^(?:client|server)\/([a-z]+)/.exec(f) ?? /^web\/apps\/([a-z]+)\//.exec(f) ?? /^([a-z]+)\/[^/]+\.blood$/.exec(f)) && m[1]
    if (stem) {
      const app = FOLDER[stem] ?? stem
      const base = app.replace(/s$/, '')
      const canvas = suites.filter(s => !s.app && (s.id === stem || s.id.startsWith(base) || (ALSO[base] ?? []).includes(s.id)))
      const next = suites.filter(s => s.app === app || s.app === base)
      if (canvas.length || next.length) { take(f, [...canvas, ...next], `${app}'s suites`); continue }
    }
    everything(f)
  }
  return { suites: suites.filter(s => picked.has(s)), why }
}

module.exports = { all, affected }
