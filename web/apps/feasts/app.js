// Family Feasts needs nothing from the page that other apps don't, besides its own color.
import { begin } from '/page.js'

begin({ app: 'feasts', keys: { screen: 'show', recipe: 'recipe', tag: 'tag' }, theme: 'pop', accent: 'tomato' })
