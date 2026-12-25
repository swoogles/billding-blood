// Films of the kind Claude composes for Hali's cards (server/hali.blood), for the test's stand-in Claude and for looking at.
const k = (at, x, y, more = {}) => ({ at, x, y, scale: 1, turn: 0, fade: 1, drawn: 1, ...more })
const thing = (what, kind, art, more) => ({ what, kind, path: kind === 'Glyph' ? '' : art, glyph: kind === 'Glyph' ? art : '', color: 0, size: 20, opacity: 1, many: 1, area: [0, 0, 100, 140], sway: 0, speed: 1, depth: .5, width: 2, ...more })
const ROUND = 'M-50 0 A50 50 0 1 0 50 0 A50 50 0 1 0 -50 0 Z'
const CRESCENT = 'M0 -50 A50 50 0 1 1 0 50 A35 35 0 1 0 0 -50 Z'
const RECT = 'M-50 -20 L50 -20 L50 20 L-50 20 Z'
const FLAME = 'M0 -50 C25 -10 30 20 0 50 C-30 20 -25 -10 0 -50 Z'
const HEART = 'M0 40 C-60 0 -40 -50 0 -20 C40 -50 60 0 0 40 Z'
const GLASS = 'M-20 -50 C-20 -10 20 -10 20 -50 M0 -18 L0 40 M-16 40 L16 40'

const dinner = {
  about: 'Under a crescent moon, candles are lit at a little table, a plate of pasta steams, and two glasses clink as hearts drift up.',
  palette: ['#1a0f1f', '#4a2235', '#ffb35c', '#fff1dc', '#e2557a', '#2e1a12'], sky: [0, 1],
  things: [
    thing('stars', 'Shape', ROUND, { color: 3, size: 1.2, many: 24, area: [0, 0, 100, 60], depth: .1, speed: 2, keys: [k(0, 0, 0, { fade: .2 }), k(.5, 0, 0)] }),
    thing('moon', 'Shape', CRESCENT, { color: 3, size: 14, depth: .1, keys: [k(0, 80, 40, { fade: 0 }), k(.4, 78, 22)] }),
    thing('window', 'Shape', 'M-40 50 L-40 -10 A40 40 0 0 1 40 -10 L40 50 Z', { color: 2, size: 60, opacity: .22, depth: .3, keys: [k(0, 50, 92, { fade: 0, scale: .9 }), k(.35, 50, 92)] }),
    thing('table', 'Shape', 'M-50 -4 L50 -4 L50 4 L-50 4 Z', { color: 5, size: 92, depth: .6, keys: [k(0, 50, 130)] }),
    thing('candle', 'Shape', 'M-8 50 L-8 -50 L8 -50 L8 50 Z', { color: 3, size: 24, depth: .7, keys: [k(0, 28, 114)] }),
    thing('glow', 'Shape', ROUND, { color: 2, size: 30, opacity: .28, sway: 1, speed: 3, depth: .7, keys: [k(.15, 28, 101, { scale: 0 }), k(.35, 28, 101)] }),
    thing('flame', 'Shape', FLAME, { color: 2, size: 6, sway: .5, speed: 5, depth: .7, keys: [k(.15, 28, 100, { scale: 0 }), k(.3, 28, 100, { scale: 1.3 }), k(.5, 28, 100)] }),
    thing('plate', 'Shape', 'M-50 0 A50 16 0 1 0 50 0 A50 16 0 1 0 -50 0 Z', { color: 3, size: 34, depth: .8, keys: [k(0, 50, 125, { scale: 0, fade: 0 }), k(.4, 50, 125)] }),
    thing('pasta', 'Line', 'M-30 0 C-20 -20 -10 20 0 0 C10 -20 20 20 30 0 M-25 8 C-15 -10 -5 25 5 5 C15 -12 22 18 28 6', { color: 2, size: 24, width: 1.4, depth: .8, keys: [k(.3, 50, 120, { drawn: 0 }), k(.6, 50, 120)] }),
    thing('steam', 'Line', 'M0 50 C-15 25 15 0 0 -25 C-12 -40 8 -50 0 -50', { color: 3, size: 14, width: .8, opacity: .7, depth: .8, keys: [k(.45, 50, 106, { drawn: 0, fade: 0 }), k(.7, 50, 102), k(1, 50, 94, { fade: 0 })] }),
    thing('her glass', 'Line', GLASS, { color: 3, size: 14, width: 1, depth: .8, keys: [k(0, 68, 113), k(.6, 68, 113), k(.8, 63, 111, { turn: 14 })] }),
    thing('his glass', 'Line', GLASS, { color: 3, size: 14, width: 1, depth: .8, keys: [k(0, 82, 113), k(.6, 82, 113), k(.8, 74, 111, { turn: -14 })] }),
    thing('clink', 'Glyph', '✨', { size: 8, depth: .9, keys: [k(.78, 69, 100, { scale: 0, fade: 0 }), k(.85, 69, 100, { scale: 1.3 }), k(1, 69, 96, { fade: 0 })] }),
    thing('hearts', 'Shape', HEART, { color: 4, size: 5, many: 6, area: [25, 70, 55, 40], sway: 2, depth: .9, keys: [k(.6, 0, 10, { fade: 0 }), k(.95, 0, -22, { fade: .9 })] }),
  ],
}

