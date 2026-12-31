// The apps whose new page (apps/<app>, at /next/ beside the canvas page) is their main app at / (BLOOD_WEB_TASKS.md, the cutover).
// Taking one off the list and deploying puts it back as it was. BLOOD_WEB_PLAN.md, "Switching an app", says how and what to check.
export const SWITCHED = ['highlights', 'school', 'sayings', 'lines', 'bloodwins', 'santa', 'feasts', 'trmnl', 'list', 'openspaces', 'bus', 'hali', 'help', 'discuss', 'vault', 'dance']

// For such an app, ./build.sh (tools/previews.mjs) moves its pages in web/dist/<its folder> once both are built:
//   index.html       the new page, which still loads its files from next/, with the canvas page's manifest (id "/", as a home-screen
//                    copy of the app has it);
//   sw.js            the new page's worker for /, which takes over from the canvas page's at the same address (tools/blood_web.mjs
//                    seals it as next/main-sw.js). Being the same address is what makes a rollback safe: the browser's next look at
//                    /sw.js finds the canvas worker again, which takes over at once (web/sw.js);
//   old/index.html   the canvas page, for comparing, its files where they were, offering no other version (web/bar.js);
//   next/index.html  a way on to /, keeping the query, for an old link with no worker in the way;
//   next/sw.js       for a device with the /next/ page's worker: it sends its pages to /, keeps nothing, and still shows notifications.
// Only these change: the canvas page's own files and the new page's in next/ are served as before.
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'

const put = (file, text) => {
  fs.writeFileSync(file, text)
  fs.writeFileSync(`${file}.gz`, gzipSync(text, { level: 9 }))
}

/** The folder under web/apps and web/dist of app `app`: its build.mjs says `web: '…'` when that isn't its name. */
export const folderOf = app => /web: '([a-z]+)'/.exec(fs.readFileSync(`apps/${app}/build.mjs`, 'utf8'))?.[1] ?? app

/**
 * Makes app `app`'s new page its main app in the site at `dist`, built with both pages. `again` is for a site switched already, whose
 * new page has just been built afresh into next/ (tools/blood_web.mjs, an app's own preview build): the canvas page stays at old/.
 */
export function switchApp(dist, app, again = false) {
  const at = `${dist}/${folderOf(app)}`
  if (!fs.existsSync(`${at}/next/main-sw.js`)) throw Error(`${at}/next has no main-sw.js: build the app's new page first`)
  if (!fs.existsSync(`${at}/old`)) {
    fs.mkdirSync(`${at}/old`)
    put(`${at}/old/index.html`, fs.readFileSync(`${at}/index.html`))
  } else if (!again) throw Error(`${at} is switched already`)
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
  // It stays: notifications someone turned on in the new page came through it. It keeps nothing, so /next/ goes to the server.
  put(`${at}/next/sw.js`, fs.readFileSync('web/parts/push.js', 'utf8') + `
// This app's main page is at / now (tools/switched.mjs): this takes over the old /next/ worker's pages, and sends them there.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()
  .then(() => self.clients.matchAll({ type: 'window' }))
  .then(open => { for (const c of open) c.navigate(\`/\${new URL(c.url).search}\`).catch(() => {}) })))
`)
}
