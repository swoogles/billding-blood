import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/dance/client')
  process.exit(0)
}

// Both pages use the same device copies, outbox and IndexedDB drafts. A worker
// caching /api/dance would also intercept ranged video and private stage data.
await next({ app: 'dance', name: 'Move the Butte', css: 'dance.css', kept: [], extra(site) {
  for (const file of ['form', 'photos', 'thumbs', 'files', 'sound', 'tempo', 'film', 'counts', 'filmstrip', 'trackpad', 'view3d', 'drafts', 'awake']) {
    fs.copyFileSync(`web/${file}.js`, `${site}/${file}.js`)
  }
  // Keep the stage and its draft recovery intact. Their page interface is
  // begin/tell/soundNow; point only those imports at the blood-web adapter.
  for (const file of ['app', 'stage', 'stage3d']) {
    const source = fs.readFileSync(`web/apps/dance/${file}.js`, 'utf8')
    fs.writeFileSync(`${site}/${file}.js`, source.replaceAll("from '/page.js'", "from './adapter.js'").replaceAll("from '/", "from './"))
  }
  fs.copyFileSync('web/page.css', `${site}/page.css`)
  fs.copyFileSync('web/apps/dance/stage.css', `${site}/stage.css`)
} })
