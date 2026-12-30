// The physics controls live in a menu, with the numbers and tuning folded inside it.
async function menu(page, open = true) {
  if (await page.isVisible('#settings') !== open) await page.click('#toggle')
}
async function details(page) {
  await menu(page)
  if (!await page.locator('#nerd').evaluate(d => d.open)) await page.click('#nerd summary')
}
module.exports = { menu, details }
