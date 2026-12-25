// A plan's card over the whole page: its sky, its scene moving behind it, the emoji coming in, and its words, arriving
// as its look says: floating in, a ticket tearing open, a plane flying a map, candlelight, a party popper or a postcard
// turning over. Claude picked the look, scene, colors and words (server/hali.blood); this only draws them. A tap or
// Escape puts it away.
const SCENES = {
  // Each makes one piece of the scene, at a random place, and moves it a step. `t` is seconds since it was made.
  Confetti: { count: 90, make: (w, h) => ({ x: Math.random() * w, y: -20 - Math.random() * h, s: 5 + Math.random() * 6, spin: Math.random() * 6, v: 60 + Math.random() * 90, sway: Math.random() * 6 }),
    draw(g, p, t, c) { const y = p.y + p.v * t, x = p.x + Math.sin(t * 2 + p.sway) * 30; g.save(); g.translate(x, y); g.rotate(p.spin + t * 3); g.fillStyle = c[(p.sway | 0) % c.length]; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); return y } },
  Hearts: { count: 28, make: (w, h) => ({ x: Math.random() * w, y: h + 20 + Math.random() * h, s: 10 + Math.random() * 18, v: 30 + Math.random() * 50, sway: Math.random() * 6 }),
    draw(g, p, t, c) { const y = p.y - p.v * t, x = p.x + Math.sin(t + p.sway) * 20; heart(g, x, y, p.s, c[1], .55); return -y + 1e4 } },
  Stars: { count: 120, make: (w, h) => ({ x: Math.random() * w, y: Math.random() * h, s: .5 + Math.random() * 2.2, tw: Math.random() * 6, keep: true }),
    draw(g, p, t, c) { g.globalAlpha = .35 + .65 * Math.abs(Math.sin(t * 1.3 + p.tw)); g.fillStyle = c[2]; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 7); g.fill(); g.globalAlpha = 1; return 0 } },
  Snow: { count: 110, make: (w, h) => ({ x: Math.random() * w, y: -10 - Math.random() * h, s: 1.5 + Math.random() * 3.5, v: 20 + Math.random() * 40, sway: Math.random() * 6 }),
    draw(g, p, t, c) { const y = p.y + p.v * t, x = p.x + Math.sin(t * .8 + p.sway) * 18; g.fillStyle = c[2]; g.globalAlpha = .85; g.beginPath(); g.arc(x, y, p.s, 0, 7); g.fill(); g.globalAlpha = 1; return y } },
  Bubbles: { count: 40, make: (w, h) => ({ x: Math.random() * w, y: h + 30 + Math.random() * h, s: 6 + Math.random() * 22, v: 25 + Math.random() * 45, sway: Math.random() * 6 }),
    draw(g, p, t, c) { const y = p.y - p.v * t, x = p.x + Math.sin(t * 1.2 + p.sway) * 14; g.strokeStyle = c[1]; g.globalAlpha = .6; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, p.s, 0, 7); g.stroke(); g.globalAlpha = 1; return -y + 1e4 } },
  Fireflies: { count: 45, make: (w, h) => ({ x: Math.random() * w, y: h * .3 + Math.random() * h * .7, s: 2 + Math.random() * 2, tw: Math.random() * 6, keep: true }),
    draw(g, p, t, c) { const x = p.x + Math.sin(t * .5 + p.tw) * 40, y = p.y + Math.cos(t * .4 + p.tw * 2) * 30, a = Math.max(0, Math.sin(t * 1.7 + p.tw)); glow(g, x, y, p.s * 6, c[1], a); return 0 } },
  Petals: { count: 50, make: (w, h) => ({ x: Math.random() * w * 1.2 - w * .2, y: -20 - Math.random() * h, s: 6 + Math.random() * 7, spin: Math.random() * 6, v: 35 + Math.random() * 40, sway: Math.random() * 6 }),
    draw(g, p, t, c) { const y = p.y + p.v * t, x = p.x + t * 25 + Math.sin(t + p.sway) * 25; g.save(); g.translate(x, y); g.rotate(p.spin + t); g.fillStyle = c[1]; g.globalAlpha = .8; g.beginPath(); g.ellipse(0, 0, p.s, p.s / 2, 0, 0, 7); g.fill(); g.restore(); return y } },
  Sunburst: { count: 1, make: () => ({ keep: true }),
    draw(g, p, t, c, w, h) { g.save(); g.translate(w / 2, h * .38); g.rotate(t * .08); g.fillStyle = c[1]; g.globalAlpha = .14; for (let i = 0; i < 18; i++) { g.rotate(Math.PI / 9); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.max(w, h), -40); g.lineTo(Math.max(w, h), 40); g.fill() } g.restore(); g.globalAlpha = 1; return 0 } },
}

