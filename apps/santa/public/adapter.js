// Santa needs nothing blood-web lacks but what every blood-web app starts with (web/blood-web/start.js).
import { start, carry } from './start.js'

start({ app: 'santa', name: 'Secret Santa', worker: '/next/sw.js', cache: 'santa-next' })
// What the canvas page last saw (its `view` is /api/home's answer, as each wish list or gift saved answers too), so it shows with no
// signal from the first visit here. It queues nothing. Then the island opens, and asks for what's kept.
carry({ app: 'santa', cache: 'santa-next', kept: { view: '/api/home' } }).then(() => import('./blood-boot.js'))
