// The colors, from the one place they're written (kit/theme.blood), for the pages around the apps.
import fs from 'node:fs'

const theme = fs.readFileSync('kit/theme.blood', 'utf8')
export const colors = Object.fromEntries([...theme.matchAll(/^pub const (\w+): u32 = 0x(\w{6})$/gm)].map(([, name, rgb]) => [name.toLowerCase(), `#${rgb.toLowerCase()}`]))
// Each app's own color and paper, as kit.TONES has them, for the page an app asks for one with `accent` in `begin`.
export const tones = [...theme.matchAll(/Tone \{ name: "(\w+)", accent: (\w+), paper: (\w+), pop_paper: (\w+) \}/g)]
  .map(([, name, accent, paper, pop]) => ({ name, accent: colors[accent.toLowerCase()], paper: colors[paper.toLowerCase()], pop: colors[pop.toLowerCase()] }))
if (!tones.length || tones.some(t => !t.accent || !t.paper || !t.pop)) throw Error('kit/theme.blood: a Tone names a color it has no const for')
// A wash of the color over its paper, as kit.mixed makes it with kit.WASH.
const wash = Number(/^pub const WASH: f32 = ([\d.]+)$/m.exec(theme)[1])
const mixed = (a, b) => '#' + [1, 3, 5].map(i => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * wash).toString(16).padStart(2, '0') }).join('')

/** theme.css: every color as a variable, and each app's color and paper. */
export const themeCss = () => `:root { ${Object.entries(colors).map(([k, v]) => `--${k}: ${v}`).join('; ')} }\n` +
  tones.map(t => `:root[data-accent=${t.name}] { --purple: ${t.accent}; --paper: ${t.paper}; --tint: ${mixed(t.paper, t.accent)} }\n:root[data-theme=pop][data-accent=${t.name}] { --purple: ${t.accent}; --paper: ${t.pop} }\n`).join('')

/** Throws if a stylesheet uses a color kit/theme.blood doesn't have. `own` are its variables that aren't colors. */
export function checkColors(css, own = []) {
  for (const [, name] of css.matchAll(/var\(--(\w+)\)/g)) if (!colors[name] && !own.includes(name)) throw Error(`kit/theme.blood has no color for --${name}`)
}
