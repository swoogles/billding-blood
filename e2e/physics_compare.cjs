// Compare two builds with the same worker ABI. Save out/physics.wasm before editing,
// rebuild, then BROWSER=webkit node e2e/physics_compare.cjs path/to/older.wasm.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const http = require('node:http')
const pw = require(process.env.PLAYWRIGHT ?? 'playwright')

async function compare() {
  const sources = [process.argv[2], 'out/physics.wasm'].map(file => fs.readFileSync(file))
  const worker = fs.readFileSync('web/apps/physics/worker.js', 'utf8'), loader = fs.readFileSync('web/wasm.js', 'utf8')
  const server = http.createServer((req,res) => {
    if (req.url === '/') return res.writeHead(200, {'Content-Type':'text/html'}).end('<title>Physics comparison</title>')
    if (req.url === '/wasm.js') return res.writeHead(200, {'Content-Type':'text/javascript'}).end(loader)
    const match = /^\/([01])\.(js|wasm)$/.exec(req.url)
    if (!match) return res.writeHead(404).end()
    const [, id, ext] = match
    if (ext === 'js') return res.writeHead(200, {'Content-Type':'text/javascript'}).end(worker.replace('/physics.wasm', `/${id}.wasm`))
    res.writeHead(200, {'Content-Type':'application/wasm'}).end(sources[id])
  })
  const browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  try {
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    for (const [count,theta,merging] of [[10000,.85,false],[25000,.85,false],[25000,.5,false],[25000,.85,true]]) {
      const result = await page.evaluate(async settings => {
        const workers = [new Worker('/0.js'),new Worker('/1.js')]
        const times = [[],[]], frames = []
        try {
          for (let tick = 0; tick < 21; tick++) {
            for (const i of tick%2 ? [0,1] : [1,0]) {
              const w = workers[i], buffer = frames[i]?.frame.buffer
              frames[i] = await new Promise((resolve,reject) => {
                w.onerror = e => reject(Error(e.message))
                w.onmessage = ({data}) => data.error ? reject(Error(data.error)) : resolve(data)
                w.postMessage({...settings,reset:tick===0,scene:'pair',steps:1,gravity:1,buffer},buffer?[buffer]:[])
              })
              if (tick >= 4) times[i].push(frames[i].ms)
            }
            const [a,b] = frames
            if (a.count !== b.count || a.cells !== b.cells || a.merges !== b.merges) return { mismatch:tick }
            for (let j=0; j<a.count*8; j++) if (a.frame[j] !== b.frame[j]) return { mismatch:tick, offset:j }
          }
          return { medianMs:times.map(t => t.sort((a,b)=>a-b)[8]) }
        } finally { workers.forEach(w => w.terminate()) }
      }, {count,theta,merging})
      assert.equal(result.mismatch, undefined, JSON.stringify(result))
      console.log({count,theta,merging,...result})
    }
  } finally { server.close(); await browser.close() }
}
compare().catch(error => { console.error(error); process.exitCode = 1 })
