// Draws an app's PNG icons from its icon.svg: node tools/icons.cjs lines
// Square corners for iOS and the maskable one, which round them themselves. Needs Playwright, at
// PLAYWRIGHT if it isn't installed here.
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const dir = path.join(__dirname, '../web/apps', process.argv[2]), svg = fs.readFileSync(`${dir}/icon.svg`, 'utf8')
  const b = await chromium.launch(), p = await b.newPage()
  for (const [name, size, square] of [['192', 192], ['512', 512], ['180', 180, true], ['maskable-512', 512, true]]) {
    await p.setViewportSize({ width: size, height: size })
    await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px}</style>` + (square ? svg.replace(/(<rect[^>]*?) rx="\d+"/, '$1') : svg))
    await p.screenshot({ path: `${dir}/icon-${name}.png`, omitBackground: true })
  }
  await b.close()
})()
