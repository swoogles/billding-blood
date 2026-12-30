// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, Bloodwins). Remove each part when it does.
import { start, props } from './start.js'

// How far the reader's clock is from UTC, in seconds, for the days under the charts, and the window's size, for laying them out
// (bloodwins.client.Opened, whose schema is 1).
document.getElementById('bloodwins').dataset.bwProps = props(1, `${-new Date().getTimezoneOffset() * 60} ${innerWidth} ${innerHeight}`)

start({ app: 'bloodwins', name: 'Blood Wins', worker: '/next/sw.js', cache: 'bloodwins-next' })
