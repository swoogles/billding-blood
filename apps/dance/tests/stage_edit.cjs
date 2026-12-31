// A leader editing the formations (once e2e/stage_edit.cjs): a section started from the one before, undone and redone on the
// server; a drag on the pad saved once, when it ends; moves made with no connection kept through a reload and sent in order on
// reconnecting; and a move another leader changed meanwhile stopping the draft, which is kept. The formations are the Scala
// reference's.
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, down, up, shot, ready, LONG } = require('../../../e2e/harness.cjs')
const { blocking, sheet } = require('../../../e2e/stage-reference.cjs')

run(async person => {
  const cues = { ...sheet, cues: [...sheet.cues, { id: 'encore', name: 'Encore', at: 16 }] }
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(cues)}', 'test')`)
  const saved = () => JSON.parse(sql("SELECT body FROM dance.stage_blocking WHERE piece = 'uprising'")).sections
  const p = await person('dance', 'admin@example.com', `${HOME}?show=music&piece=uprising`)
  const panel = p.locator('#formations[open]')
  const open = async (editing = true) => {
    await until('the formations to open', has(p, 'View formations'), LONG)
    await p.getByRole('button', { name: 'View formations', exact: true }).click()
    await (editing ? panel.locator('.history') : panel).waitFor()
  }
  const btn = name => panel.getByRole('button', { name, exact: true })
  const part = name => panel.getByText(name, { exact: true }).first().click()
  const sky = panel.locator('[data-dancer="7"]')
  const at = (x, y) => until(`Sky at ${x},${y}`, async () => await sky.getAttribute('transform') === `translate(${x} ${y})`)
  await ready(p)
  await open()

  // A new section, from the one before, and back and forth on the server.
  await part('Encore')
  await btn('Start section…').click()
  await p.getByRole('button', { name: /Copy previous · Finish/ }).click()
  await until('a new section with everyone where they were', () => saved().encore?.counts === 8 && JSON.stringify(saved().encore.spots) === JSON.stringify(blocking.sections.last.spots))
  await btn('Undo').click()
  await until('Undo takes away only the new section', () => !saved().encore && !!saved().last)
  await btn('Redo').click()
  await until('Redo makes it again', () => saved().encore?.counts === 8)

  // A drag on the pad moves Sky as it goes, and is saved once, when it ends.
  await part('Start')
  await sky.click()
  await btn('More…').click()
  await btn('Pad settings').click()
  await p.getByLabel('Fast swipes go further').uncheck()
  await p.locator('.pad-settings button').click()
  const puts = []
  p.on('request', r => { if (r.method() !== 'GET' && r.url().endsWith('/positions')) puts.push(r) })
  const pad = panel.locator('.pad'), box = await pad.boundingBox()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * .625, box.y + box.height / 2, { steps: 6 })
  await at(1, 1.5)
  check('nothing sent while dragging', puts.length === 0, puts.length)
  await p.mouse.up()
  await until('the drag reaches the server', () => saved().first.spots['7'][0] === 1)
  await panel.getByText('Saved', { exact: true }).waitFor()
  check('sent once', puts.length === 1, puts.length)
  await shot(p, 'dance-stage-edit')

  // With no connection, moves wait on the device, through a reload, and go in order once it's back.
  await down()
  await part('Finish')
  await at(0, 1.5)
  await pad.press('ArrowDown')
  await at(0, 2)
  await panel.getByText('1 waiting to sync').waitFor()
  await p.reload()
  await open()
  await part('Finish')
  await at(0, 2)
  check('not on the server yet', saved().last.spots['7'][1] === 1.5)
  await shot(p, 'dance-stage-offline')
  await up()
  await p.evaluate(() => dispatchEvent(new Event('online')))
  await until('sent on reconnecting', () => saved().last.spots['7'][1] === 2, LONG)
  await panel.getByText('Saved', { exact: true }).waitFor()
  check('and the drag before it kept', saved().first.spots['7'][0] === 1)

  // Another leader moved Sky meanwhile: undoing over that stops, and the draft is kept on the device.
  sql(`UPDATE dance.stage_blocking SET body = jsonb_set(body, '{sections,last,spots,7}', '[1,1]') WHERE piece = 'uprising'`)
  await btn('Undo').click()
  await panel.getByText(/Changed by another leader/).waitFor()
  check("the other leader's move stays", JSON.stringify(saved().last.spots['7']) === '[1,1]')
  await p.reload()
  await open(false)
  await panel.getByText(/Draft kept here/).waitFor()
  await btn('Review draft').click()
  await p.getByText('Back up and reopen', { exact: true }).click()
  await btn('Drafts').waitFor()
  await part('Finish')
  await at(1, 1)
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising'`)
})