// A dashed arc from one corner toward the other, drawn as the little plane flies it, which lands in the first two seconds.
function flight(g, w, h, t, c) {
  const k = Math.min(1, t / 2.2), ease = 1 - Math.pow(1 - k, 3)
  const at = u => ({ x: w * (.1 + .8 * u), y: h * (.78 - .55 * Math.sin(Math.PI * u * .9)) })
  g.save(); g.strokeStyle = c[2]; g.globalAlpha = .55; g.lineWidth = 2; g.setLineDash([7, 9]); g.beginPath()
  for (let u = 0; u <= ease; u += .01) { const p = at(u); u === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y) }
  g.stroke(); g.setLineDash([]); g.globalAlpha = 1
  const p = at(ease), q = at(Math.min(1, ease + .01))
  g.translate(p.x, p.y); g.rotate(Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 4); g.font = '34px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✈️', 0, 0)
  g.restore()
  for (const u of [0, 1]) { const e = at(u); g.fillStyle = c[1]; g.beginPath(); g.arc(e.x, e.y, 6, 0, 7); g.fill() }
}

// One piece of a popper's burst: out from the bottom middle, then falling.
function popper(g, b, t, w, h) {
  if (t > 4) return
  const x = w / 2 + Math.cos(b.a) * b.v * t, y = h * .92 + Math.sin(b.a) * b.v * t + 420 * t * t
  g.save(); g.translate(x, y); g.rotate(b.spin + t * 8); g.fillStyle = ['#ff5d8f', '#ffd166', '#5ee6c0'][b.c]; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore()
}

function heart(g, x, y, s, color, alpha) {
  g.save(); g.translate(x, y); g.scale(s / 20, s / 20); g.globalAlpha = alpha; g.fillStyle = color
  g.beginPath(); g.moveTo(0, 6); g.bezierCurveTo(-12, -4, -6, -14, 0, -7); g.bezierCurveTo(6, -14, 12, -4, 0, 6); g.fill(); g.restore()
}
function glow(g, x, y, r, color, alpha) {
  const k = g.createRadialGradient(x, y, 0, x, y, r)
  k.addColorStop(0, color); k.addColorStop(1, 'transparent')
  g.globalAlpha = alpha; g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1
}

// A few soft bells going up, quietly.
function chime() {
  const Sound = window.AudioContext ?? window.webkitAudioContext
  if (!Sound) return
  const a = chime.audio ??= new Sound(), now = a.currentTime + .05
  a.resume?.()
  ;[659.25, 783.99, 987.77, 1318.5].forEach((f, i) => {
    const o = a.createOscillator(), v = a.createGain()
    o.type = 'sine'; o.frequency.value = f
    v.gain.setValueAtTime(0, now + i * .11); v.gain.linearRampToValueAtTime(.09, now + i * .11 + .01); v.gain.exponentialRampToValueAtTime(.0001, now + i * .11 + 1.6)
    o.connect(v).connect(a.destination); o.start(now + i * .11); o.stop(now + i * .11 + 1.7)
  })
}