const concert = {
  about: 'Spotlights sweep over a stage by the bay, a guitar rises into the light, and confetti falls on a cheering crowd.',
  palette: ['#0b0820', '#2a1250', '#ff4fa3', '#ffd166', '#f4f0ff', '#5b3fd1'], sky: [0, 1],
  things: [
    thing('stars', 'Shape', ROUND, { color: 4, size: 1, many: 20, area: [0, 0, 100, 50], depth: .1, keys: [k(0, 0, 0)] }),
    thing('bridge', 'Line', 'M-50 10 L50 10 M-30 10 L-30 -30 M30 10 L30 -30 M-50 0 C-40 -5 -35 -25 -30 -30 C-10 0 10 0 30 -30 C35 -25 40 -5 50 0', { color: 5, size: 90, width: .8, opacity: .6, depth: .1, keys: [k(0, 50, 58, { drawn: 0 }), k(.35, 50, 58)] }),
    thing('left light', 'Shape', 'M0 -50 L-22 50 L22 50 Z', { color: 2, size: 44, opacity: .35, depth: .4, keys: [k(0, 22, 76, { fade: 0, turn: -25 }), k(.3, 22, 76, { turn: 15 }), k(.7, 22, 76, { turn: -12 }), k(1, 22, 76, { turn: 10 })] }),
    thing('right light', 'Shape', 'M0 -50 L-22 50 L22 50 Z', { color: 2, size: 44, opacity: .35, depth: .4, keys: [k(0, 78, 76, { fade: 0, turn: 25 }), k(.3, 78, 76, { turn: -15 }), k(.7, 78, 76, { turn: 12 }), k(1, 78, 76, { turn: -10 })] }),
    thing('gold light', 'Shape', 'M0 -50 L-22 50 L22 50 Z', { color: 3, size: 50, opacity: .3, depth: .4, keys: [k(.3, 50, 70, { fade: 0 }), k(.5, 50, 70)] }),
    thing('stage', 'Shape', 'M-50 10 L50 10 L40 -10 L-40 -10 Z', { color: 5, size: 74, depth: .4, keys: [k(0, 50, 114)] }),
    thing('guitar', 'Shape', 'M-5 -50 L5 -50 L5 -6 C22 -9 30 8 22 18 C30 30 20 50 0 50 C-20 50 -30 30 -22 18 C-30 8 -22 -9 -5 -6 Z', { color: 3, size: 24, sway: .8, depth: .6, keys: [k(0, 50, 170, { fade: 0, turn: -30 }), k(.5, 50, 92, { turn: -12 }), k(.9, 50, 88, { turn: 8 })] }),
    thing('notes', 'Glyph', '🎵', { size: 6, many: 8, area: [15, 40, 70, 50], sway: 3, speed: 1.5, depth: .8, keys: [k(.5, 0, 10, { fade: 0 }), k(.9, 0, -15)] }),
    thing('confetti', 'Shape', RECT, { color: 3, size: 2.4, many: 36, area: [0, -10, 100, 140], sway: 4, speed: 2, depth: .9, keys: [k(.6, 0, -40, { fade: 0 }), k(1, 0, 30)] }),
    thing('pink confetti', 'Shape', RECT, { color: 2, size: 2.4, many: 30, area: [0, -10, 100, 140], sway: 4, speed: 2.4, depth: .9, keys: [k(.65, 0, -50, { fade: 0 }), k(1, 0, 25)] }),
    thing('crowd', 'Shape', 'M-50 50 L-50 0 C-45 -20 -38 -20 -34 0 C-30 -25 -22 -25 -18 0 C-14 -18 -6 -18 -2 0 C2 -28 10 -28 14 0 C18 -20 26 -20 30 0 C34 -26 42 -26 46 0 L50 0 L50 50 Z', { color: 0, size: 112, depth: 1, keys: [k(0, 50, 150), k(.55, 50, 150), k(.7, 50, 146), k(.85, 50, 150)] }),
  ],
}

