// Both DistributedDiscussions side by side, for looking at: someone's own page and a discussion with its episode and turns, at 390×760
// and 1180×760, signed in, on the same made-up data, plus the preview's name form. Writes <dir>/{current,preview}-<width>-<what>.png and
// <dir>/index.html pairing them.
//   node apps/discuss/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/discuss/tests/shots.cjs <dir>
process.env.WEB_DIR ??= 'out/discuss-preview/dist'
const pw = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs')
const h = require('../../../e2e/harness.cjs')
const dir = process.argv[2]
if (!dir) { console.error('where: a folder'); process.exit(2) }
const SIZES = [[390, 760], [1180, 760]]
const id = k => `00000000-0000-4000-8000-0000000d15${k}`
const TALK = id('01'), ANA = id('11'), BO = id('12'), ONE = id('21'), TWO = id('22')
const forget = `DELETE FROM distributed_discussion.segments WHERE discussion_id = '${TALK}'; DELETE FROM distributed_discussion.discussion_participants WHERE discussion_id = '${TALK}';
  DELETE FROM distributed_discussion.invite_links WHERE discussion_id = '${TALK}'; DELETE FROM distributed_discussion.discussions WHERE id = '${TALK}'`

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  h.sql(`${forget};
    INSERT INTO distributed_discussion.participants (id, email, display_name) VALUES ('${ANA}', 'ana@example.com', 'Ana Luna'), ('${BO}', 'bo@shots.example.com', 'Bo')
      ON CONFLICT (email) DO UPDATE SET display_name = excluded.display_name;
    INSERT INTO distributed_discussion.discussions (id, topic, creator_id) VALUES ('${TALK}', 'Tea or coffee, and why it matters', '${ANA}');
    INSERT INTO distributed_discussion.discussion_participants (discussion_id, participant_id) VALUES ('${TALK}', '${ANA}'), ('${TALK}', '${BO}');
    INSERT INTO distributed_discussion.segments (id, discussion_id, participant_id, duration_seconds, storage_key, state, created_at) VALUES
      ('${ONE}', '${TALK}', '${ANA}', 24.5, '${TALK}/${ONE}.webm', 'ready', '2026-12-22T17:30:00Z'), ('${TWO}', '${TALK}', '${BO}', 18, '${TALK}/${TWO}.webm', 'waiting', '2026-12-22T17:34:00Z')`)
  await h.up()
  const site = `http://discuss.localhost:${h.PORT}`, browser = await pw[process.env.BROWSER ?? 'chromium'].launch()
  const pairs = []
  try {
    for (const [width, height] of SIZES) {
      for (const [which, base, ready] of [['current', '/', '#words'], ['preview', '/next/index.html', 'main']]) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, timezoneId: 'America/Denver' })
        const p = await ctx.newPage()
        const files = []
        const shot = async what => { const f = `${which}-${width}-${what}.png`; await p.screenshot({ path: `${dir}/${f}` }); files.push(f) }
        const open = async (path, words) => {
          await p.goto(`${site}${path}`)
          await p.waitForFunction(([where, words]) => (document.querySelector(where)?.textContent ?? '').includes(words), [ready, words], { timeout: 10_000 })
          await p.waitForTimeout(800)
        }
        await p.goto(`${site}/auth/signin?return=${encodeURIComponent(base)}`)
        await p.fill('form[action^="/dev-login"] input', 'ana@example.com')
        await p.click('form[action^="/dev-login"] button')
        await p.waitForURL(u => u.pathname === base)
        await open(base, 'Tea or coffee')
        await shot('home')
        if (which === 'preview') {
          await p.getByRole('button', { name: 'Change' }).click()
          await p.waitForTimeout(200)
          await shot('name')
        }
        await open(`${base}?talk=${TALK}`, 'Turns')
        await shot('talk')
        pairs.push({ width, which, files })
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    await h.down()
    h.sql(forget)
  }
  const row = w => pairs.filter(p => p.width === w).map(p => p.files.map(f => `<figure><img src="${f}" width="${Math.min(w, 600)}"><figcaption>${f}</figcaption></figure>`).join('')).join('')
  fs.writeFileSync(`${dir}/index.html`, `<!doctype html><meta charset="utf-8"><title>DistributedDiscussion, side by side</title><style>body{font:14px system-ui;display:grid;gap:24px}section{display:flex;gap:16px;align-items:start;overflow-x:auto}img{border:1px solid #ccc}</style>${SIZES.map(([w]) => `<h2>${w} px</h2><section>${row(w)}</section>`).join('')}`)
  console.log(`${dir}/index.html`)
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
