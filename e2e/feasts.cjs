// Family Feasts in a browser: finding a recipe, putting it on Groceries, cooking from it with no signal, and writing one.
const { run, up, down, sql, nap, check, until, tree, tap, reach, status, shot, ready, serverErrors, PORT, LONG } = require('./harness.cjs')
const http = require('http'), crypto = require('crypto')

const n = String(Date.now()).slice(-6), id = 'soup' + n, SOUP = `Leek soup ${n}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
const onList = () => sql(`SELECT string_agg(i.name || ' ' || coalesce(p.amount::text, '-') || ' ' || coalesce(p.unit, '-'), ', ' ORDER BY i.name)
  FROM list.parts p JOIN list.items i ON i.id = p.item_id WHERE p.recipe_id = '${id}' AND i.deleted_at IS NULL`)

run(async person => {
  sql(`INSERT INTO list.lists (id, name, kind) VALUES ('groceries', 'Groceries', 'groceries') ON CONFLICT DO NOTHING`)
  // What runs before ours left behind, when they ran on the database this copies, would push ours off the screen.
  sql(`DELETE FROM list.parts WHERE recipe_id ~ '^(soup|curry)[0-9]{6}$'; DELETE FROM list.items WHERE name ~ '[0-9]{6}$'; DELETE FROM feasts.recipes WHERE id ~ '^(soup|curry)[0-9]{6}$'`)
  // As the Scala app writes them: what's missing is left out.
  sql(`INSERT INTO feasts.recipes (id, title, servings, ingredients, steps, notes, source_url, tags, created_by, updated_by) VALUES ('${id}', '${SOUP}', 4,
    '[{"id":"s","name":"salt","onList":false},{"id":"l","name":"leeks${n}","amount":2,"prep":"sliced thin"},{"id":"b","name":"broth${n}","amount":1.5,"unit":"cup"}]',
    '[{"id":"1","text":"Soften the leeks.","uses":["l","s"]},{"id":"2","text":"Add the broth and simmer."}]', 'Better the next day.', 'https://example.com/soup', '{dinner,soups${n},quick${n}}', 'ana@example.com', 'bo@example.com')`)
  // One as long as real ones are, to see that it fits a tablet.
  const things = ['2 lb|chicken thighs', '1 tbsp|olive oil', '1|yellow onion|diced', '4 cloves|garlic|minced', '1 tbsp|grated ginger', '2 tsp|ground cumin', '2 tsp|ground coriander', '1 tsp|turmeric', '1 can|crushed tomatoes', '1 can|coconut milk', '2 cups|baby spinach', '1½ tsp|salt', '1|lime|cut into wedges', '1 cup|basmati rice', '1|bay leaf']
    .map((t, i) => { const [unit, name, prep] = t.split('|'); return { id: `i${i}`, name: `${unit} ${name}`, prep } })
  sql(`INSERT INTO feasts.recipes (id, title, servings, ingredients, steps, tags, created_by, updated_by) VALUES ('curry${n}', 'Weeknight curry ${n}', 6, '${JSON.stringify(things)}',
    '[{"id":"1","text":"Heat the oil in a wide pot over medium heat. Cook the onion with half the salt until soft and golden at the edges, about 8 minutes, then stir in the garlic, ginger, cumin, coriander and turmeric and cook until it smells wonderful, about a minute more.","uses":["i1","i2","i3","i4","i5","i6","i7","i11"]},{"id":"2","text":"Add the tomatoes.","uses":["i8"]}]', '{dinner,quick${n}}', 'ana@example.com', 'ana@example.com')`)
  const stranger = await person('feasts.family', `cy${n}@example.com`)
  await until("someone who isn't family is turned away", () => stranger.url() === `http://auth.localhost:${PORT}/ask?app=feasts`)

  const p = await person('feasts.family', 'admin@example.com'), lists = await person('list.family', 'ana@example.com', '/?list=groceries')
  await until('recipes', has(p, 'Family Feasts', SOUP, '3 ingredients · serves 4'))
  await shot(p, 'feasts-home')
  await p.fill('#add input', `broth${n}`)
  await until('found by an ingredient', has(p, '1 found', SOUP))
  await tap(p, SOUP)
  await until('its ingredients, what to buy first', async () => { const t = await tree(p); return t.indexOf('sliced thin') > 0 && t.indexOf('sliced thin') < t.indexOf('salt') })
  check('and the rest', await has(p, `1½ cups broth${n}`, '1. Soften the leeks.', 'Better the next day.', 'Added by Ana, last edited by Bo')(), await tree(p))
  await shot(p, 'feasts-recipe')
  const [source] = await Promise.all([p.context().waitForEvent('page'), tap(p, "Where it's from")])
  check('opens where it came from', source.url().startsWith('https://example.com') || source.url() === 'about:blank', source.url())
  await source.close()
  // A tag goes to its recipes, and from there to any other tag.
  await tap(p, `soups${n}`)
  await until("the tag's recipes", async () => await has(p, SOUP, 'Change tag')() && !(await tree(p)).includes('Weeknight curry'))
  await tap(p, 'Change tag')
  await p.locator('dialog button', { hasText: `soups${n}` }).waitFor()
  await shot(p, 'feasts-tag-picker')
  await p.locator('dialog button', { hasText: `quick${n}` }).click()
  await until('another tag, picked from them all', has(p, SOUP, `Weeknight curry ${n}`))
  await shot(p, 'feasts-tag')
  await p.goBack()
  await until('back goes to the recipe, past the tags', has(p, '1. Soften the leeks.'))

  await p.locator('#actions button', {hasText:'Add to Groceries'}).click()
  await until('salt is at home already', has(p, 'Add 2 to Groceries', 'Usually at home'))
  await shot(p, 'feasts-buy')
  await tap(p, `leeks${n}`)
  await until('there are leeks at home this time', has(p, 'Add 1 to Groceries'))
  await tap(p, `leeks${n}`)
  await p.evaluate(() => [...document.querySelectorAll('#access *')].filter(e => !e.children.length && (e.getAttribute('aria-label') ?? '') + e.textContent === 'Edit')[1].click())
  await p.locator('dialog').getByLabel('What to buy').fill(`3 cups broth${n}`); await p.click('dialog [value=ok]')
  await until('a change for this trip', has(p, 'The recipe says 1½ cups'))
  await p.fill('#add input', `bread${n}`); await p.press('#add input', 'Enter')
  await until('and something the recipe lacks', has(p, `bread${n}`, 'Just for this trip', 'Add 3 to Groceries'))
  await shot(p, 'feasts-tweaked')
  await p.locator('#actions button', {hasText:'Add 3 to Groceries'}).click()
  await until('on Groceries', () => onList() === `bread${n} - -, broth${n} 3 cup, leeks${n} 2 -`)
  await until('and said so', has(p, 'On Groceries · 3 items', 'On Groceries as 3 cups', 'Also for this trip'))
  await shot(p, 'feasts-on-groceries')
  check('the recipe is as it was', sql(`SELECT ingredients->2->>'amount' FROM feasts.recipes WHERE id = '${id}'`) === '1.5')

  await until('Lists hears of it, and why', has(lists, `leeks${n}`, `For ${SOUP}`))
  await shot(lists, 'lists-recipes')
  sql(`UPDATE list.items SET checked = true, checked_at = now() WHERE name = 'bread${n}' AND deleted_at IS NULL`)
  // The server looks every 3 seconds for what it didn't write itself.
  await until('what goes in the cart shows in Feasts', has(p, '3 items, 1 in the cart', 'In the cart'), LONG)

  // Shopping: over to the recipe, change what it needs, and back.
  const shopper = await person('list.family', 'admin@example.com', '/?list=groceries')
  await until('the list', has(shopper, `For ${SOUP}`))
  // Below what was on Groceries already.
  await reach(shopper, `For ${SOUP}`)
  await until('attribution checks off without leaving Groceries', async () => shopper.url().includes('list.family') && await shopper.isVisible('#undo'))
  await shopper.click('#undo button:text-is("Undo")')
  await until('undo restores the trip', has(p, '3 items, 1 in the cart'))
  // The ⋯ of the thing that's for the soup, just before what it's for.
  await shopper.evaluate(soup => { const all = [...document.querySelectorAll('#access button')], at = all.findIndex(e => (e.getAttribute('aria-label') ?? '').includes(soup)); all.slice(0, at).reverse().find(e => e.getAttribute('aria-label') === '⋯').click() }, `For ${SOUP}`)
  await shopper.click('#form.sheet button:text-is("Open recipe")')
  await until('straight to what it needs', async () => shopper.url().includes('feasts.family') && await has(shopper, 'Save, with 2 to buy', 'In the cart')())
  await tap(shopper, `broth${n}`); await tap(shopper, 'Save, with 1 to buy')
  await until("off the list, and what's in the cart stays", () => onList() === `bread${n} - -, leeks${n} 2 -`)
  await until('the other page sees it', has(p, 'Not this time'))
  await shopper.locator('#actions button', {hasText:'Open Groceries'}).click()
  await until('and back to the list', async () => shopper.url().includes('list.family') && await has(shopper, `leeks${n}`)() && !(await tree(shopper)).includes(`broth${n}`))
  await tap(p, 'Change what to buy'); await until('deciding again', has(p, 'Save, with 1 to buy'))
  await tap(p, `leeks${n}`); await tap(p, 'Take it off Groceries')
  await until('all off but the cart', () => onList() === `bread${n} - -`)
  await until('answered', async () => await status(p) === '' && await p.evaluate(() => localStorage.getItem('feasts.outbox') === null))

  await ready(p)
  await down()
  await p.goto(`${p.site}/?recipe=${id}`)
  await until('opens with the server gone', has(p, '1. Soften the leeks.'))
  await tap(p, 'Cook')
  await until('ingredients out first', has(p, 'Get these out', 'salt'))
  await tap(p, 'Next')
  await until('a step, and what it uses', has(p, 'Soften the leeks.', 'For this step', `2 leeks${n}`))
  await shot(p, 'feasts-cook')
  // On its side, what goes in is beside what to do, and turning it back is as before.
  const upright = p.viewportSize()
  for (const [name, width, height] of [['tablet', 1180, 820], ['sideways', 844, 390]]) {
    await p.setViewportSize({ width, height })
    await until(`ingredients beside the step on a ${name}`, has(p, 'For this step', `2 leeks${n}`, 'Everything else', 'salt', 'Soften the leeks.'))
    await shot(p, `feasts-cook-${name}`)
    await p.keyboard.press('ArrowLeft'); await until('all of them', has(p, 'Get these out', 'salt', `2 leeks${n}`)); await shot(p, `feasts-cook-${name}-out`)
    await p.keyboard.press('ArrowRight')
  }
  await p.setViewportSize({ width: 1180, height: 820 })
  await p.goto(`${p.site}/?recipe=curry${n}`)
  await until('the long one', has(p, '1. Heat the oil'))
  await tap(p, 'Cook')
  await until('a long list, all of it', has(p, 'Get these out', 'chicken thighs', 'basmati rice'))
  await shot(p, 'feasts-cook-long-out')
  await p.keyboard.press('ArrowRight')
  await until('a long step, beside all of it', has(p, 'For this step', 'turmeric', 'Everything else', 'basmati rice', 'Heat the oil'))
  await shot(p, 'feasts-cook-long')
  // Timers: the step says 8 minutes, and moving on without starting it offers it.
  const strip = page => page.locator('#timers li').evaluateAll(all => all.map(li => [li.querySelector('span').textContent, li.querySelector('time').textContent].join(' | ')))
  // What the page plays, and whether it's really playing.
  await p.evaluate(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { globalThis.bell = this; return play.call(this) } })
  check('the step has its timer ready', await p.isVisible('#actions >> text=Start 8 min'))
  await p.keyboard.press('ArrowRight')
  await until('offered on moving on', has(p, 'Start 8 min', 'Start 1 min', 'No'))
  await shot(p, 'feasts-timer-offer')
  await tap(p, 'Start 8 min')
  await until('counting down', async () => /^Step 1: Cook the onion.* \| (8:00|7:5\d)$/.test((await strip(p)).join()))
  await until('a ding says it will be heard', () => p.evaluate(() => globalThis.bell && !bell.error && bell.duration > 0.5 && !document.querySelector('#timers p:not([hidden])')))
  check('and no longer offered', !(await tree(p)).includes('Start '), await tree(p))
  await p.click('#actions >> text=Set a timer')
  await p.click('dialog button:text-is("Another length")')
  await p.locator('dialog').getByLabel('Minutes').fill('soon'); await p.click('dialog [value=ok]')
  await until('asks again', async () => (await p.textContent('dialog .about')).includes('Type a length'))
  await p.locator('dialog').getByLabel('Minutes').fill('1 hour 10 minutes'); await p.locator('dialog').getByLabel("What it's for").fill('Rice'); await p.click('dialog [value=ok]')
  await until('two at once, soonest first', async () => /^Step 1.*,Rice \| 1:(10:00|09:5\d)$/.test((await strip(p)).join()))
  await p.click('#actions >> text=Set a timer'); await p.click('dialog button:text-is("5 minutes")')
  await until('one tap for a usual length', async () => (await strip(p))[0]?.startsWith('5 min timer | '))
  await shot(p, 'feasts-timers')
  await until('the form is gone', async () => !await p.isVisible('#form'))
  await p.keyboard.press('ArrowLeft')
  await until("the step's own is running, so only the other is left", async () => await p.isVisible('#actions >> text=Start 1 min') && !await p.isVisible('#actions >> text=Start 8 min'))
  await p.keyboard.press('ArrowRight')
  await until('the next step', has(p, 'Add the tomatoes.'))
  check('not offered twice', !(await tree(p)).includes('Start '), await tree(p))
  const stop = i => p.locator('#timers .stop').nth(i).click()
  await stop(0); check('one tap leaves it running', (await strip(p)).length === 3, await strip(p))
  await stop(0); await until('two stop it', async () => (await strip(p)).length === 2)

  // As if eight minutes went by, with a reload on the way.
  await p.evaluate(() => { const k = 'feasts.kept.timers', all = JSON.parse(localStorage[k]); all[0].end = Date.now() + 1500; localStorage[k] = JSON.stringify(all) })
  await p.addInitScript(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { globalThis.bell = this; return play.call(this) } })
  await p.reload()
  await until("still there after a reload", async () => (await strip(p)).length === 2)
  await until('rings when it ends', async () => (await p.textContent('#timers [role=alert]')).startsWith("Time's up: Step 1") && (await strip(p))[0].endsWith('| Done'), 4000)
  await shot(p, 'feasts-timer-done')
  await p.click('#timers .up span')
  await until('and is heard', () => p.evaluate(async () => {
    if (!globalThis.bell || bell.paused || bell.muted || bell.volume < 1 || !bell.loop || !(bell.currentTime > 0)) return false
    const heard = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await (await fetch(bell.src)).arrayBuffer())
    return Math.max(...heard.getChannelData(0)) > 0.5
  }))
  const ends = await p.locator('#timers .up').evaluate(li => { const [row, stop, more] = [li, li.querySelector('.stop'), li.lastElementChild].map(e => e.getBoundingClientRect()); return { left: stop.left - row.left, right: row.right - more.right, apart: more.left - stop.right } })
  check('Stop and +1 min are at opposite ends', ends.left < 8 && ends.right < 8 && ends.apart > 100, ends)
  await p.click('#timers .up button:text-is("+1 min")')
  await until('quiet again', () => p.evaluate(() => bell.paused))
  await until('a minute more', async () => /\| (1:00|0:5\d)$/.test((await strip(p))[0]))
  await until('with sound, once touched', async () => !await p.isVisible('#timers p'))
  await stop(0); await stop(0); await stop(0); await stop(0)
  await until('none left', async () => !await p.isVisible('#timers'))

  await p.goto(`${p.site}/?recipe=${id}`)
  await until('back to the soup', has(p, '1. Soften the leeks.'))
  await tap(p, 'Cook')
  await p.setViewportSize(upright)
  await until('upright again', async () => !(await tree(p)).includes('Everything else') && await has(p, 'For this step')())
  await p.keyboard.press('ArrowRight')
  await until('the last step', has(p, 'Add the broth', "That's the last step."))
  await p.reload()
  await until('the same step after a reload', has(p, 'Add the broth'))
  await tap(p, 'Recipe'); await tap(p, 'Recipes')
  await until('still cooking it', has(p, 'Cooking now'))

  await tap(p, 'Add a recipe')
  await p.locator('dialog button', { hasText: 'Type it in' }).click()
  const fill = (label, text) => p.locator('dialog').getByLabel(label).fill(text)
  await fill('Ingredients', `2 eggs\n1 tsp salt`); await fill('Steps', 'Boil them.\n\nPeel them.')
  await p.click('dialog [value=ok]')
  await until('asks for a title, with what was typed still there', async () => await p.getByLabel('Ingredients').inputValue() === '2 eggs\n1 tsp salt' && (await p.textContent('dialog .about')).includes('needs a title'))
  await fill('Title', `Eggs ${n}`); await fill('Tags', 'Quick, breakfast')
  await shot(p, 'feasts-form')
  await p.click('dialog [value=ok]')
  await until('shown before the server has it', has(p, `Eggs ${n}`, '2 eggs', '2. Peel them.'))
  await until('and waiting', async () => /1 waiting/.test(await status(p)))
  await up()
  await until('saved, as the Scala app would', () => sql(`SELECT tags::text || (ingredients->0->>'name') || (ingredients->1->>'onList') || created_by FROM feasts.recipes WHERE title = 'Eggs ${n}'`) === '{quick,breakfast}eggsfalseadmin@example.com', LONG)
  await tap(p, 'Edit')
  await until('its ingredients, to change one at a time', has(p, 'Usually at home', 'Edit the title, steps and notes'))
  await tap(p, 'Edit the title, steps and notes')
  await fill('Serves', '2'); await p.click('dialog [value=ok]')
  await until('edited, still one of it', () => sql(`SELECT string_agg(servings::text || jsonb_array_length(steps), ',') FROM feasts.recipes WHERE title = 'Eggs ${n}'`) === '22')
  const eggs = () => sql(`SELECT string_agg(i->>'name' || ' ' || coalesce(i->>'amount', '-') || ' ' || (i->>'onList'), ', ' ORDER BY i->>'name') FROM feasts.recipes, jsonb_array_elements(ingredients) i WHERE title = 'Eggs ${n}'`)
  await tap(p, '1 tsp salt')
  await until('salt is bought for it from now on', () => eggs() === 'eggs 2.0 true, salt 1.0 true')
  // The first ingredient's own Edit, beside it.
  await p.evaluate(() => [...document.querySelectorAll('#access *')].filter(e => !e.children.length && (e.getAttribute('aria-label') ?? '') + e.textContent === 'Edit')[0].click())
  await p.locator('dialog').getByLabel('Amount').fill('3'); await p.locator('dialog').getByLabel('When it goes on Groceries').selectOption('Usually at home')
  await shot(p, 'feasts-ingredient')
  await p.click('dialog [value=ok]')
  await until('one ingredient changed, for good', () => eggs() === 'eggs 3.0 false, salt 1.0 true')
  await p.fill('#add input', '1 cup milk'); await p.press('#add input', 'Enter')
  await until('and one added', () => eggs() === 'eggs 3.0 false, milk 1.0 true, salt 1.0 true')
  await shot(p, 'feasts-edit')
  await tap(p, 'Done')
  await until('back to the recipe', has(p, '1 cup milk', 'Add to Groceries'))

  // Photos, read by a stand-in for Claude.
  check('with no key, it says so', (await p.api('PUT', '/api/recipe-photos/abc?from=0', 'x')).status() === 403)
  const heard = []
  let reply = { status: 529, body: { error: { message: 'Overloaded' } } }
  const stew = `<html><head><script type="application/ld+json">{"@graph":[{"@type":"Recipe","name":"Stew","recipeIngredient":["1 leek"],"recipeInstructions":[{"@type":"HowToStep","text":"Stew it."}]}]}</script></head><body><p>Subscribe to read more.</p></body></html>`
  const claude = http.createServer((q, r) => {
    if (q.method === 'GET') {
      if (q.url === '/old-stew') return r.writeHead(301, { location: '/stew' }).end()
      if (q.url === '/stew') return r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(stew)
      return r.writeHead(404).end()
    }
    let body = ''
    q.on('data', d => { body += d }).on('end', () => { heard.push({ key: q.headers['x-api-key'], ...JSON.parse(body) }); setTimeout(() => r.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body)), 600) })
  })
  await new Promise(r => claude.listen(0, '127.0.0.1', r))
  await down(); await up({ ANTHROPIC_API_KEY: 'stub-key', ANTHROPIC_URL: `http://127.0.0.1:${claude.address().port}/v1/messages` })
  await p.goto(`http://feasts.family.localhost:${PORT}/`)
  await until('recipes again', has(p, SOUP))
  const photo = await p.screenshot({ type: 'png' }), pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), crypto.randomBytes(2_500_000)])
  const send = async () => {
    await tap(p, 'Add a recipe')
    await shot(p, 'feasts-how')
    await p.locator('dialog button', { hasText: 'From photos' }).click()
    await p.setInputFiles('dialog input[type=file]', [{ name: 'page.png', mimeType: 'image/png', buffer: photo }, { name: 'page.pdf', mimeType: 'application/pdf', buffer: pdf }])
    await shot(p, 'feasts-photos')
    await p.click('dialog [value=ok]')
  }
  await send()
  await until('says when Claude is busy', has(p, 'Claude is busy right now', SOUP))
  check('and asked only once', heard.length === 1, heard.length)
  reply = { status: 200, body: { stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 6 }, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '```json\n' + JSON.stringify({
    title: `Chili ${n}`, servings: 6, tags: ['dinner'], ingredients: [{ amount: 2, unit: 'lb', name: 'ground beef' }, { amount: 1, unit: 'glug', name: 'olive oil', onList: false }],
    steps: [{ text: 'Brown the beef.', uses: [0, 1] }, { text: 'Serve.' }] }) + '\n```' }] } }
  await send()
  await until('says it may take a while', async () => (await p.textContent('#progress')).includes('Reading it'))
  await shot(p, 'feasts-reading')
  await until('what was read, to check first', async () => await p.locator('dialog').getByLabel('Title').inputValue().catch(() => '') === `Chili ${n}`)
  check('with what to look at', (await p.textContent('dialog .about')).includes('"glug" is not a unit'))
  await shot(p, 'feasts-check')
  const { key, model, messages: [{ content }] } = heard[1]
  check('Claude got both files whole, and the photo as a JPEG', key === 'stub-key' && model === 'claude-haiku-5-5' && content.length === 3 && content[0].source.media_type === 'image/jpeg' &&
    Buffer.from(content[0].source.data, 'base64').subarray(0, 3).toString('hex') === 'ffd8ff' && content[1].type === 'document' && Buffer.from(content[1].source.data, 'base64').equals(pdf), content.map(c => c.type))
  check('nothing is saved yet', sql(`SELECT count(*) FROM feasts.recipes WHERE title = 'Chili ${n}'`) === '0')
  await p.click('dialog [value=cancel]')
  await until('and it waits', has(p, 'Read but not saved yet', `Chili ${n}`))
  await shot(p, 'feasts-unsaved')
  await tap(p, `Chili ${n}`)
  await fill('Serves', '5'); await p.click('dialog [value=ok]')
  await until('saved, with what each step uses', () => sql(`SELECT servings::text || jsonb_array_length(steps->0->'uses') || (ingredients->0->>'unit') FROM feasts.recipes WHERE title = 'Chili ${n}'`) === '52lb')

  // A link, read the same way. The stand-in serves the page too, by way of a redirect.
  const site = `http://127.0.0.1:${claude.address().port}`, before = heard.length
  reply.body.content[1].text = '```json\n' + JSON.stringify({ title: `Stew ${n}`, ingredients: [{ amount: 1, name: 'leek' }], steps: [{ text: 'Stew it.', uses: [0] }] }) + '\n```'
  const link = async to => {
    await tap(p, 'Add a recipe')
    await p.locator('dialog button', { hasText: 'From a link' }).click()
    await p.locator('dialog').getByLabel('Link').fill(to)
    await shot(p, 'feasts-link')
    await p.click('dialog [value=ok]')
  }
  await tap(p, 'Recipes')
  await link(`${site}/gone`)
  await until('says when the page is gone', has(p, 'says that page does not exist', SOUP))
  check('without asking Claude', heard.length === before, heard.length)
  await link(`${site}/old-stew`)
  await until('the page, read to check first', async () => await p.locator('dialog').getByLabel('Title').inputValue().catch(() => '') === `Stew ${n}`)
  const [asked] = heard[before].messages[0].content
  check('Claude got the recipe data the site publishes, not the page around it', heard[before].messages[0].content.length === 1 && asked.text.includes('"recipeIngredient":["1 leek"]') && !asked.text.includes('Subscribe'), asked.text.slice(-300))
  check('and it keeps where it came from', await p.locator('dialog').getByLabel("Link to where it's from").inputValue() === `${site}/stew`)
  await p.click('dialog [value=ok]')
  await until('saved like any other', () => sql(`SELECT source_url FROM feasts.recipes WHERE title = 'Stew ${n}'`) === `${site}/stew`)
  claude.close()
  check('only the busy one was an error', serverErrors().length === 1 && serverErrors()[0].includes('recipe-read'), serverErrors())
  check('the key is never logged', !serverErrors().join().includes('stub-key'))
  await down(); await up()
  check('nonsense is turned down', (await p.api('PUT', '/api/recipes/x', { id: 'x', title: ' ' })).status() === 400)

  // What each step uses: saved as the Scala app stores it, and everything Blood doesn't edit is left as it was. The fixture is what Scala's
  // encoders write (zio-json on its Ingredient and Step), plus a field of each that neither app reads, which saving must not lose.
  const keep = `keep${n}`
  const ingredients = '[{"id":"s","name":"salt","onList":false,"shelf":"A3"},{"id":"l","name":"leeks","amount":2.0,"prep":"sliced thin","onList":true},{"id":"b","name":"broth","amount":1.5,"unit":"cup","onList":true}]'
  const steps = '[{"id":"1","text":"Soften the leeks.","uses":["l","s"],"photo":"p1"},{"id":"2","text":"Add the broth and simmer.","uses":[]},{"id":"3","text":"Serve \\"hot\\"\\nwith bread.","uses":["b"]}]'
  sql(`INSERT INTO feasts.recipes (id, title, servings, ingredients, steps, notes, source_url, tags, created_by, updated_by, created_at) VALUES ('${keep}', 'Keep ${n}', 3,
    '${ingredients}', '${steps.replace(/'/g, "''")}', 'Never lose this.', 'https://example.com/keep', '{dinner,old}', 'ana@example.com', 'bo@example.com', '2001-02-03T04:05:06Z')`)
  const row = () => sql(`SELECT jsonb_build_object('t', title, 's', servings, 'i', ingredients, 'st', steps, 'n', notes, 'u', source_url, 'g', tags, 'c', created_by, 'at', created_at)::text FROM feasts.recipes WHERE id = '${keep}'`)
  const parts = () => sql(`SELECT coalesce(string_agg(i.name || ' ' || coalesce(p.amount::text, '-') || ' ' || coalesce(p.unit, '-') || ' ' || p.recipe_id, ', ' ORDER BY i.name), '') FROM list.parts p JOIN list.items i ON i.id = p.item_id WHERE p.recipe_id = '${keep}' AND i.deleted_at IS NULL`)
  // What's bought comes first when a recipe is saved (Blood's `groceries_first`, as Scala shows it), so ingredients are compared by id.
  const byId = list => JSON.stringify([...list].sort((a, b) => a.id < b.id ? -1 : 1))
  const original = JSON.parse(row())
  await p.goto(`${p.site}/?recipe=${keep}`)
  await until('the recipe with steps', has(p, `Keep ${n}`, '2. Add the broth and simmer.'))
  check('it goes on Groceries', (await p.api('POST', `/api/recipes/${keep}/groceries`, { ingredients: ['l', 'b'] })).status() === 200 && parts().includes('broth'), parts())
  check('the saved recipe starts as written', JSON.stringify(original.st.map(x => x.id)) === '["1","2","3"]' && original.st[0].photo === 'p1' && original.i[0].shelf === 'A3')
  await tap(p, 'Edit')
  await until('a step to choose for', has(p, 'What each step uses', 'Choose for step 2', 'Nothing picked'))
  // Opening and saving the form untouched changes nothing at all.
  const stepForm = async (k, ...ticks) => {
    await tap(p, `Choose for step ${k}`)
    await until('its ingredients to tick', async () => (await p.locator('dialog fieldset.some label').count()) === 3)
    for (const t of ticks) await p.locator('dialog fieldset.some label', { hasText: t }).locator('input').click()
    await p.click('dialog [value=ok]')
  }
  const wasParts = parts()
  await stepForm(1)
  await nap(1500)
  const same = JSON.parse(row())
  check('saved unchanged, every field is as it was, unknown ones too', byId(same.i) === byId(original.i) && JSON.stringify(same.st) === JSON.stringify(original.st) &&
    same.t === original.t && same.s === original.s && same.n === original.n && same.u === original.u && JSON.stringify(same.g) === JSON.stringify(original.g) && same.c === original.c && same.at === original.at, row())
  await stepForm(2, 'broth')
  await until('step 2 uses the broth, as Scala stores it', () => JSON.parse(row()).st[1].uses.join() === 'b')
  await until('and the page says so', has(p, 'broth'))
  const after = JSON.parse(row())
  check('the other steps and ingredients are exactly as they were', JSON.stringify(after.st[0]) === JSON.stringify(original.st[0]) && JSON.stringify(after.st[2]) === JSON.stringify(original.st[2]) &&
    byId(after.i) === byId(original.i) && after.st[1].id === '2' && after.st[1].text === original.st[1].text, row())
  await stepForm(1, 'salt')
  await until('and taking one away keeps the rest in order', () => JSON.parse(row()).st[0].uses.join() === 'l' && JSON.parse(row()).st[0].photo === 'p1')
  // Taking an ingredient out of the recipe takes it out of the steps, never the steps.
  await p.evaluate(() => [...document.querySelectorAll('#access *')].filter(e => !e.children.length && (e.getAttribute('aria-label') ?? '') + e.textContent === 'Edit')[0].click())
  await p.locator('dialog [value=extra]').click()
  await until('the ingredient is gone', () => JSON.parse(row()).i.length === 2)
  const gone = JSON.parse(row())
  check('no step refers to it, and every step is still there', gone.st.length === 3 && !JSON.stringify(gone.st).includes('"l"') && gone.st[0].uses.length === 0 && gone.st[0].photo === 'p1' &&
    gone.st[1].uses.join() === 'b' && gone.st[2].text === original.st[2].text && gone.i.find(x => x.id === 's').shelf === 'A3' && gone.n === original.n && gone.at === original.at, row())
  check('Groceries never changed through any of it', parts() === wasParts, parts())

  // A recipe whose steps this version can't read shows none; saving over it would replace them with nothing, so it's refused.
  const odd = `odd${n}`
  sql(`INSERT INTO feasts.recipes (id, title, ingredients, steps, created_by, updated_by) VALUES ('${odd}', 'Odd ${n}', '[{"id":"x","name":"flour","onList":true}]',
    '[{"id":"1","text":{"rich":"Knead it."},"uses":[]}]', 'ana@example.com', 'ana@example.com')`)
  const oddRow = () => sql(`SELECT ingredients::text || steps::text || title FROM feasts.recipes WHERE id = '${odd}'`)
  const oddBefore = oddRow()
  const overwrite = await p.api('PUT', `/api/recipes/${odd}`, { id: odd, title: `Odd ${n}`, ingredients: [{ id: 'x', name: 'flour', onList: true }], steps: [], tags: [] })
  check('saving over steps it can\'t read is refused, and nothing changes', overwrite.status() === 409 && oddRow() === oddBefore, [overwrite.status(), oddRow()])
  sql(`DELETE FROM feasts.recipes WHERE id = '${odd}'`)

  const recipePath = `/api/recipes/${id}`
  const exists = () => sql(`SELECT count(*) FROM feasts.recipes WHERE id = '${id}'`) === '1'
  const anonymous = await person('feasts.family')
  check('deletion requires sign-in', (await anonymous.api('DELETE', recipePath)).status() === 401)
  check('deletion requires Feasts access', [401, 403].includes((await stranger.api('DELETE', recipePath)).status()) && exists())

  await p.goto(`${p.site}/?recipe=${id}`)
  await until('the recipe to delete', has(p, SOUP, '1. Soften the leeks.'))
  const remove = () => tap(p, 'Delete')
  await remove()
  check('confirmation names the recipe', (await p.textContent('dialog h2')).includes(SOUP))
  await p.click('dialog [value=cancel]')
  check('cancel keeps the recipe', exists() && await has(p, '1. Soften the leeks.')())

  const unavailable = route => route.request().method() === 'DELETE'
    ? route.fulfill({ status: 503, body: 'Try again in a moment.' })
    : route.continue()
  await p.route(`**${recipePath}`, unavailable)
  await remove(); await p.click('dialog [value=ok]')
  await until('a failed delete leaves the recipe and explains what happened', has(p, 'Could not delete the recipe', 'Try again in a moment.', '1. Soften the leeks.'))
  check('the recipe is still there', exists())
  await p.unroute(`**${recipePath}`, unavailable)

  // What the app serves of it, apart from who changed it when.
  const whole = async () => {
    const r = (await (await p.api('GET', '/api/recipes')).json()).recipes.find(r => r.id === id) ?? {}
    for (const k of Object.keys(r)) if (/(At|By)$/.test(k)) delete r[k]
    return JSON.stringify(r)
  }
  const beforeDeleting = await whole()
  const observer = await person('feasts.family', 'admin@example.com', `/?recipe=${id}`)
  await until('another cook has the recipe open', has(observer, SOUP, 'Cook'))
  await tap(observer, 'Cook')
  await until('the other cook has started', has(observer, 'Get these out'))
  await remove(); await p.click('dialog [value=ok]')
  await until('confirmed deletion returns to the recipes', async () => new URL(p.url()).search === '' && !exists() && !(await tree(p)).includes(SOUP))
  await until('another open page hears it has gone', has(observer, "That recipe isn't here any more."), LONG)
  const cached = page => page.evaluate(id => ['recipes', 'cooking'].every(key => {
    const saved = localStorage.getItem(`feasts.kept.${key}`)
    return saved !== null && !saved.includes(`"${id}"`)
  }), id)
  await until('the deleted recipe is gone from both the offline recipes and cooking', async () => await cached(p) && await cached(observer))
  check('the current grocery trip is left intact', onList() === `bread${n} - -`)
  await until('Undo is offered', async () => await p.isVisible('#undo') && (await p.innerText('#undo')).includes('Recipe deleted'))
  await p.click('text=Undo')
  await until('Undo puts the recipe back', async () => exists() && (await tree(p)).includes(SOUP), LONG)
  check('as it was', beforeDeleting.includes(SOUP) && await whole() === beforeDeleting, [beforeDeleting, await whole()])
  check('retrying a delete is harmless', (await p.api('DELETE', recipePath)).status() === 204)
  await p.goto(`${p.site}/recipes/${id}`)
  await until('an old link says the recipe is gone', has(p, "That recipe isn't here any more."))

  // The one recipe made unreadable on purpose is reported when read, as it should be; anything else is a fault.
  const faults = serverErrors().filter(l => !(l.includes('"feasts-read"') && l.includes(`odd${n}`)))
  check('no server errors', faults.length === 0, faults)
  sql(`DELETE FROM feasts.recipes WHERE title LIKE '% ${n}'; UPDATE list.items SET deleted_at = now() WHERE name LIKE '%${n}'`)
})
