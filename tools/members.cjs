// The apps being ported to blood-web `dev`, one at a time (BLOOD_WEB_UPGRADE.md): an app is one whose "apps/<app>/client"
// is a member of workspace.blood. The build and the tests read that list here, in one place, so they build and test only
// the apps whose client is in members. Other members aren't apps (apps/asked, the shared packages), so a member counts only
// when it ends in /client. // U3 partial build: U21 removes this file.
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')

// The members of workspace.blood. The file is Blood, but members is a flat list of string literals.
function members() {
  const text = fs.readFileSync(path.join(ROOT, 'workspace.blood'), 'utf8')
  const body = /members:\s*\[([\s\S]*?)\]/.exec(text)?.[1] ?? ''
  return [...body.matchAll(/"([^"]*)"/g)].map(m => m[1])
}

// The apps whose "apps/<app>/client" is a member, sorted by name. Empty until each app's task ports it.
function portedApps() {
  return members()
    .filter(name => name.startsWith('apps/') && name.endsWith('/client'))
    .map(name => name.slice('apps/'.length, -'/client'.length))
    .sort()
}

module.exports = { portedApps }
