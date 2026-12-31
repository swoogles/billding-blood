// The TRMNL page, for looking at: signed in as an admin, one claimed display that has woken, a message up, at 390×760 and
// 1180×760. At its top, scrolled to its screens, and with a form open. Writes <dir>/<width>[-<what>].png and <dir>/index.html
// laying them out by width.
//   node apps/trmnl/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/trmnl/tests/shots.cjs <dir>
const { HOME } = require('../../../e2e/next.cjs')('trmnl')
const { run, sql, until, PORT } = require('../../../e2e/harness.cjs')
const fs = require('fs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]], AT = `http://trmnl.localhost:${PORT}`

run(async person => {
  fs.mkdirSync(dir, { recursive: true })
  sql('TRUNCATE trmnl.devices, trmnl.settings')
  const setup = await (await fetch(`${AT}/api/setup`, { headers: { ID: 'AA:BB:CC:00:11:22', 'FW-Version': '1.5.0', Model: 'og' } })).json()
  const wake = () => fetch(`${AT}/api/display`, { headers: { 'Access-Token': setup.api_key, ID: 'AA:BB:CC:00:11:22', 'FW-Version': '1.5.0', 'Battery-Voltage': '3.9', RSSI: '-65', Width: '800', Height: '480' } })
  await wake()
  const p = await person('trmnl', 'admin@example.com', HOME)
  await p.api('POST', `/api/devices/${setup.friendly_id}/claim`)
  await p.api('POST', '/api/message', { text: 'Back at six' })
  await wake()
  const shots = []
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height })
    await p.goto(AT + HOME)
    await until(`at ${width}`, () => p.evaluate(() => (document.querySelector('main')?.textContent ?? '').includes('Back at six')), 10_000)
    await p.waitForTimeout(1200)
    const shot = async what => { const f = `${width}${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); return f }
    const files = [await shot('')]
    await p.locator('figure').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(600)
    files.push(await shot('-screens'))
    await p.getByRole('button', { name: 'Change Groceries', exact: true }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Change when it shows' }).click(); await p.waitForTimeout(400)
    files.push(await shot('-when'))
    shots.push({ width, files })
  }
  const cell = f => `<figure><img src="${f}" width="390"><figcaption>${f}</figcaption></figure>`
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><title>TRMNL</title><style>body{font:14px system-ui;display:grid;gap:24px}div{display:flex;gap:16px;flex-wrap:wrap;align-items:start}img{border:1px solid #ccc;height:auto}</style>
${SIZES.map(([w]) => `<h2>${w} px</h2><div>${shots.filter(x => x.width === w).flatMap(x => x.files).map(cell).join('')}</div>`).join('\n')}`)
  console.log(`${dir}/index.html`)
})
