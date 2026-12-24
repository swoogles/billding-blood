const {run,check,until} = require('./harness.cjs')

run(async person => {
  const page = await person('physics')
  await until('desktop ready', async () => (await page.locator('#stats').textContent()).includes('bodies'))
  await page.click('#toggle')
  await page.evaluate(() => {
    window.writes = 0
    new MutationObserver(records => { window.writes += records.length })
      .observe(document.querySelector('#solver'), {attributes:true, childList:true, subtree:true})
  })
  await page.locator('#solver').focus()
  await page.waitForFunction(() => Number(document.querySelector('#stats').value.split('t ').pop()) > .28)
  check('no solver mutations during playback',await page.evaluate(() => window.writes === 0))
  await page.click('#play')
  const mobile = await page.context().browser().newContext({
    viewport:{width:412,height:820},hasTouch:true,isMobile:true,serviceWorkers:'block',
    userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36'
  })
  const phone = await mobile.newPage()
  const requests = []
  phone.on('request', request => requests.push(request.url()))
  await phone.addInitScript(() => {
    window.glAttempts = 0
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(name,...args) {
      if (name.startsWith('webgl')) window.glAttempts++
      return get.call(this,name,...args)
    }
  })
  await phone.goto(new URL('/?lab=1',page.url()).href)
  await until('mobile ready',async () => (await phone.locator('#stats').textContent()).includes('1536 bodies'))
  check('starts paused',await phone.textContent('#play') === 'Play')
  await phone.tap('#toggle')
  check('no solver picker',await phone.locator('#solver').count() === 0)
  check('mobile lab unavailable',await phone.locator('#count').evaluate(e=>Math.max(...Array.from(e.options,o=>+o.value)) === 10000))
  await phone.selectOption('#count','10000')
  await phone.tap('#play')
  await until('CPU playback',async () => (await phone.textContent('#rate')).includes('Blood'),6000)
  check('no WebGL or WebGPU solver',await phone.evaluate(()=>!window.glAttempts) && !requests.some(url=>url.endsWith('/gravity.js')))
  await mobile.close()
})
