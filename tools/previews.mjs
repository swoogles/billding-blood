// Builds every app's blood-web version into web/dist/<its folder>/next, so production serves it at /next/ beside the canvas
// page (BLOOD_WEB_PLAN.md, "Migrating every app"). ./build.sh runs it after tools/site.mjs. Highlights' pilot is built for an
// origin of its own, so it isn't one yet.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const apps = fs.readdirSync('apps').filter(a => a !== 'highlights' && fs.existsSync(`apps/${a}/build.mjs`)).sort()
for (const a of apps) execFileSync('node', [`apps/${a}/build.mjs`], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, BLOOD_WEB_INTO: 'web/dist' } })
console.log(`previews at /next/: ${apps.join(', ')}`)
