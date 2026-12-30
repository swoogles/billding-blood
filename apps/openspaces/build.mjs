import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') run('test', 'apps/openspaces/client')
else await next({
  app: 'openspaces', name: 'OpenSpaces', css: 'openspaces.css',
  // Only the event itself is kept. Locations, demo controls and the live stream always bypass the worker.
  kept: ['/api/event'],
  queued: ['/api/event/topics', '/api/event/topics/', '/api/event/activities', '/api/event/activities/',
    '/api/event/projects', '/api/event/projects/', '/api/event/talk'],
  extra: site => fs.copyFileSync('web/live.js', `${site}/live.js`),
})
