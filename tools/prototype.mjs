// node tools/prototype.mjs path/to/sketch.html
// The LaunchAgent runs a copy of this file with --serve, independent of worktrees.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const site = path.join(homedir(), 'Library/Application Support/billding-prototypes/site')
const page = name => /^[a-z0-9][a-z0-9_-]*\.html$/.test(name) && name !== 'index.html'
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function index() {
  const pages = fs.readdirSync(site, { withFileTypes: true })
    .filter(f => f.isFile() && page(f.name))
    .map(({ name }) => {
      const file = path.join(site, name)
      const title = /<title>([^<]+)<\/title>/i.exec(fs.readFileSync(file, 'utf8'))?.[1] || name
      return { name, title, time: fs.statSync(file).mtimeMs }
    }).sort((a, b) => b.time - a.time)
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prototypes</title><link rel="stylesheet" href="/next/theme.css">
<style>
body{margin:3rem auto;padding:0 1rem;max-width:36rem;background:var(--paper);color:var(--plum);font:17px/1.4 system-ui}
a{display:block;margin:.8rem 0;padding:1rem;color:inherit;background:var(--card);border:2px solid;border-radius:14px;box-shadow:0 3px;text-decoration:none;font-weight:650}
small{display:block;font-weight:400;color:var(--soft);margin-top:.4rem}a:focus-visible,a:hover{background:var(--sun)}
</style><h1>Prototypes</h1><nav>${pages.map(p =>
    `<a href="/${p.name}">${escape(p.title)}<small>${p.name} · ${new Date(p.time).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</small></a>`
  ).join('')}</nav></html>`
}

function serve(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
  const name = req.url.split('?')[0].slice(1)
  const theme = name === 'next/theme.css'
  try {
    if (name && !theme && !page(name)) return res.writeHead(404).end()
    const file = path.join(site, name)
    if (name && !fs.lstatSync(file).isFile()) return res.writeHead(404).end()
    const body = name ? fs.readFileSync(file) : index()
    res.writeHead(200, { 'Content-Type': `${theme ? 'text/css' : 'text/html'}; charset=utf-8` }).end(body)
  } catch { res.writeHead(404).end() }
}

function publish(name, body) {
  const tmp = path.join(site, `.${randomUUID()}`)
  fs.writeFileSync(tmp, body, { mode: 0o600 })
  fs.renameSync(tmp, path.join(site, name))
}

const file = process.argv[2], name = path.basename(file || '')
if (file === '--serve') {
  createServer(serve).listen(18443, '127.0.0.1')
} else if (process.argv.length !== 3 || !page(name)) {
  console.error('Usage: node tools/prototype.mjs path/to/sketch.html (lowercase letters, digits, - or _, except index.html)')
  process.exitCode = 1
} else {
  const { themeCss } = await import('./theme.mjs')
  const { Self } = JSON.parse(execFileSync('tailscale', ['status', '--json'], { encoding: 'utf8' }))
  const url = `https://${Self.DNSName.replace(/\.$/, '')}:8443/${name}`
  const html = fs.readFileSync(file)
  fs.mkdirSync(path.join(site, 'next'), { recursive: true, mode: 0o700 })
  publish('next/theme.css', themeCss())
  publish(name, html)
  console.log(url)
}
