// Secret Santa needs nothing from the page that other apps don't.
import { begin } from '/page.js'

begin({ app: 'santa', theme: 'pop', accent: 'holly', keys: { organize: 'organize' } })
