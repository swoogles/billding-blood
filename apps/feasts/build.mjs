import fs from 'node:fs'
import { next, run } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') run('test', 'apps/feasts/client')
else await next({
  app: 'feasts', name: 'Family Feasts', css: 'feasts.css',
  kept: ['/api/recipes'], queued: ['/api/recipes', '/api/recipes/'],
  extra(site) {
    for (const file of ['photos', 'thumbs', 'files', 'live', 'timers', 'awake', 'bell', 'trouble'])
      fs.copyFileSync(`web/${file}.js`, `${site}/${file}.js`)
  },
})
