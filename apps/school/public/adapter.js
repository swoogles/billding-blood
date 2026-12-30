// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, School). Remove each part when it does.
import { start, props } from './start.js'

// Today where the reader is, for the island to open with (school.client.Opened, whose schema is 1).
const d = new Date()
document.getElementById('school').dataset.bwProps = props(1, [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'))

start({ app: 'school', name: 'School', worker: '/next/sw.js', cache: 'school-next' })
