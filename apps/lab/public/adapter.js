// What blood-web has no command for yet, and so is written by hand. Remove each part when it does.
import { start, props } from './start.js'

// How far the reader's clock is ahead of UTC, in seconds, for when steps were done and commands ran (lab.client.Opened, schema 1).
document.getElementById('lab').dataset.bwProps = props(1, String(-new Date().getTimezoneOffset() * 60))

start({ app: 'lab', name: 'Lab', worker: '/next/sw.js', cache: 'lab-next' })