export function showCard(shown) {
  const still = document.documentElement.dataset.motion === 'Minimal' || matchMedia('(prefers-reduced-motion: reduce)').matches
  const card = shown.card ?? { emoji: '✨', headline: shown.title, line: '', scene: 'Stars', colors: ['#2b1a4a', '#ffb3c7', '#fff7fb'] }
  const [sky, light, ink] = card.colors
  const look = card.look ?? 'Classic'
  const box = document.createElement('div')
  box.className = `hali-card look-${look}`
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', `${card.headline}. ${shown.until}`)
  box.style.setProperty('--sky', sky); box.style.setProperty('--glow', light); box.style.setProperty('--ink', ink)
  box.innerHTML = '<canvas aria-hidden="true"></canvas><div class="paper"><div class="words"><div class="emoji"></div><h2></h2><p class="line"></p><p class="when"></p><p class="what"></p></div><div class="stub" aria-hidden="true"><span>Admit two</span></div><div class="stamp" aria-hidden="true"></div></div><p class="away">Tap anywhere to close</p>'
  box.querySelector('.stamp').textContent = card.emoji
  box.querySelector('.emoji').textContent = card.emoji
  box.querySelector('h2').textContent = card.headline
  box.querySelector('.line').textContent = card.line
  box.querySelector('.when').textContent = [shown.until, shown.when].filter(Boolean).join(' · ')
  box.querySelector('.what').textContent = [card.headline === shown.title ? '' : shown.title, shown.place].filter(Boolean).join(' · ')
  if (still) box.classList.add('still')
  document.body.append(box)
  chime()

  const canvas = box.querySelector('canvas'), g = canvas.getContext('2d'), scale = devicePixelRatio || 1
  let w = 0, h = 0, pieces = [], made = performance.now(), on = true
  const size = () => { w = innerWidth; h = innerHeight; canvas.width = w * scale; canvas.height = h * scale; g.setTransform(scale, 0, 0, scale, 0, 0) }
  size()
  const scene = SCENES[card.scene] ?? SCENES.Stars
  const fresh = () => ({ ...scene.make(w, h), born: (performance.now() - made) / 1000 })
  for (let i = 0; i < scene.count; i++) pieces.push(fresh())
  const burst = look === 'Party' ? Array.from({ length: 140 }, () => ({ a: -Math.PI / 2 + (Math.random() - .5) * 2.2, v: 380 + Math.random() * 520, s: 4 + Math.random() * 6, c: (Math.random() * 3) | 0, spin: Math.random() * 6 })) : []
  const frame = () => {
    if (!on) return
    const t = (performance.now() - made) / 1000
    const k = g.createLinearGradient(0, 0, 0, h)
    k.addColorStop(0, sky); k.addColorStop(1, '#000')
    g.globalAlpha = 1; g.fillStyle = sky; g.fillRect(0, 0, w, h)
    g.globalAlpha = .45; g.fillStyle = k; g.fillRect(0, 0, w, h); g.globalAlpha = 1
    // Candlelight wavers; everything else breathes.
    const flicker = look === 'Candle' ? .3 + .12 * Math.sin(t * 7.3) * Math.sin(t * 3.1) + .06 * Math.sin(t * 17) : .35 + .1 * Math.sin(t * 1.5)
    glow(g, w / 2, look === 'Candle' ? h * .55 : h * .38, Math.max(w, h) * (look === 'Candle' ? .38 : .45), light, flicker)
    if (look === 'Trip') flight(g, w, h, still ? 1 : t, card.colors)
    if (look === 'Party') for (const b of burst) popper(g, b, still ? 3 : t, w, h)
    pieces = pieces.map(p => {
      const past = scene.draw(g, p, still ? 0 : t - p.born, card.colors, w, h)
      return !p.keep && past > h + 40 ? fresh() : p
    })
    if (!still) requestAnimationFrame(frame)
  }
  frame()
  const close = () => { on = false; box.classList.add('leaving'); setTimeout(() => box.remove(), still ? 0 : 280); removeEventListener('keydown', key, true); removeEventListener('resize', size) }
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
  box.addEventListener('click', close)
  addEventListener('keydown', key, true)
  addEventListener('resize', size)
}
