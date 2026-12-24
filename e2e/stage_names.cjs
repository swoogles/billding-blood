// Naming the dancers: a leader's names show on the stage at once, are kept with the draft, and reach the database
// without losing another leader's.
const { run, sql, tap, tree, until, check } = require('./harness.cjs')
const { blocking, sheet } = require('./stage-reference.cjs')

run(async person => {
  sql(`INSERT INTO dance.stage_blocking (piece,body,updated_by) VALUES ('uprising','${JSON.stringify(blocking)}','test');
       INSERT INTO dance.cue_sheets (piece,body,updated_by) VALUES ('uprising','${JSON.stringify(sheet)}','test')`)
  const names = () => JSON.parse(sql("SELECT body->'names' FROM dance.stage_blocking WHERE piece='uprising'"))
  const p = await person('dance', 'admin@example.com', '/?show=music&piece=uprising')
  const panel = p.locator('#formations[open]')
  const open = async () => {
    await until('formation viewer ready', async () => (await tree(p)).includes('View formations'))
    await tap(p, 'View formations')
    await panel.locator('.history').waitFor()
  }
  await open()
  await panel.getByRole('button', { name: 'More…' }).click()
  await panel.getByRole('button', { name: 'Names…' }).click()
  const form = p.locator('#form[open]')
  await form.waitFor()
  check('everyone, with the names they have', await form.getByLabel('A2 (#7)').inputValue() === 'Sky')
  await form.getByLabel('A1 (#2)').fill('  River ')
  await form.getByLabel('A2 (#7)').fill('')
  await form.getByRole('button', { name: 'Save' }).click()
  await until('saved', async () => { const n = names(); return n['2'] === 'River' && !('7' in n) })
  check('shows on the stage', /River/.test(await panel.locator('[data-dancer="2"] title').textContent()))

  // A blank slate: everyone in rows, in number order, as Scala's grid.
  const spots = () => JSON.parse(sql("SELECT body->'sections'->'first'->'spots' FROM dance.stage_blocking WHERE piece='uprising'"))
  await panel.getByRole('button', { name: 'Formation…' }).click()
  await p.getByRole('button', { name: 'Spread into grid · Everyone' }).click()
  await until('spread', async () => JSON.stringify(spots()) === JSON.stringify({ 2: [-4.5, 0], 7: [0, 0], 12: [4.5, 0] }))
  await panel.getByRole('button', { name: 'Undo', exact: true }).click()
  await until('and back', async () => JSON.stringify(spots()['7']) === '[0,1.5]')

  // Another leader renamed someone meanwhile: this draft stops, and keeps what was typed.
  sql(`UPDATE dance.stage_blocking SET body = jsonb_set(body, '{names}', '{"12":"Elsewhere"}') WHERE piece='uprising'`)
  await panel.getByRole('button', { name: 'More…' }).click()
  await panel.getByRole('button', { name: 'Names…' }).click()
  await form.waitFor()
  await form.getByLabel('B1 (#12)').fill('Mine')
  await form.getByRole('button', { name: 'Save' }).click()
  await until('the conflict is said', async () => /Changed by another leader/.test(await panel.locator('header small').innerText()))
  check("the other leader's names are kept", names()['12'] === 'Elsewhere')
})
