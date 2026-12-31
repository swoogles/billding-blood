import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import suites from '../e2e/suites.cjs'
import { SWITCHED, folderOf } from './switched.mjs'

function unique(source, names) {
  const seen = new Set()
  for (const name of names) {
    if (seen.has(name)) throw Error(`${source}: duplicate ${name}`)
    seen.add(name)
  }
  return seen
}

function same(source, names, expected) {
  const found = unique(source, names)
  for (const name of expected) if (!found.has(name)) throw Error(`${source}: missing ${name}`)
  for (const name of found) if (!expected.includes(name)) throw Error(`${source}: unexpected ${name}`)
}

// Home is an HTML page. Physics runs its own renderer. Traffic also uses the shared client for small roads. An app in `switched`
// (folders whose new page is the main app, tools/switched.mjs) is tested by its own suites in apps/<app>/tests instead of a canvas one.
export function checkApps(server, pages, client, tests, switched = []) {
  unique('server/apps.blood', [...server, 'home'])
  same('web/apps', pages, [...server, 'home'])
  const dispatch = /match\s+m\.page\.app\s*\{([^}]*)\}/.exec(client)?.[1]
  if (!dispatch) throw Error('client/app.blood: cannot find the app dispatch')
  const cases = [...dispatch.matchAll(/"([^"]+)"\s*=>\s*\.(\w+)/g)]
  same('client/app.blood', cases.map(m => m[1]), server.filter(name => name !== 'physics'))
  unique('client/app.blood variants', cases.map(m => m[2]))
  const registered = unique('e2e/suites.cjs', tests)
  const aliases = { list: 'lists', distributeddiscussion: 'discuss' }
  for (const app of pages) {
    // Traffic's scenes are its blood-web page's (apps/traffic/tests); its own page is the highway, checked below.
    if (switched.includes(app) || app === 'traffic') continue
    const suite = Object.hasOwn(aliases, app) ? aliases[app] : app
    if (!registered.has(suite)) throw Error(`e2e/suites.cjs: missing ${suite} for ${app}`)
  }
  if (pages.includes('traffic') && !registered.has('highway')) throw Error('e2e/suites.cjs: missing highway for traffic')
}

// A page drawn by the shared client calls begin() on web/page.html, which carries its folder as data-app.
export function checkEntry(app, entry, about) {
  const dir = `web/apps/${app}`
  const call = /\bbegin\(\s*\{([^]*?)\}\s*\)/.exec(entry)
  if (!call) throw Error(`${dir}/app.js: expected begin({ ... })`)
  const named = /^\s*app:\s*['"]([^'"]+)['"]/.exec(call[1])?.[1]
  if (named !== undefined && named !== app) throw Error(`${dir}/app.js: begin names ${named}, not ${app}`)
  if (about.page && about.page !== 'page.html') throw Error(`${dir}/app.json: begin() needs page.html, not ${about.page}`)
}

export function siteApps() {
  const server = JSON.parse(execFileSync('out/billding', ['apps'], { encoding: 'utf8' }))
  const pages = fs.readdirSync('web/apps', { withFileTypes: true }).filter(f => f.isDirectory()).map(f => f.name)
  for (const app of SWITCHED) if (!fs.readdirSync(`apps/${app}/tests`).some(f => f.endsWith('.cjs'))) throw Error(`apps/${app}/tests: no suites for a switched app`)
  checkApps(server, pages, fs.readFileSync('client/app.blood', 'utf8'), suites, SWITCHED.map(folderOf))
  for (const suite of suites) if (!fs.existsSync(`e2e/${suite}.cjs`)) throw Error(`Missing e2e/${suite}.cjs`)
  for (const app of pages) {
    const dir = `web/apps/${app}`
    if (!fs.existsSync(`${dir}/app.json`)) throw Error(`Missing ${dir}/app.json`)
    if (app === 'home' || app === 'physics' || app === 'traffic') continue
    checkEntry(app, fs.readFileSync(`${dir}/app.js`, 'utf8'), JSON.parse(fs.readFileSync(`${dir}/app.json`, 'utf8')))
  }
  return pages
}
