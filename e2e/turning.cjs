// Family Feasts going between its screens: what's on both moves from one place to the other, cooking steps come in
// the way they're turned, and the way over to Lists shows on both pages.
const { run, sql, check, until, tree, tap, reach, shot, nap } = require('./harness.cjs')

const n = String(Date.now()).slice(-6), id = 'stew' + n, STEW = `Bean stew ${n}`
const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }
// From now on, every height at which text is drawn on the canvas, in order.
const watch = p => p.evaluate(() => {
  const ink = document.getElementById('labels').getContext('2d')
  if (!ink.drawn) {
    const draw = ink.fillText.bind(ink)
    ink.drawn = []
    ink.fillText = (text, x, y, w) => { ink.drawn.push([text, Math.round(y)]); draw(text, x, y, w) }
  }
  ink.drawn.length = 0
})
// The heights `text` was drawn at since, each once, in the order first seen.
const heights = (p, text) => p.evaluate(t => [...new Set(document.getElementById('labels').getContext('2d').drawn.filter(([s]) => s.includes(t)).map(([, y]) => y))], text)
const settled = () => nap(700)

run(async person => {
  sql(`INSERT INTO list.lists (id, name, kind) VALUES ('groceries', 'Groceries', 'groceries') ON CONFLICT DO NOTHING`)
  sql(`INSERT INTO feasts.recipes (id, title, servings, ingredients, steps, tags, created_by, updated_by) VALUES ('${id}', '${STEW}', 4,
    '[{"id":"b","name":"dried beans${n}","amount":2,"unit":"cup"},{"id":"o","name":"onion${n}","amount":1}]',
    '[{"id":"1","text":"Rinse the beans.","uses":["b"]},{"id":"2","text":"Simmer them with the onion.","uses":["b","o"]}]', '{dinner}', 'ana@example.com', 'ana@example.com')`)
  // Some before it, so its row is well down the list.
  for (const before of ['Apple cake', 'Apricot jam', 'Banana bread', 'Barley soup']) sql(`INSERT INTO feasts.recipes (id, title, ingredients, steps, tags, created_by, updated_by)
    VALUES ('${before.replace(' ', '')}${n}', '${before} ${n}', '[]', '[]', '{}', 'ana@example.com', 'ana@example.com')`)
  const p = await person('feasts.family', 'admin@example.com')
  // What each page opened on, as it went from app to app.
  await p.addInitScript(() => {
    window.crossed = []
    new MutationObserver(() => {
      const c = document.getElementById('crossing')
      if (c && !window.crossed.includes(c.textContent)) window.crossed.push(c.textContent)
    }).observe(document, { childList: true, subtree: true })
  })
  await until('recipes', has(p, STEW))

  await watch(p)
  await tap(p, STEW)
  await nap(90)
  await shot(p, 'turning-title-flying')
  await until('its screen', has(p, '1. Rinse the beans.'))
  await settled()
  let at = await heights(p, STEW)
  check('the title moves from its row up to the top of its screen', at.length >= 4 && Math.min(...at) === at.at(-1) && at[0] > at.at(-1), at)

  await watch(p)
  await p.locator('#actions button', { hasText: 'Cook' }).click()
  await until('cooking', has(p, 'Get these out'))
  await settled()
  at = await heights(p, STEW)
  check('and from there into the bar above the cooking', at.length >= 4 && at[0] > at.at(-1), at)

  await watch(p)
  await p.keyboard.press('ArrowRight')
  await until('the first step', has(p, 'Rinse the beans.', 'For this step'))
  await nap(90)
  await shot(p, 'turning-step-rising')
  await settled()
  at = await heights(p, 'Rinse the beans.')
  check('the next step rises into place', at.length >= 3 && at[0] > at.at(-1), at)
  const count = await heights(p, '1 of 2')
  check('and so does its count', count.length >= 3 && count[0] > count.at(-1), count)

  await watch(p)
  await p.keyboard.press('ArrowLeft')
  await until('back to what to get out', has(p, 'Get these out', `onion${n}`))
  await settled()
  at = await heights(p, 'Get these out')
  check('going back, it comes down from above', at.length >= 3 && at[0] < at.at(-1), at)
  at = await heights(p, `dried beans${n}`)
  check('what was on both stays in sight as it moves', at.length >= 1, at)

  await p.locator('#actions button', { hasText: 'Back' }).click().catch(() => tap(p, 'Back'))
  await until('the recipe again', has(p, '1. Rinse the beans.', 'Add to Groceries'))
  await p.locator('#actions button', { hasText: 'Add to Groceries' }).click()
  await until('what to buy', has(p, 'Add 2 to Groceries'))
  await p.locator('#actions button', { hasText: 'Add 2 to Groceries' }).click()
  await until('on Groceries', has(p, 'Open Groceries'))
  await p.locator('#actions button', { hasText: 'Open Groceries' }).click()
  await until('the way to Lists shows before it goes', () => p.evaluate(() => document.getElementById('crossing')?.textContent.includes('Lists') ?? false))
  await shot(p, 'turning-leaving')
  await p.waitForURL(/list\.family/)
  await until('Groceries', has(p, `dried beans${n}`))
  // A first visit has no list of apps yet to say where they came from.
  await until('which opens on the same card, then gives way', async () =>
    (await p.evaluate(() => window.crossed)).some(t => t.includes('Lists')) && !await p.isVisible('#crossing'))
  await until('and is all there', async () => await p.evaluate(() => getComputedStyle(document.getElementById('stage')).opacity) === '1')

  // And back to the recipe from its item.
  await reach(p, `onion${n}`, true, false)
  await p.evaluate(name => {
    const all = [...document.querySelectorAll('#access *')].filter(e => !e.children.length)
    const item = all.findIndex(e => ((e.getAttribute('aria-label') ?? '') + e.textContent).includes(name))
    all.slice(item).find(e => ((e.getAttribute('aria-label') ?? '') + e.textContent).includes('⋯')).click()
  }, `onion${n}`)
  await p.click('#form.sheet button:text-is("Open recipe")')
  await until('the way to Feasts shows', () => p.evaluate(() => document.getElementById('crossing')?.textContent.includes('Family Feasts') ?? false))
  await p.waitForURL(/feasts\.family/)
  await until('which opens on its card, from Lists, then gives way', async () =>
    (await p.evaluate(() => window.crossed)).some(t => t.includes('Family Feasts') && t.includes('From Lists')) && !await p.isVisible('#crossing'))
  await until('to the recipe', has(p, STEW))
  await p.goBack()
  await until('the browser goes back to Lists as it was left', async () => p.url().includes('list.family') && await has(p, `onion${n}`)() && !await p.isVisible('#crossing'))
})
