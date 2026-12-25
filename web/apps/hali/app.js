// Hali: a plan's card opens over the whole page (card.js); everything else is the page every app has.
import { begin } from '/page.js'
import { showCard } from './card.js'

const style = document.createElement('link')
style.rel = 'stylesheet'
style.href = new URL('./card.css', import.meta.url).href
document.head.append(style)

begin({ app: 'hali', theme: 'pop', accent: 'fuchsia', keys: {}, ops: { card: r => showCard(JSON.parse(r.body)) } })
