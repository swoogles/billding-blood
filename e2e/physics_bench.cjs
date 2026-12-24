// Run individually, e.g. BROWSER=webkit node e2e/physics_bench.cjs.
// Compare the same initial encounter on every run, independent of display refresh.
const { run, until } = require('./harness.cjs')

run(async person => {
  const page = await person('physics')
  await until('ready', async () => (await page.locator('#stats').textContent()).includes('bodies'))
  await page.click('#play')
  for (const count of [1536, 4000, 10000, 25000]) {
    for (const theta of [.5, .85]) {
      const result = await page.evaluate(async ({ count, theta }) => {
        const worker = new Worker('/worker.js')
        const times = []
        let buffer
        try {
          for (let i = 0; i < 25; i++) {
            const data = await new Promise((resolve, reject) => {
              worker.onmessage = ({ data }) => data.error ? reject(Error(data.error)) : resolve(data)
              worker.onerror = e => reject(Error(e.message))
              worker.postMessage({ count, theta, buffer, gravity: 1, scene: 'pair', steps: 1, reset: i === 0 }, buffer ? [buffer] : [])
            })
            buffer = data.frame.buffer
            if (i >= 5) times.push(data.ms)
          }
        } finally { worker.terminate() }
        times.sort((a,b) => a-b)
        return { count, theta, medianMs: (times[9]+times[10])/2, p95Ms: times[18] }
      }, { count, theta })
      console.log(result)
    }
  }
}, 120000)
