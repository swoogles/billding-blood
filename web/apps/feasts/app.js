// Family Feasts needs nothing from the page that other apps don't.
import { begin } from '/page.js'

begin({ app: 'feasts', keys: { screen: 'show', recipe: 'recipe', tag: 'tag' } })
