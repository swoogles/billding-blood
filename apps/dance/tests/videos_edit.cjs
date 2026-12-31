// A leader's videos in the list: a new title and piece saved for everyone, one moved up past the one above it, and one
// taken off the list once they've said they're sure. A dancer has no Edit. The videos are only rows, never played.
const { HOME, has, words } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, shot, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), LEE = `lee@${n}.example.com`, ANA = `ana@${n}.example.com`
const [ONE, TWO] = [`${n}-one`, `${n}-two`]
const row = (p, title) => p.locator('.line', { has: p.getByRole('button', { name: title, exact: true }) })
const edit = (p, title) => row(p, title).getByRole('button', { name: 'Edit', exact: true }).click()
const titles = p => p.locator('.line button.choice').allTextContents()
const video = id => sql(`SELECT title || '|' || piece || '|' || position || '|' || (removed_at IS NOT NULL) FROM dance.videos WHERE id = '${id}'`).split('|')

run(async person => {
  sql(`INSERT INTO dance.piece_leaders (piece, email, added_by) VALUES ('uprising', '${LEE}', 'test');
    INSERT INTO dance.people (email, body) VALUES ('${LEE}', '{"pieces":["uprising","roller-disco"],"chosen":true}'), ('${ANA}', '{"pieces":["uprising"],"chosen":true}');
    INSERT INTO dance.videos (id, piece, title, original_key, file_key, size, state, added_by, position) VALUES
      ('${ONE}', 'uprising', 'Walk on ${n}', 'x', 'y', 9, 'ready', 'test', 100000),
      ('${TWO}', 'uprising', 'Turns ${n}', 'x', 'y', 9, 'ready', 'test', 100001)`)

  const ana = await person('dance', ANA, `${HOME}?show=videos`)
  await until('a dancer sees the videos', has(ana, `Walk on ${n}`, `Turns ${n}`), LONG)
  check('with nothing to edit', await row(ana, `Turns ${n}`).getByRole('button', { name: 'Edit' }).count() === 0)

  const lee = await person('dance', LEE, `${HOME}?show=videos`)
  await until('a leader sees them', has(lee, `Walk on ${n}`, `Turns ${n}`), LONG)
  const order = async () => (await titles(lee)).filter(t => t.includes(n))
  check('in the order they were added', JSON.stringify(await order()) === JSON.stringify([`Walk on ${n}`, `Turns ${n}`]), await order())

  // A new title, and moved up past the one above it.
  await edit(lee, `Turns ${n}`)
  const form = lee.locator('#form[open]')
  await form.getByText('Edit the video').waitFor()
  await form.getByLabel('Title').fill(`Turns from the top ${n}`)
  await form.getByLabel('Place in the list').selectOption('Move up')
  await form.locator('[value=ok]').click()
  await until('the new title, for everyone', () => video(TWO)[0] === `Turns from the top ${n}`)
  await until('and above the other', () => Number(video(TWO)[2]) < Number(video(ONE)[2]), LONG)
  await until('shown that way', async () => JSON.stringify(await order()) === JSON.stringify([`Turns from the top ${n}`, `Walk on ${n}`]))
  await shot(lee, 'dance-videos-edited')
  await ana.reload()
  await until('the dancer sees it too', async () => { const t = (await titles(ana)).filter(t => t.includes(n)); return t[0] === `Turns from the top ${n}` && t[1] === `Walk on ${n}` }, LONG)

  // The first has no place to move up to.
  await edit(lee, `Turns from the top ${n}`)
  await form.getByText('Edit the video').waitFor()
  check('the first offers no move', await form.getByLabel('Place in the list').count() === 0)
  await form.locator('[value=cancel]').click()
  await form.waitFor({ state: 'hidden' })

  // Removing asks first, and Cancel keeps it.
  await edit(lee, `Walk on ${n}`)
  await form.getByText('Edit the video').waitFor()
  await form.locator('[value=extra]').click()
  await lee.locator('#form[open]').getByText('Remove this video?').waitFor()
  await lee.locator('#form[open] [value=cancel]').click()
  await lee.locator('#form[open]').waitFor({ state: 'hidden' })
  check('kept when they think again', video(ONE)[3] === 'false')
  await edit(lee, `Walk on ${n}`)
  await form.locator('[value=extra]').click()
  await lee.locator('#form[open]').getByText('Remove this video?').waitFor()
  await lee.locator('#form[open] [value=ok]').click()
  await until('taken off the list, for everyone', () => video(ONE)[3] === 'true')
  await until('and gone from the page', async () => !(await words(lee)).includes(`Walk on ${n}`) && (await words(lee)).includes(`Turns from the top ${n}`))
  await ana.reload()
  await until("gone from the dancer's", async () => (await words(ana)).includes(`Turns from the top ${n}`) && !(await words(ana)).includes(`Walk on ${n}`), LONG)
  sql(`DELETE FROM dance.videos WHERE id IN ('${ONE}', '${TWO}'); DELETE FROM dance.piece_leaders WHERE email = '${LEE}'`)
})