const coast = {
  about: 'At dusk on the coast, waves draw themselves under a lighthouse whose beam starts to turn, and a cabin window glows as the stars come out.',
  palette: ['#16324f', '#f6a76b', '#ffe3b3', '#0c2236', '#e8f4ff', '#2f6f73'], sky: [0, 1],
  things: [
    thing('stars', 'Shape', ROUND, { color: 4, size: 1.1, many: 18, area: [0, 0, 100, 70], speed: 2, depth: .1, keys: [k(.5, 0, 0, { fade: 0 }), k(.9, 0, 0, { fade: .9 })] }),
    thing('sun', 'Shape', ROUND, { color: 2, size: 26, depth: .1, keys: [k(0, 72, 112), k(.7, 72, 132, { fade: .3 })] }),
    thing('gulls', 'Line', 'M-20 0 C-10 -10 -5 -10 0 0 C5 -10 10 -10 20 0', { color: 4, size: 7, width: 1, many: 3, area: [20, 50, 50, 25], sway: 2, speed: 2, depth: .3, keys: [k(0, -20, 0), k(1, 30, -10)] }),
    thing('sea', 'Shape', 'M-50 -10 C-35 -16 -20 -4 -5 -10 C10 -16 25 -4 50 -10 L50 50 L-50 50 Z', { color: 5, size: 110, sway: 1.5, depth: .6, keys: [k(0, 50, 168), k(1, 46, 166)] }),
    thing('waves', 'Line', 'M-50 0 C-40 -8 -30 8 -20 0 C-10 -8 0 8 10 0 C20 -8 30 8 40 0', { color: 4, size: 28, width: .8, many: 4, area: [30, 136, 60, 14], sway: 3, speed: 1.5, depth: .7, keys: [k(0, 0, 0, { drawn: 0 }), k(.5, 0, 0)] }),
    thing('cliffs', 'Shape', 'M-50 50 L-50 -10 L-35 -20 L-20 -14 L-5 -30 L10 -24 L20 -40 L30 -36 L50 -10 L50 50 Z', { color: 3, size: 70, depth: .5, keys: [k(0, 25, 137)] }),
    thing('lighthouse', 'Shape', 'M-10 50 L-6 -30 L6 -30 L10 50 Z M-9 -30 L9 -30 L9 -36 L-9 -36 Z M-5 -36 L5 -36 L5 -46 L-5 -46 Z', { color: 4, size: 18, depth: .5, keys: [k(0, 26, 100)] }),
    thing('beam', 'Shape', 'M0 0 L50 -8 L50 8 Z', { color: 2, size: 60, opacity: .4, depth: .5, keys: [k(.3, 26, 92, { fade: 0 }), k(.5, 26, 92, { turn: -20 }), k(1, 26, 92, { turn: 40 })] }),
    thing('cabin', 'Shape', 'M-30 50 L-30 0 L0 -30 L30 0 L30 50 Z', { color: 3, size: 16, depth: .5, keys: [k(0, 82, 134)] }),
    thing('window', 'Shape', 'M-50 -50 L50 -50 L50 50 L-50 50 Z', { color: 2, size: 3, depth: .5, keys: [k(.55, 82, 136, { fade: 0 }), k(.7, 82, 136)] }),
    thing('smoke', 'Line', 'M0 50 C-10 30 10 10 0 -10 C-8 -25 6 -40 0 -50', { color: 4, size: 14, width: .8, opacity: .6, depth: .5, keys: [k(.6, 86, 118, { drawn: 0 }), k(.9, 86, 114)] }),
  ],
}

module.exports = { dinner, concert, coast }
