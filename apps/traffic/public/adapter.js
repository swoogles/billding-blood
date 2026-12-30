// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Traffic). Only the menu and the worker:
// the roads, their drawing and their dials are all in Blood.
import { start } from './start.js'

start({ app: 'traffic', name: 'Traffic', worker: '/next/sw.js', cache: 'traffic-next' })
