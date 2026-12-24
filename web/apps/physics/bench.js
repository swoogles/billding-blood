// Measurements to paste into a message: what's running now, or a benchmark of both octree settings.
const middle = (list, at = .5) => list.length ? [...list].sort((a,b) => a-b)[Math.min(list.length-1, Math.floor(list.length*at))] : 0
const ms = x => x.toFixed(x < 10 ? 1 : 0)

// Keeps the last few hundred steps and drawn frames.
export function recorder() {
  let steps = [], frames = [], began = 0
  return {
    clear() { steps = []; frames = []; began = performance.now() },
    step(data) {
      const n = data.steps, other = data.ms-data.tree-data.wait
      steps.push({ at:performance.now(), n, tick:data.tick, all:data.ms/n, tree:data.tree/n, gpu:data.wait/n, other:other/n, backend:data.backend, cells:data.cells, leaf:data.leaf })
      if (steps.length > 600) steps.shift()
    },
    frame(now) { frames.push(now); if (frames.length > 3600) frames.shift() },
    count: () => steps.length,
    seconds: () => (performance.now()-began)/1000,
    brief() {
      const span = steps.length > 1 ? (steps.at(-1).at-steps[0].at)/1000 : 0
      return span ? `${ms(middle(steps.map(s => s.all)))} ms/step · ${(steps.slice(1).reduce((n,s) => n+s.n, 0)/span).toFixed(1)} steps/s` : 'not measured'
    },
    summary() {
      if (steps.length < 2) return 'not enough steps yet'
      const first = steps[0], last = steps.at(-1), span = (last.at-first.at)/1000
      const drawn = frames.filter(t => t >= first.at && t <= last.at)
      const gaps = drawn.slice(1).map((t,i) => t-drawn[i])
      const third = Math.max(1, Math.floor(steps.length/3))
      const drift = k => `${ms(middle(steps.slice(0,third).map(s => s[k])))} to ${ms(middle(steps.slice(-third).map(s => s[k])))}`
      const part = k => ms(middle(steps.map(s => s[k])))
      const backends = [...new Set(steps.map(s => s.backend))].join(' and ')
      return [
        `${backends}: ${part('all')} ms/step median, ${ms(middle(steps.map(s => s.all),.9))} at the 90th percentile`,
        `  tree ${part('tree')} + GPU ${part('gpu')} + other ${part('other')} ms`,
        `  start to end: tree ${drift('tree')}, GPU ${drift('gpu')}, other ${drift('other')} ms`,
        `  ${(steps.slice(1).reduce((n,s) => n+s.n, 0)/span).toFixed(1)} steps/s, ${(gaps.length/span).toFixed(0)} fps, longest gap between frames ${ms(Math.max(0,...gaps))} ms`,
        `  ${steps.length} samples over ${span.toFixed(0)} s, t ${(first.tick*.004).toFixed(3)} to ${(last.tick*.004).toFixed(3)}, ${last.cells} cells${last.leaf ? `, ${last.leaf}` : ''}`,
      ].join('\n')
    },
  }
}

export async function device() {
  let about = navigator.userAgent
  try {
    const d = await navigator.userAgentData.getHighEntropyValues(['model','platformVersion','fullVersionList'])
    const browser = d.fullVersionList.filter(b => !/not.*brand/i.test(b.brand)).map(b => `${b.brand} ${b.version}`).join(', ')
    about = [d.model, `${d.platform} ${d.platformVersion}`, browser].filter(Boolean).join(' · ')
  } catch {} // Only Chrome says more than the user agent.
  return `${about} · ${navigator.hardwareConcurrency} cores${navigator.deviceMemory ? ` · ${navigator.deviceMemory} GB or more` : ''} · ${innerWidth}×${innerHeight} at ${devicePixelRatio.toFixed(2)}x`
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true } catch {}
  const area = document.createElement('textarea')
  area.value = text
  document.body.append(area)
  area.select()
  const done = document.execCommand('copy')
  area.remove()
  return done
}
