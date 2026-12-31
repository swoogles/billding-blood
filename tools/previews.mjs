// Builds every app's blood-web page into web/dist/<its folder>/next (BLOOD_WEB_PLAN.md), then puts each at its app's / but Traffic's
// (tools/main_page.mjs). ./build.sh runs it after tools/site.mjs.
import { execFileSync } from 'node:child_process'
import { APPS, MAIN, placeMain } from './main_page.mjs'

for (const a of APPS) execFileSync('node', [`apps/${a}/build.mjs`], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, BLOOD_WEB_INTO: 'web/dist' } })
for (const a of MAIN) placeMain('web/dist', a)
console.log(`at /: ${MAIN.join(', ')}; at /next/: ${APPS.filter(a => !MAIN.includes(a)).join(', ')}`)
