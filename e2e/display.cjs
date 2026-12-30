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
    await until('A–Z shows both sections', async () => {
      const t = await tree(p)
      return t.includes('Oranges') && t.includes('Bagels')
    })
    await shot(p, 'alphabetical')
    const fill = () => p.evaluate(() => {
      const el = document.querySelector('#progress-fill')
      return el.getBoundingClientRect().width / el.parentElement.clientWidth
    })
    check('starts empty', await fill() === 0)
    { const t = await tree(p); check('A–Z without headings, in order', !t.includes('Produce') && t.indexOf('Bagels') < t.indexOf('Oranges')) }
    await p.click('#apps button')
    check('no layout under Account', await p.getByLabel('Layout').count() === 0)
    const saved = p.waitForResponse(r => r.url().endsWith('/api/display') && r.request().method() === 'PUT')
    await p.getByLabel('Motion').selectOption('Playful')
    check('Playful saved', (await saved).ok())
    await p.click('#apps button')
    await tap(p, 'Start shopping')
    await until('aisle focuses on produce', async () => (await tree(p)).includes('Change section') && !(await tree(p)).includes('Bagels'))
    await tap(p, 'Change section')
    await p.locator('#form .picker').waitFor()
    check('picker shows both counts', await p.locator('#form .picker small', { hasText: '1 left' }).count() === 2)
    await p.click('#form [value=cancel]')
    await p.context().setOffline(true)
    await tap(p, 'Oranges')
    await until('advance to Bakery with undo still visible', async () =>
      (await tree(p)).includes('Bagels') && await p.isVisible('#undo') && (await p.innerText('#undo')).includes('Oranges'))
    await until('fill moves through intermediate widths', async () => { const n = await fill(); return n > 0 && n < .49 })
    await until('half full', async () => Math.abs(await fill() - .5) < .005)
    await shot(p, 'fold-closed')
    await tap(p, 'In cart')
    await until('completed section follows active sections', async () => (await tree(p)).includes('Completed sections\nProduce, complete'))
    check('a trip ends with Finish trip', (await tree(p)).includes('Finish trip'))
    await shot(p, 'undo')
    await tap(p, 'Bagels')
    await until('full with completion mark', async () => await fill() > .995 && await p.isVisible('#progress.complete'))
    await p.click('#undo button:text-is("Undo")')
    await until('undo reverses progress', async () => Math.abs(await fill() - .5) < .005)
    // Undo is one of the things Blood made easy: a drop in the bar opens its highlight, with its title the first time.
    await until('undo shines', () => p.isVisible('#shine'))
    check('the drop opens the highlight', /^http:\/\/highlights\.localhost:\d+\/\?show=you-can-see-what-changes$/.test(await p.getAttribute('#shine', 'href')))
    check('its title shows the first time', await p.evaluate(() => document.querySelector('#shine').classList.contains('telling')) && (await p.innerText('#shine .told')).includes('You can see which calls change things'))
    check('the Account button is still the first', (await p.getAttribute('#apps button', 'aria-label')).startsWith('Account'))
    await shot(p, 'shine')
    await p.click('#undo button:text-is("Undo")')
    await until('the title only once', () => p.evaluate(() => !document.querySelector('#shine').classList.contains('telling')))
    await until('empty again', async () => await fill() === 0)
    await until('offline undo returns to Produce', async () =>
      (await tree(p)).includes('○  Oranges') && !(await tree(p)).includes('Bagels') && !await p.isVisible('#undo'))
    await p.context().setOffline(false)
    await until('changes sync', async () => await p.evaluate(() => !localStorage.getItem('list.outbox')))
    check('restored on server', sql(`SELECT checked FROM list.items WHERE id='a${id}'`) === 'f')
    await tap(p, '⋯')
    await p.waitForSelector('#form.sheet[open]')
    await p.locator('#form').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    await shot(p, 'item-actions')
    await p.click('#form.sheet button:text-is("Move to another section")')
    await p.locator('#form').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    check('Bakery uses the second category color', await p.getByRole('button', { name: 'Bakery', exact: true }).evaluate(el => getComputedStyle(el).backgroundColor === 'rgb(255, 211, 151)'))
    await shot(p, 'move')
    await p.getByRole('button', { name: 'Frozen', exact: true }).click()
    const section = () => sql(`SELECT section FROM list.items WHERE id='a${id}'`)
    await until('move saved', () => section() === 'Frozen')
    await p.click('#undo button:text-is("Undo")')
    await until('undo saved', () => section() === 'Produce')
    await tap(p, 'Finish trip')
    await until('back in A–Z', async () => (await tree(p)).includes('Bagels') && !(await tree(p)).includes('Change section'))
    sql(`INSERT INTO list.items (id,list_id,name,key,section,added_by)
         SELECT 'f${id}'||n,'${id}','Ice '||n,'f${id}'||n,'Frozen','${email}' FROM generate_series(1,30) n`)
    await p.reload()
    await until('long shopping list', async () => (await p.innerText('#progress')).includes('32 left'))
    const offsets = await p.evaluate(async () => {
      const ink = document.getElementById('labels').getContext('2d')
      const draw = ink.fillText
      const positions = {}
      ink.fillText = function (text, x, y, w) {
        if (/Ice 1$/.test(text)) positions.heading = y
        if (text.includes('Bagels')) positions.item = y
        draw.call(this, text, x, y, w)
      }
      const samples = []
      for (const deltaY of [1, 32, 30, -30, -32, -1, 900, -900]) {
        delete positions.heading
        delete positions.item
        document.getElementById('surface').dispatchEvent(new WheelEvent('wheel', { deltaY }))
        if (deltaY !== 900) samples.push([positions.heading, positions.item, document.querySelector('[data-action=start]').getBoundingClientRect().top])
        await new Promise(requestAnimationFrame)
      }
      ink.fillText = draw
      return samples
    })
    check('heading and item follow each scroll immediately in both directions',
      offsets.every(([h, i], n) => [h, i].every((y, j) =>
        Math.abs(offsets[0][j] - y - [0, 32, 62, 32, 0, -1, -1][n]) < 1)), offsets)
    const bottom = await p.locator('#surface').evaluate(el => el.getBoundingClientRect().bottom)
    check('shopping action stays at the bottom while scrolling',
      offsets.every(([, , y]) => y === offsets[0][2] && y > bottom - 48), offsets)
    // Verify that the actual canvas row travels through multiple positions.
    await p.evaluate(() => {
      const ink = document.getElementById('labels').getContext('2d')
      const draw = ink.fillText.bind(ink)
      window.bagelRows = new Set()
      ink.fillText = (text, x, y, w) => {
        if (/Ice 1$/.test(text)) window.bagelRows.add(y)
        draw(text, x, y, w)
      }
    })
    await tap(p, 'Bagels')
    await until('row glides up in A–Z', () => p.evaluate(() => window.bagelRows.size >= 3), 1500)
    await p.click('#undo button:text-is("Undo")')
    await tap(p, 'Start shopping')
    await until('sections on a trip', async () => (await tree(p)).includes('Change section'))
    await p.reload()
    await until('the trip survives reload', async () => (await tree(p)).includes('Change section'))
    const other = await person('lines', email)
    const shared = await (await other.api('GET', '/api/display')).json()
    check('only motion shared across apps', shared.motion === 'Playful' && !shared.layout, shared)
    check('invalid layout rejected', (await p.api('PUT', '/api/display', { setting: 'layout', choice: 'Tiles' })).status() === 400)
  } finally {
    sql(`DELETE FROM auth.display_preferences WHERE email='${email}';
         DELETE FROM auth.grants WHERE email='${email}';
         DELETE FROM list.section_overrides WHERE key='${id}';
         DELETE FROM list.heads_ups WHERE trip_id IN (SELECT id FROM list.trips WHERE list_id='${id}');
         DELETE FROM list.check_events WHERE trip_id IN (SELECT id FROM list.trips WHERE list_id='${id}');
         DELETE FROM list.history WHERE list_id='${id}'; DELETE FROM list.trips WHERE list_id='${id}';
         DELETE FROM list.items WHERE list_id='${id}'; DELETE FROM list.lists WHERE id='${id}'`)
  }
})
