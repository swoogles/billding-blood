const { run, sql, check, until, tree, tap } = require('./harness.cjs')

run(async person => {
  const p = await person('list.family', 'admin@example.com', '/?list=groceries')
  const name = 'Test Market'
  await until('locations available', async () => (await tree(p)).includes('Store locations'))
  await p.evaluate(() => {
    window.fixes = 0
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition(ok, fail, options) {
        if (options.maximumAge !== 0) throw Error('expected a fresh fix')
        window.fixes++
        ok({ coords: { latitude: 10 + window.fixes / 10000, longitude: 20, accuracy: 12 } })
      }
    } })
  })
  const choose = async label => {
    await tap(p, 'Store locations')
    await p.locator('#form.sheet').getByText(label, {exact: true}).click()
  }
  await choose('Save a store location')
  check('asking for a name reads no location', await p.evaluate(() => window.fixes === 0))
  await p.fill('dialog input', name)
  await p.click('dialog [value=ok]')
  const spot = `SELECT lat FROM list.stores WHERE name='${name}'`
  await until('saved store', () => sql(spot) === '10.0001')
  await choose('Use my location')
  await until('find matches the saved store', async () => (await p.innerText('#news')).includes(name))
  check('lookup leaves no new location behind', sql(spot) === '10.0001' && await p.evaluate(() => window.fixes === 2 && !JSON.stringify(localStorage).includes('10.0002')))
  const invalid = await p.api('PUT', '/api/stores/place', { store: name, lat: 10, lng: 20, accuracy: 501 })
  check('too vague to save', invalid.status() === 400 && sql(spot) === '10.0001')
  await choose('Saved store locations')
  await p.locator('dialog select').selectOption(name)
  await p.click('dialog [value=ok]')
  await until('forget the place, keep the store', () => sql(`SELECT lat IS NULL AND lng IS NULL FROM list.stores WHERE name='${name}'`) === 't')
})
