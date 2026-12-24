// A leader starts a piece's formations: from groups of dancers, over again, or from the uploaded plan.
const { run, sql, tap, tree, until, check, shot } = require('./harness.cjs')
const { sheet, upload } = require('./stage-reference.cjs')

run(async person => {
  sql(`INSERT INTO dance.cue_sheets (piece,body,updated_by) VALUES ('uprising','${JSON.stringify(sheet)}','test')`)
  const saved = () => JSON.parse(sql("SELECT COALESCE(body, 'null') FROM dance.stage_blocking WHERE piece='uprising'") || 'null')
  const p = await person('dance', 'admin@example.com', '/?show=music&piece=uprising')
  const panel = p.locator('#formations[open]'), form = p.locator('#form[open]')
  const view = async () => {
    await until('formations can be opened', async () => (await tree(p)).includes('View formations'))
    await tap(p, 'View formations')
  }

  await view()
  await form.waitFor()
  check('asks how to start', /Make formations/.test(await form.innerText()))
  await form.getByLabel('Groups').fill('Girls 3, Boys 2')
  await form.getByRole('button', { name: 'Make' }).click()
  await panel.locator('.moves').waitFor()
  check('everyone on the stage', await panel.locator('[data-dancer]').count() === 5)
  const made = saved()
  const sorted = o => JSON.stringify(Object.entries(o ?? {}).sort())
  check('numbered on, group by group', sorted(made.teams) === sorted({ Girls: [1, 2, 3], Boys: [4, 5] }), made.teams)
  check('in the first section', Object.keys(made.sections).join() === 'first')
  await shot(p, 'stage-started')

  // Starting over keeps names with their numbers.
  sql(`UPDATE dance.stage_blocking SET body = jsonb_set(body, '{names}', '{"1":"Sky","5":"Gone"}') WHERE piece='uprising'`)
  await panel.getByRole('button', { name: 'Close', exact: true }).click()
  await view()
  await panel.locator('.moves').waitFor()
  await panel.getByRole('button', { name: 'Start over…' }).click()
  await form.waitFor()
  check('with the groups as they are', await form.getByLabel('Groups').inputValue() === 'Girls 3, Boys 2')
  await form.getByLabel('Groups').fill('Everyone 4')
  await form.getByRole('button', { name: 'Start over' }).click()
  await until('started over', () => sorted(saved()?.teams) === sorted({ Everyone: [1, 2, 3, 4] }))
  check('names stay with numbers still there', JSON.stringify(saved().names) === JSON.stringify({ 1: 'Sky' }), saved().names)
  await panel.locator('.moves').waitFor()
  check('and it opens again', await panel.locator('[data-dancer]').count() === 4)
  await panel.getByRole('button', { name: 'Close', exact: true }).click()

  // From an upload, or only to look at it.
  sql(`DELETE FROM dance.stage_blocking WHERE piece='uprising';
       INSERT INTO dance.stage_plans (piece,body,updated_by) VALUES ('uprising','${JSON.stringify(upload)}','test')`)
  await view()
  await form.waitFor()
  await form.getByRole('button', { name: 'Just look' }).click()
  await panel.waitFor()
  check('the upload, to look at', await panel.locator('.moves').isHidden() && await panel.locator('[data-dancer]').count() === 3)
  await panel.getByRole('button', { name: 'Close', exact: true }).click()
  await view()
  await form.waitFor()
  await form.getByRole('button', { name: 'Make' }).click()
  await panel.locator('.moves').waitFor()
  const copied = saved()
  check('the upload, a section for each cue', sorted(copied.teams) === sorted(upload.teams) && Object.keys(copied.sections).sort().join() === 'first,last', copied)
})
