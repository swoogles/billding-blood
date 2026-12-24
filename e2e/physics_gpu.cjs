// Run separately on WebGPU hardware. Compare fresh workers at equal tick
// counts; timing includes tree construction, transfers and integration.
const { run, check, until } = require('./harness.cjs')
run(async person => {
  const p = await person('physics')
  await until('ready', async () => (await p.locator('#stats').textContent()).includes('bodies'))
  await p.click('#play')
  for (const count of [10000,25000,50000,100000]) {
    const sample = await p.evaluate(async ({count,mobile}) => {
      const w = new Worker('/worker.js')
      const results = {}
      let reference, initial
      try {
        for (const solver of ['cpu','gpu']) {
          let frame
          const times = []
          for (let i=-1; i<12; i++) {
            const buffer = frame?.buffer
            const result = await new Promise((resolve,reject) => {
              w.onmessage = ({data}) => data.error ? reject(Error(data.error)) : resolve(data)
              w.onerror = e => reject(Error(e.message))
              w.postMessage({mobile,scene:'pair',count,reset:i<0,solver,theta:.85,steps:i<0?0:1,gravity:1,buffer},buffer?[buffer]:[])
            })
            if (i>=0 && solver === 'gpu' && result.backend !== 'WebGPU') throw Error('WebGPU unavailable or failed')
            frame = result.frame
            if (i<0) initial = frame.slice()
            if (i >= 3) times.push(result.ms)
            if (i === 0) {
              if (solver === 'cpu') reference = frame.slice()
              else {
                let error=0, delta=0
                for (let j=0; j<count; j++) for (let k=3; k<6; k++) {
                  const offset = 8*j+k
                  error += (frame[offset]-reference[offset])**2
                  delta += (reference[offset]-initial[offset])**2
                }
                results.relativeKickError = Math.sqrt(error/delta)
              }
            }
          }
          results[solver] = times.sort((a,b)=>a-b)[4]
        }
        return results
      } finally { w.terminate() }
    }, {count,mobile:!!process.env.MOBILE})
    console.log(count, sample)
    check('relative RMS velocity change error under 0.1%', sample.relativeKickError < .001)
  }
}, 120000)
