// A page's {{>name}} lines, each replaced by web/parts/name.html, whose own {{>…}} lines are filled in the same way.
import fs from 'node:fs'

export const withParts = text => text.replace(/\{\{>(\w+)\}\}\n/g, (_, part) => withParts(fs.readFileSync(`web/parts/${part}.html`, 'utf8')))
