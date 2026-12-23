// What every app's browser test shares: a server on the local database, people signed in, and reading
// the canvas through its buttons. Needs Playwright, at PLAYWRIGHT if it isn't installed here;
// BROWSER=webkit runs it as Safari would, and SHOTS=<folder> keeps screenshots.
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), path = require('path')
const { spawn, execFileSync } = require('child_process')

const nap = ms => new Promise(r => setTimeout(r, ms))
const sql = q => execFileSync('psql', ['-Atqc', q, 'billding_blood'], { encoding: 'utf8' }).trim()
let server, log = '', bad = 0

async function up() {
  log = ''
  server = spawn('./out/billding', {
    cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATABASE_URL: `postgres://${process.env.USER}@127.0.0.1:5432/billding_blood?sslmode=disable`, AUTH_DEV_LOGIN: 'true', PORT: '8090', AUTH_ADMIN_EMAILS: 'admin@example.com,ana@example.com' },
  })
  for (const s of [server.stdout, server.stderr]) s.on('data', d => { log += d })
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null) break
    try { if ((await fetch('http://127.0.0.1:8090/__health')).ok) return } catch {}
    await nap(100)
  }
  throw Error('server not up: ' + log)
}
const down = () => new Promise(r => { server.once('exit', r); server.kill('SIGKILL') })

function check(what, ok, got) {
  if (!ok) bad++
  console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : JSON.stringify(got))
}
async function until(what, f, ms = 8000) {
  const began = Date.now()
  let v
  while (Date.now() - began < ms) {
    try { v = await f(); if (v) { check(`${what} (${Date.now() - began}ms)`, true); return v } } catch (e) { v = String(e).slice(0, 200) }
    await nap(60)
  }
  check(what, false, v)
}

// Runs `test(person)`, where `person(app host, email, path)` is a page signed in as them.
async function run(test) {
  try {
    await up()
    const b = await pw[process.env.BROWSER ?? 'chromium'].launch()
    await test(async (host, email, at = '/') => {
      const site = `http://${host}.localhost:8090`
      const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 })
      const p = await ctx.newPage()
      p.log = []
      p.on('console', m => { if (m.type() === 'error') p.log.push(m.text().slice(0, 220)) })
      p.on('pageerror', e => { p.log.push('PAGEERROR ' + e); check('no page errors', false, String(e)) })
      if (email) {
        await p.goto(`${site}/auth/signin?return=${encodeURIComponent(at)}`)
        await shot(p, 'sign-in')
        await p.fill('input[type=email]', email)
        await p.click('form button')
        await p.waitForURL(u => u.host.startsWith(host))
      } else await p.goto(site + at)
      p.site = site
      p.api = (method, path, data) => ctx.request.fetch(site + path, { method, data })
      return p
    })
    await b.close()
  } catch (e) { bad++; console.error('stopped:', e, log) }
  server?.kill('SIGKILL')
  console.log(bad ? `${bad} FAILED` : 'all good')
  process.exit(bad ? 1 : 0)
}

// Everything a screen reader is told: the words, then the buttons.
const tree = p => p.evaluate(() => [...document.querySelectorAll('#words *, #trouble')].map(e => e.textContent).join('\n') + '\n' + document.getElementById('access').innerText + [...document.querySelectorAll('#access [aria-label]')].map(e => e.getAttribute('aria-label')).join('\n'))
const tap = (p, name) => p.evaluate(n => {
  const e = [...document.querySelectorAll('#access *')].find(e => !e.children.length && ((e.getAttribute('aria-label') ?? '') + e.textContent).includes(n))
  if (!e) throw Error('no ' + n)
  e.click()
}, name)
const status = p => p.evaluate(() => { const e = document.getElementById('away'); return e.hidden ? '' : e.textContent })
const shot = (p, name) => process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null
const ready = p => until('service worker ready', () => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active))
const serverErrors = () => log.split('\n').filter(l => /"level":"error"/.test(l))

module.exports = { run, up, down, sql, nap, check, until, tree, tap, status, shot, ready, serverErrors }
