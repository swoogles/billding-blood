// Serves the pilot's files on an address of their own, so its service worker and caches never meet the apps' own.
// As server/assets.blood serves the apps: the gzipped copy when the browser takes it, and "no-cache".
//   node apps/highlights/serve.cjs [port]        then open the address it says
const http = require('http'), fs = require('fs'), path = require('path')

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }

const SIGNED_OUT = JSON.stringify({ who: '', admin: '', home: 'https://billdingsoftware.com/', claude: '', ask: '', asking: 0, alerts: '', apps: [] })

/** Serves `dir` on 127.0.0.1 at `port` (0 for any free one). `close()` stops it at once, open connections and all. */
function serve(dir, port = 0) {
  const server = http.createServer((q, r) => {
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname)
    // What the server tells the menu (server/menu.blood) for someone signed out, with no other apps to list.
    if (name === '/api/apps') return r.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(SIGNED_OUT)
    const file = path.join(dir, name === '/' ? 'index.html' : name)
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory() || file.endsWith('.gz')) return r.writeHead(404).end()
    const zipped = /\bgzip\b/.test(q.headers['accept-encoding'] ?? '') && fs.existsSync(`${file}.gz`)
    r.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache', ...(zipped ? { 'content-encoding': 'gzip' } : {}) })
    r.end(q.method === 'HEAD' ? undefined : fs.readFileSync(zipped ? `${file}.gz` : file))
  })
  return new Promise(done => server.listen(port, '127.0.0.1', () => done({
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(r => { server.close(r); server.closeAllConnections() }),
  })))
}

module.exports = { serve }

if (require.main === module) {
  serve(path.resolve(__dirname, '../../out/highlights-preview/site'), Number(process.argv[2] ?? 8791)).then(s => console.log(`Highlights pilot at ${s.url}`))
}
