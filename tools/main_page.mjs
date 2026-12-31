// Every app's page is its blood-web page (apps/<app>, BLOOD_WEB_PLAN.md). tools/blood_web.mjs builds it into web/dist/<its folder>/next/,
// and tools/previews.mjs puts it at / with this, except Traffic's: its / is the 3D highway (web/apps/traffic), so its scenes page stays at
// /next/. For an app at /, these are the only files written over the build in next/:
//   index.html       the page, which still loads its files from next/, with the manifest tools/site.mjs made (id "/", as a home-screen
//                    copy of the app has it);
//   sw.js            its worker for / (tools/blood_web.mjs seals it as next/main-sw.js). It's at the address the canvas page's worker
//                    was, so a device that still has that one is moved on to this the next time it looks;
//   next/index.html  a way on to /, keeping the query, for an old link with no worker in the way;
//   next/sw.js       for a device with the old /next/ page's worker: it sends its pages to /, keeps nothing, and still shows notifications.
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { portedApps } from './members.cjs'

const ROOT = new URL('..', import.meta.url).pathname

/** The apps with a blood-web page at all (apps/<app>/build.mjs), by their names under apps/. */
export const BLOOD_WEB = fs.readdirSync(`${ROOT}apps`).filter(a => fs.existsSync(`${ROOT}apps/${a}/build.mjs`)).sort()
// U3 partial build: U21 removes. Build and test only the apps whose client is a workspace member, one at a time as each app's
// task ports it (tools/members.cjs).
export const APPS = portedApps()
/** Those whose page is their main app at /. */
export const MAIN = APPS.filter(a => a !== 'traffic')

/** The folder under web/apps and web/dist of app `app`: its build.mjs says `web: '…'` when that isn't its name. */
export const folderOf = app => /web: '([a-z]+)'/.exec(fs.readFileSync(`${ROOT}apps/${app}/build.mjs`, 'utf8'))?.[1] ?? app

const put = (file, text) => {
  fs.writeFileSync(file, text)
  fs.writeFileSync(`${file}.gz`, gzipSync(text, { level: 9 }))
}

/** Puts app `app`'s page, built into next/ in the site at `dist`, at its /. */
export function placeMain(dist, app) {
  const at = `${dist}/${folderOf(app)}`
  if (!fs.existsSync(`${at}/next/main-sw.js`)) throw Error(`${at}/next has no main-sw.js: build the app's page first`)
  if (!fs.existsSync(`${at}/app.webmanifest`)) throw Error(`${at} has no app.webmanifest: run tools/site.mjs first`)
  const page = fs.readFileSync(`${at}/next/index.html`, 'utf8')
  if (!page.includes('href="/next/app.webmanifest"')) throw Error(`${at}/next/index.html has no manifest to swap`)
  put(`${at}/index.html`, page.replace('href="/next/app.webmanifest"', 'href="/app.webmanifest"'))
  put(`${at}/sw.js`, fs.readFileSync(`${at}/next/main-sw.js`))
  put(`${at}/next/index.html`, `<!doctype html>
<meta charset="utf-8">
<title>Moved</title>
<script>location.replace(\`/\${location.search}\${location.hash}\`)</script>
<noscript><meta http-equiv="refresh" content="0; url=/"></noscript>
<p><a href="/">This app is here now.</a></p>
`)
  // It stays: notifications someone turned on in the /next/ page came through it. It keeps nothing, so /next/ goes to the server.
  put(`${at}/next/sw.js`, fs.readFileSync(`${ROOT}web/parts/push.js`, 'utf8') + `
// This app's page is at / now (tools/main_page.mjs): this takes over the old /next/ worker's pages, and sends them there.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()
  .then(() => self.clients.matchAll({ type: 'window' }))
  .then(open => { for (const c of open) c.navigate(\`/\${new URL(c.url).search}\`).catch(() => {}) })))
`)
}
