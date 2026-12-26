// School takes a menu's link from the share sheet (the manifest's share target), which arrives in the address.
import { begin } from '/page.js'

begin({ app: 'school', theme: 'pop', accent: 'crayon', keys: { url: 'url', text: 'text', title: 'title' } })
