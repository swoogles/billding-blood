// A leader naming the dancers and spreading them out (once e2e/stage_names.cjs): names show on the stage and reach the server,
// a grid of everyone is undone, and a rename that meets another leader's stops without losing theirs. The formations are the
// Scala reference's.
const { HOME, has } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, LONG } = require('../../../e2e/harness.cjs')
const { blocking, sheet } = require('../../../e2e/stage-reference.cjs')

run(async person => {
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising';
    INSERT INTO dance.stage_blocking (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(blocking)}', 'test');
    INSERT INTO dance.cue_sheets (piece, body, updated_by) VALUES ('uprising', '${JSON.stringify(sheet)}', 'test')`)
  const names = () => JSON.parse(sql("SELECT body->'names' FROM dance.stage_blocking WHERE piece = 'uprising'"))
  const spots = () => JSON.parse(sql("SELECT body->'sections'->'first'->'spots' FROM dance.stage_blocking WHERE piece = 'uprising'"))
  const p = await person('dance', 'admin@example.com', `${HOME}?show=music&piece=uprising`)
  const panel = p.locator('#formations[open]'), form = p.locator('#form[open]')
  await until('the formations to open', has(p, 'View formations'), LONG)
  await p.getByRole('button', { name: 'View formations', exact: true }).click()
  await panel.locator('.history').waitFor()

  await panel.getByRole('button', { name: 'More…' }).click()
  await panel.getByRole('button', { name: 'Names…' }).click()
  await form.waitFor()
  check('everyone, with the names they have', await form.getByLabel('A2 (#7)').inputValue() === 'Sky')
  await form.getByLabel('A1 (#2)').fill('  River ')
  await form.getByLabel('A2 (#7)').fill('')
  await shot(p, 'dance-stage-names')
  await form.getByRole('button', { name: 'Save' }).click()
  await until('saved, trimmed, and a blank one gone', () => { const n = names(); return n['2'] === 'River' && !('7' in n) })
  check('shown on the stage', /River/.test(await panel.locator('[data-dancer="2"] title').textContent()))

  // A blank slate: everyone in a row, in number order.
  await panel.getByRole('button', { name: 'Formation…' }).click()
  await p.getByRole('button', { name: 'Spread into grid · Everyone' }).click()
  await until('spread', () => JSON.stringify(spots()) === JSON.stringify({ 2: [-4.5, 0], 7: [0, 0], 12: [4.5, 0] }))
  await panel.getByRole('button', { name: 'Undo', exact: true }).click()
  await until('and back', () => JSON.stringify(spots()['7']) === '[0,1.5]')

  // Another leader renamed someone meanwhile: this draft stops, and theirs is kept.
  sql(`UPDATE dance.stage_blocking SET body = jsonb_set(body, '{names}', '{"12":"Elsewhere"}') WHERE piece = 'uprising'`)
  await panel.getByRole('button', { name: 'More…' }).click()
  await panel.getByRole('button', { name: 'Names…' }).click()
  await form.waitFor()
  await form.getByLabel('B1 (#12)').fill('Mine')
  await form.getByRole('button', { name: 'Save' }).click()
  await until('the conflict is said', async () => /Changed by another leader/.test(await panel.locator('header small').innerText()))
  check("the other leader's name is kept", names()['12'] === 'Elsewhere')
  sql(`DELETE FROM dance.stage_blocking WHERE piece = 'uprising'; DELETE FROM dance.cue_sheets WHERE piece = 'uprising'`)
})
