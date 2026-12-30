// Santa needs nothing blood-web lacks but what every blood-web app starts with (web/blood-web/start.js).
import { start } from './start.js'

start({ app: 'santa', name: 'Secret Santa', worker: '/next/sw.js', cache: 'santa-next' })
