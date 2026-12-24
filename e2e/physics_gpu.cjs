// Errors are RMS against every pair summed directly, for 300 bodies. Run separately on WebGPU hardware. Compare fresh workers at equal tick
// counts; timing includes tree construction, transfers and integration.
const { run, check, until } = require('./harness.cjs')
run(async person => {
  const p = await person('physics')
  await until('ready', async () => (await p.locator('#stats').textContent()).includes('bodies'))
  await p.click('#play')
  const runs = [10000,25000,50000,100000].map(count => ['pair',count,.85])
  for (const scene of ['pair','disk','collapse']) for (const theta of [.5,.85]) runs.push([scene,50000,theta])
  for (const [scene,count,theta] of runs) {
    const sample = await p.evaluate(async ({scene,count,theta,mobile}) => {
      const w = new Worker('/worker.js')
      const results = {}
      let exact, initial
      try {
        for (const solver of ['cpu','gpu']) {
          let frame
          const times = []
          for (let i=-1; i<12; i++) {
            const buffer = frame?.buffer
            const result = await new Promise((resolve,reject) => {
              w.onmessage = ({data}) => data.error ? reject(Error(data.error)) : resolve(data)
              w.onerror = e => reject(Error(e.message))
              w.postMessage({mobile,scene,count,reset:i<0,solver,theta,steps:i<0?0:1,gravity:1,buffer},buffer?[buffer]:[])
            })
            if (i>=0 && solver === 'gpu' && result.backend !== 'WebGPU') throw Error('WebGPU unavailable or failed')
            frame = result.frame
            if (i<0 && !exact) {
              initial = frame.slice()
              exact = new Map()
              for (let s=0; s<300; s++) {
                const j = Math.floor(s*count/300)*8, a = [0,0,0]
                for (let b=0; b<count*8; b+=8) {
                  const d = [0,1,2].map(k => initial[b+k]-initial[j+k])
                  const r = d[0]*d[0]+d[1]*d[1]+d[2]*d[2]+.0004
                  for (let k=0; k<3; k++) a[k] += d[k]*initial[b+6]/(r*Math.sqrt(r))
                }
                exact.set(j,a)
              }
            }
            if (i >= 3) times.push(result.ms)
            if (i === 0) {
              let error=0, total=0
              for (const [j,a] of exact) for (let k=0; k<3; k++) {
                error += ((frame[j+3+k]-initial[j+3+k])/.004 - a[k])**2
                total += a[k]**2
              }
              results[solver+'Error'] = Math.sqrt(error/total)
            }
          }
          results[solver] = times.sort((a,b)=>a-b)[4]
        }
        return results
      } finally { w.terminate() }
    }, {scene,count,theta,mobile:!!process.env.MOBILE})
    console.log(scene, count, theta, JSON.stringify(sample))
    check('the GPU is at least as close to exact gravity as the CPU', sample.gpuError < sample.cpuError*1.05)
  }
}, 120000)
