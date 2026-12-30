import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') run('test', 'apps/lines/client')
else await next({
  app: 'lines', name: 'Learn your lines', css: 'lines.css', kept: ['/api/mine', '/api/mine/'],
  // Every play belongs to the offline release, including ones the reader hasn't opened yet.
  extra(site) {
    for (const file of fs.readdirSync('web/plays')) {
      if (file.endsWith('.txt')) fs.copyFileSync(`web/plays/${file}`, `${site}/${file}`)
    }
  },
})
