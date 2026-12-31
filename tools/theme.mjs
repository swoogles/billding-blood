// The colors, written only here, for the pages around the apps: tools/site.mjs and tools/blood_web.mjs make
// /theme.css from them, and check each stylesheet uses only these.

export const colors = {
  paper: '#f7f5f0', card: '#ffffff', edge: '#d8d3c6', ink: '#26232e',
  soft: '#6b6675', purple: '#3b3366', tint: '#e9e5f5', red: '#a3302b',
  lilac: '#e7e3ff', plum: '#241f44', violet: '#5037bd', sun: '#ffe560',
  mint: '#adf2ca', apricot: '#ffd397', coral: '#ffc3ad', sky: '#bfe1ff',
  ice: '#b5f4ff', rose: '#ffc6de', aqua: '#a5e5dd', lime: '#e2edab',
  orchid: '#f3c7fa', lagoon: '#007c85', clover: '#08633a',
  // Each app's own color, and the paper under it: see `tones`.
  tomato: '#c93520', peach: '#fff4e6', clover_green: '#18794e', spring: '#eaf6ee',
  holly: '#b8233a', snow: '#fff3f3', fuchsia: '#b0177a', blush: '#ffeff7',
  orchid_ink: '#7a3bae', petal: '#f6f0ff', crayon: '#1d5fb4', sky_paper: '#edf4ff',
  stage_gold: '#86650a', playbill: '#faf6ea', indigo: '#3b4bb0', mist: '#f2f3fa',
  teal_paper: '#eef6f6', amber: '#a9520a', parchment: '#fcf6ec', slate: '#35577d',
  frost: '#eff3f7', graphite: '#3a3d42', newsprint: '#f3f3f0', group0: '#2e9bd6',
  group1: '#e08a00', group2: '#e0457b', group3: '#3fa34d', group4: '#9575cd',
  // A road, what's painted on it, and what the cars on it are doing.
  tarmac: '#23282f', marking: '#d8c56a', stripe: '#5b9cff', cruising: '#e9eef5',
  gaining: '#35c46a', braking: '#e8483c', signal: '#ffc233',
  // Code, on its own dark paper.
  code_paper: '#1f1b33', code_ink: '#e9e5f5', code_word: '#ff9eb5', code_name: '#8fe3cf',
  code_text: '#f5d98b', code_number: '#b9a6ff', code_comment: '#a39cc0',
}

// Each app's own color, as its page asks for it with `data-accent`: dark enough for white text, on its own paper,
// and the paper under Pop (`data-theme="pop"`).
const tone = (name, accent, paper, pop = paper) => ({ name, accent: colors[accent], paper: colors[paper], pop: colors[pop] })
export const tones = [
  tone('tomato', 'tomato', 'paper', 'peach'),
  tone('clover', 'clover_green', 'spring'),
  tone('holly', 'holly', 'snow'),
  tone('fuchsia', 'fuchsia', 'blush'),
  tone('orchid', 'orchid_ink', 'petal'),
  tone('crayon', 'crayon', 'sky_paper'),
  tone('gold', 'stage_gold', 'playbill'),
  tone('indigo', 'indigo', 'mist'),
  tone('lagoon', 'lagoon', 'teal_paper'),
  tone('amber', 'amber', 'parchment'),
  tone('slate', 'slate', 'frost'),
  tone('graphite', 'graphite', 'newsprint'),
]
if (tones.some(t => !t.accent || !t.paper || !t.pop)) throw Error('tools/theme.mjs: a tone names a color it has no entry for')
// How much of the color washes over its paper for --tint.
const WASH = 0.16
const mixed = (a, b) => '#' + [1, 3, 5].map(i => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * WASH).toString(16).padStart(2, '0') }).join('')

/** theme.css: every color as a variable, and each app's color and paper. */
export const themeCss = () => `:root { ${Object.entries(colors).map(([k, v]) => `--${k}: ${v}`).join('; ')} }\n` +
  tones.map(t => `:root[data-accent=${t.name}] { --purple: ${t.accent}; --paper: ${t.paper}; --tint: ${mixed(t.paper, t.accent)} }\n:root[data-theme=pop][data-accent=${t.name}] { --purple: ${t.accent}; --paper: ${t.pop} }\n`).join('')

/** Throws if a stylesheet uses a color tools/theme.mjs doesn't have. `own` are its variables that aren't colors. */
export function checkColors(css, own = []) {
  for (const [, name] of css.matchAll(/var\(--(\w+)\)/g)) if (!colors[name] && !own.includes(name)) throw Error(`tools/theme.mjs has no color for --${name}`)
}
