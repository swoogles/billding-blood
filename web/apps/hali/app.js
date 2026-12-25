// Hali: a plan's card opens over the whole page (card.js), and so does the scroll through every plan (reel.js);
// everything else is the page every app has.
import { begin } from '/page.js'
import { showCard } from './card.js'
import { showReel, updateReel } from './reel.js'

const style = document.createElement('link')
style.rel = 'stylesheet'
style.href = new URL('./card.css', import.meta.url).href
document.head.append(style)

begin({ app: 'hali', theme: 'pop', accent: 'fuchsia', keys: {}, ops: { card: r => showCard(JSON.parse(r.body)), reel: r => showReel(JSON.parse(r.body)), 'reel-update': r => updateReel(JSON.parse(r.body)) } })
