import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import suites from '../e2e/suites.cjs'
import { APPS, BLOOD_WEB, folderOf } from './main_page.mjs'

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

// Every app the server knows has a folder in web/apps, and a page: Home is an HTML page, tested by `home`; Physics runs its own
// renderer, tested by `physics`. Every other one has a blood-web page in `blood_web` (folders, apps/<app>), with its own suites in
// apps/<app>/tests; Traffic's front page is the 3D highway besides, tested by `highway`. `ported` (folders) is the apps whose client
// is in workspace.blood's members, whose page the build just made (U3: until an app is ported its page is absent).
export function checkApps(server, pages, tests, ported, blood_web) {
  unique('server/apps.blood', [...server, 'home'])
  same('web/apps', pages, [...server, 'home'])
  unique('apps/*/build.mjs folders', ported)
  const registered = unique('e2e/suites.cjs', tests)
  const own = { home: 'home', physics: 'physics' }
  for (const app of pages) {
    if (Object.hasOwn(own, app)) {
      if (!registered.has(own[app])) throw Error(`e2e/suites.cjs: missing ${own[app]} for ${app}`)
    } else if (!blood_web.includes(app)) throw Error(`apps/: no page for ${app}`)
  }
  for (const app of ported) if (!pages.includes(app)) throw Error(`web/apps: no folder for ${app}'s page`)
  if (pages.includes('traffic') && !registered.has('highway')) throw Error('e2e/suites.cjs: missing highway for traffic')
}

export function siteApps() {
  const server = JSON.parse(execFileSync('out/billding', ['apps'], { encoding: 'utf8' }))
  const pages = fs.readdirSync('web/apps', { withFileTypes: true }).filter(f => f.isDirectory()).map(f => f.name)
  for (const app of APPS) if (!fs.readdirSync(`apps/${app}/tests`).some(f => f.endsWith('.cjs'))) throw Error(`apps/${app}/tests: no suites`)
  checkApps(server, pages, suites, APPS.map(folderOf), BLOOD_WEB.map(folderOf))
  for (const suite of suites) if (!fs.existsSync(`e2e/${suite}.cjs`)) throw Error(`Missing e2e/${suite}.cjs`)
  for (const app of pages) if (!fs.existsSync(`web/apps/${app}/app.json`)) throw Error(`Missing web/apps/${app}/app.json`)
  return pages
}
