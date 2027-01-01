import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'
import { checkColors } from '../../tools/theme.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/dance/client')
  process.exit(0)
}

// The page keeps its edits in outbox.js and the stage's drafts in IndexedDB. A worker caching /api/dance would also
// intercept ranged video and private stage data. A crew link's code has to reach the server, which keeps it in a cookie.
await next({ app: 'dance', name: 'Move the Butte', css: 'dance.css', own: ['icon'], kept: [], doors: ['crew'], extra(site) {
  // What other apps' pages share: films, songs and their tempo, files kept on the device, photos for forms, 3D views.
  for (const file of ['photos', 'thumbs', 'files', 'sound', 'tempo', 'film', 'counts', 'view3d', 'awake']) {
    fs.copyFileSync(`web/${file}.js`, `${site}/${file}.js`)
  }
  // The page's look, and the shared player's (film.js loads it).
  for (const f of ['page.css', 'film.css']) fs.copyFileSync(`web/${f}`, `${site}/${f}`)
  checkColors(fs.readFileSync(`${site}/stage.css`, 'utf8'), ['group', 'fill'])
} })
