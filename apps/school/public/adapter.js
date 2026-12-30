// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, School). Remove each part when it does.

import { menu } from './menu.js'
import { kept } from './outbox.js'

// Today where the reader is, for the island to open with (school.client.Opened: its schema, 1, then the date's length and letters).
const d = new Date(), today = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-')
const bytes = [1, 0, 0, 0, 0, 0, 0, 0, today.length, 0, 0, 0, ...new TextEncoder().encode(today)]
document.getElementById('school').dataset.bwProps = bytes.map(b => b.toString(16).padStart(2, '0')).join('')

// The menu every app shares (web/menu.js), from /api/apps. Signing out forgets the lunches sw.js kept, and the canvas page's too.
menu('school', 'School', { saved: kept('school'), forget: () => caches.delete('school-next-data') })

// Keeps this version, and the last lunches, on the device to open with no signal (sw.js).
navigator.serviceWorker?.register('/next/sw.js').catch(err => console.error(JSON.stringify({ stage: 'worker', detail: String(err) })))
