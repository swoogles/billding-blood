// Builds every app's blood-web version into web/dist/<its folder>/next, so production serves it at /next/ beside the canvas
// page (BLOOD_WEB_PLAN.md, "Migrating every app"), then makes it the main app of those tools/switched.mjs lists. ./build.sh runs it
// after tools/site.mjs.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { SWITCHED, switchApp } from './switched.mjs'

const apps = fs.readdirSync('apps').filter(a => fs.existsSync(`apps/${a}/build.mjs`)).sort()
for (const a of apps) execFileSync('node', [`apps/${a}/build.mjs`], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, BLOOD_WEB_INTO: 'web/dist' } })
console.log(`previews at /next/: ${apps.join(', ')}`)
for (const a of SWITCHED) switchApp('web/dist', a)
if (SWITCHED.length) console.log(`the main app at /: ${SWITCHED.join(', ')}`)
