const { run, sql, tap, tree, check, until, shot } = require('./harness.cjs')

run(async person => {
  const id = `display${Date.now()}`, email = `${id}@example.com`
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${email}', 'all', 'test')`)
  try {
    sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','Market','shopping');
         INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES
           ('a${id}','${id}','Oranges','${id}','Produce','${email}'),
           ('b${id}','${id}','Bagels','b${id}','Bakery','${email}')`)
    const p = await person('list.family', email, `/?list=${id}`)
    p.setDefaultTimeout(5000)
    await until('scan shows both sections', async () => {
      const t = await tree(p)
      return t.includes('Oranges') && t.includes('Bagels')
    })
    await shot(p, 'scan')
    await p.click('#apps button')
    for (const [label, choice] of [['Motion', 'Playful'], ['Layout', 'Aisle']]) {
      const saved = p.waitForResponse(r => r.url().endsWith('/api/display') && r.request().method() === 'PUT')
      await p.getByLabel(label).selectOption(choice)
      check(`${choice} saved`, (await saved).ok())
    }
    await p.click('#apps button')
    await until('aisle focuses on produce', async () => (await tree(p)).includes('Change section') && !(await tree(p)).includes('Bagels'))
    await p.context().setOffline(true)
    await tap(p, 'Oranges')
    await until('advance to Bakery with undo still visible', async () =>
      (await tree(p)).includes('Bagels') && await p.isVisible('#undo') && (await p.innerText('#undo')).includes('Oranges'))
    await shot(p, 'undo')
    await p.click('#undo button:text-is("Undo")')
    await until('offline undo returns to Produce', async () =>
      (await tree(p)).includes('○  Oranges') && !(await tree(p)).includes('Bagels') && !await p.isVisible('#undo'))
    await p.context().setOffline(false)
    await until('both changes sync', async () => await p.evaluate(() => !localStorage.getItem('list.outbox')))
    check('restored on server', sql(`SELECT checked FROM list.items WHERE id='a${id}'`) === 'f')
    await tap(p, 'Move')
    await p.locator('#form').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    check('Bakery uses the second category color', await p.getByRole('button', { name: 'Bakery', exact: true }).evaluate(el => getComputedStyle(el).backgroundColor === 'rgb(255, 211, 151)'))
    await shot(p, 'move')
    await p.getByRole('button', { name: 'Frozen', exact: true }).click()
    const section = () => sql(`SELECT section FROM list.items WHERE id='a${id}'`)
    await until('move saved', () => section() === 'Frozen')
    await p.click('#undo button:text-is("Undo")')
    await until('undo saved', () => section() === 'Produce')
    await p.reload()
    await until('layout survives reload', async () => (await tree(p)).includes('Change section'))
    const other = await person('lines', email)
    const shared = await (await other.api('GET', '/api/display')).json()
    check('only motion shared across apps', shared.motion === 'Playful' && !shared.layout, shared)
    check('invalid layout rejected', (await p.api('PUT', '/api/display', { setting: 'layout', choice: 'Tiles' })).status() === 400)
  } finally {
    sql(`DELETE FROM auth.display_preferences WHERE email='${email}';
         DELETE FROM auth.grants WHERE email='${email}';
         DELETE FROM list.section_overrides WHERE key='${id}';
         DELETE FROM list.items WHERE list_id='${id}'; DELETE FROM list.lists WHERE id='${id}'`)
  }
})
