// Hali in a browser: adding photos from a phone, seeing them big, taking one out, and that nobody else gets in.
const { held, run, check, until, tree, tap, shot, serverErrors } = require('./harness.cjs')

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

run(async person => {
  const stranger = await person('hali', 'fam@example.com')
  await until('somebody else is turned away', () => stranger.url().includes('/ask'))
  check('and so is what they ask for', (await stranger.api('GET', '/api/hali')).status() === 403)

  const p = await person('hali', 'admin@example.com')
  await until('an empty album', has(p, 'Hali', 'No photos yet'))
  await shot(p, 'hali-empty')
  const picture = { name: 'sunset.png', mimeType: 'image/png', buffer: await p.screenshot() }
  await p.locator('#actions button', { hasText: 'Add photos' }).click()
  await p.setInputFiles('dialog input[type=file]', [picture, picture])
  await p.click('dialog [value=ok]')
  await until('both are in', has(p, '2 favorites'), 15_000)
  await until('and showing', () => p.evaluate(() => [...document.querySelectorAll('#native img.photo')].filter(i => i.complete && i.naturalWidth > 100).length === 2))
  await shot(p, 'hali-photos')
  check('kept in the bucket, with the album beside them', [...held.keys()].filter(k => k.includes('hali/photos/')).length === 2 && [...held.keys()].some(k => k.endsWith('hali/album.json')))

  const album = await (await p.api('GET', '/api/hali')).json()
  check('newest first', album.photos.length === 2 && album.photos[0].at >= album.photos[1].at, album)
  check('not something else', (await p.api('POST', '/api/hali/photos', { kind: 'text/html', size: 5 })).status() === 400)
  check("nor one that didn't arrive", (await p.api('PUT', `/api/hali/photos/${'0'.repeat(32)}`, { kind: 'image/png', size: 5 })).status() === 400)
  const sly = (await p.api('GET', '/api/hali/photos/..%2Falbum.json')).status()
  check('nor a key of its own making', sly >= 400 && sly < 500, sly)

  await tap(p, 'See it big')
  await until('it opens', () => p.evaluate(() => document.querySelector('#photos img')?.complete && document.querySelector('#photos img').naturalWidth > 100))
  await p.click('#photos button')

  await p.locator('#actions button', { hasText: 'Edit' }).click()
  await tap(p, 'Remove')
  await p.click('#form.sheet button:has-text("Remove it")')
  await until('one taken out', has(p, 'One favorite'), 15_000)
  check('and gone from the bucket', [...held.keys()].filter(k => k.includes('hali/photos/')).length === 1)
  check('nothing went wrong', serverErrors().length === 0, serverErrors())
})
