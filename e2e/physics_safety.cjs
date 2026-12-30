const {run,check,until} = require('./harness.cjs')

run(async person => {
  const page = await person('physics')
  await until('desktop ready', async () => (await page.locator('#stats').textContent()).includes('bodies'))
  // The controls start closed; this wants a small scene.
  await page.locator('#count').evaluate(s => { s.value = '1536'; s.dispatchEvent(new Event('change')) })
  await until('restarted small', async () => (await page.locator('#stats').textContent()).includes('1536 bodies'))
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
  const ready = () => until('phone ready',async () => (await phone.locator('#stats').textContent()).includes('bodies'))
  const mark = () => phone.evaluate(() => localStorage.getItem('physics-gpu-running'))
  await phone.goto(new URL('/',page.url()).href)
  await ready()
  check('starts playing on Auto',await phone.textContent('#play') === 'Pause' && await phone.inputValue('#solver') === 'auto')
  await phone.tap('#toggle')
  check('up to a million bodies',await phone.locator('#count').evaluate(e=>Math.max(...Array.from(e.options,o=>+o.value)) === 1000000))
  await phone.selectOption('#theta','0.85')
  await phone.selectOption('#count','50000')
  await until('50k playing',async () => /^(WebGPU|Blood)/.test(await phone.textContent('#rate')) && (await phone.locator('#stats').textContent()).startsWith('50000'),6000)
  console.log(await phone.textContent('#rate'))
  await until('says what was chosen',async () => /Auto chose|does not offer/.test(await phone.textContent('#gpu-note')),6000)
  console.log(await phone.textContent('#gpu-note'))
  check('notes a GPU run under way',await mark() === '1')
  await phone.reload()
  await ready()
  check('leaving normally is not a crash',await phone.inputValue('#solver') === 'auto')
  await phone.evaluate(() => addEventListener('pagehide', () => localStorage.setItem('physics-gpu-running','1')))
  await phone.reload()
  await ready()
  check('after a crash, starts on the CPU and says so',await phone.inputValue('#solver') === 'cpu' && await phone.isVisible('#lab'))
  await phone.tap('#toggle')
  await phone.selectOption('#solver','auto')
  check('the GPU can be chosen again',await phone.inputValue('#solver') === 'auto')
  // A GPU that only reports finished work when it's sent something more.
  const fs = require('fs'), real = fs.readFileSync('web/apps/physics/gravity.js','utf8')
  await phone.route('**/gravity.js', r => r.fulfill({contentType:'text/javascript',body:`
    if (self.GPUBuffer) {
      let wake = []
      const map = GPUBuffer.prototype.mapAsync, submit = GPUQueue.prototype.submit
      GPUBuffer.prototype.mapAsync = function(...a) { const done = map.apply(this,a); return new Promise(r => wake.push(r)).then(() => done) }
      GPUQueue.prototype.submit = function(list) { submit.call(this,list); if (!list.length) { for (const r of wake) r(); wake = [] } }
    }\n` + real}))
  await phone.reload()
  await ready()
  await phone.tap('#toggle')
  await phone.selectOption('#solver','gpu').catch(() => {}) // WebKit has none
  await until('keeps going when the GPU goes quiet',async () => Number((await phone.locator('#stats').textContent()).split('t ').pop()) > .04,6000)
  await until('and says which solver ran',async () => /^(WebGPU|Blood)/.test(await phone.textContent('#rate')),6000)
  console.log(await phone.textContent('#rate'),await phone.textContent('#gpu-note'))
  await phone.unroute('**/gravity.js')
  await phone.route('**/gravity.js', r => r.fulfill({contentType:'text/javascript',body:"async function createGravity() { throw Error('driver says no') }"}))
  await phone.reload()
  await ready()
  await phone.tap('#toggle')
  await phone.selectOption('#count','10000')
  const note = () => phone.locator('#gpu-note').textContent()
  await until('says why there is no GPU',async () => /driver says no|does not offer/.test(await note()),6000)
  await until('and carries on',async () => /^10000 .* t 0\.(?!000)/.test(await phone.locator('#stats').textContent()),6000)
  await mobile.close()
})
