// A dancer's formations, as a leader of the piece sees them (only leaders open formations) (once e2e/stage_paths.cjs, stage_play.cjs): the walk into a formation with a warning where two pass
// close, the paths, which one they are standing out on every visit, a printout, and the formations played on the song's clock,
// stopping on the one danced then.
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, LONG } = require('../../../e2e/harness.cjs')

const stage = { half_width: 7, half_depth: 5, wing: 2 }
const blocking = { stage, teams: { A: [1, 2], B: [3] }, sections: {
  first: { spots: { 1: [-2, 0], 2: [2, .2], 3: [0, -4] }, subs: [{ at: 4, spots: { 1: [2, 0], 2: [-2, .2], 3: [0, -4] } }, { at: 16, spots: { 1: [2, 0], 2: [-2, .2], 3: [0, 4] } }] },
} }
const sheet = { bpm: 120, firstBeat: 0, leadIn: 8, cues: [{ id: 'first', at: 0, name: 'Start' }] }

run(async person => {
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(sheet)}', 'test');
    INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', 'paths@example.com', 'test') ON CONFLICT DO NOTHING`)
  const p = await person('dance', 'paths@example.com', `${HOME}?show=music&piece=uprising`)
  const dialog = p.locator('#formations[open]')
  const open = async () => {
    await until('the formations to open', has(p, 'View formations'), LONG)
    await p.getByRole('button', { name: 'View formations', exact: true }).click()
    await dialog.waitFor()
  }
  const small = () => dialog.locator('nav small').innerText()
  await open()
  check('the song time of each', /1 of 3 · 0:00/.test(await small()), await small())

  // The walk to the next, and who passes close on the way.
  const warning = dialog.locator('.close-passes')
  check('nothing close where they start', await warning.isHidden())
  await p.keyboard.press('ArrowRight')
  await until('the crossing is said', async () => /A1 \(#1\) and A2 \(#2\) pass 0\.2 apart/.test(await warning.innerText()))
  check('and marked where it happens', await dialog.locator('.warned circle').count() === 1)
  await dialog.getByText('Paths').click()
  check('a path for each who walks', await dialog.locator('.trails line').count() === 2)
  await warning.getByRole('button', { name: 'Select them' }).click()
  await dialog.getByText('2 selected').waitFor()
  await shot(p, 'dance-stage-paths')

  // Which one they are stands out, and still does next time.
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByLabel('Which one are you?').selectOption('2')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await until('their dot stands out', async () => /\bme\b/.test(await dialog.locator('[data-dancer="2"]').getAttribute('class')))
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await open()
  check('and still does', await dialog.locator('[data-dancer="2"]').getAttribute('class') === 'me')
  check('with the paths still on', await dialog.getByLabel('Paths').isChecked())

  // On paper: a map of every formation, with who's who.
  await dialog.getByRole('button', { name: 'More…' }).click()
  await dialog.getByRole('button', { name: 'Print', exact: true }).click()
  const printed = await (await p.waitForFunction(() => {
    const doc = document.querySelector('#formations iframe')?.contentDocument
    return doc?.querySelectorAll('section').length ? [doc.querySelectorAll('section svg').length, doc.querySelector('ul').textContent] : null
  })).jsonValue()
  check("a map for each formation, and who's who", printed[0] === 3 && /A1/.test(printed[1]) && /B1/.test(printed[1]), printed)

  // Played on the song's clock, with no song on the page: the walk to B is between 2 and 3 s in.
  await dialog.getByRole('button', { name: 'Play from here' }).click()
  await until('they walk to B', async () => /walking to Start B/.test(await small()), LONG)
  await until('the strip follows them there', async () =>
    /^BCount 4/.test(await dialog.getByRole('group', { name: 'Section formations' }).locator('[aria-current]').textContent()), LONG)
  await dialog.getByRole('button', { name: 'Stop playing' }).click()
  await until('stopping leaves the one danced then', async () => /2 of 3/.test(await small()))
  await dialog.getByRole('button', { name: 'Play from here' }).click()
  await dialog.getByRole('button', { name: 'Stop playing' }).waitFor()
  await p.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  check('closing while it plays stops it', !(await p.locator('#formations[open]').count()))
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising'`)
})
