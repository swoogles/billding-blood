// Hali: every plan's own film, played over the whole page as it's scrolled (reel.js, with Blood in reel.wasm);
// everything else is the page every app has.
import { begin } from '/page.js'
import { showReel, updateReel } from './reel.js'

const style = document.createElement('link')
style.rel = 'stylesheet'
style.href = new URL('./card.css', import.meta.url).href
document.head.append(style)

begin({ app: 'hali', theme: 'pop', accent: 'fuchsia', keys: {}, ops: { reel: r => showReel(JSON.parse(r.body)), 'reel-update': r => updateReel(JSON.parse(r.body)) } })
