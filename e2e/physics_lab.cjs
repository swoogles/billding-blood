// Opt-in desktop stress test. Needs WebGPU and over 1 GB of free memory.
const {run,check,until} = require('./harness.cjs')
run(async person => {
  const page = await person('physics', undefined, '/?lab=1')
  await page.setViewportSize({width:1250,height:780})
  const stats = () => page.locator('#stats').textContent()
  const rate = () => page.locator('#rate').textContent()
  await until('ready', async () => (await stats()).includes('1536 bodies'))
  await page.selectOption('#theta','0.85')
  for (const count of [250000,500000,1000000]) {
    await page.selectOption('#count', String(count))
    await until(`advance ${count}`,async () => {
      const line = await stats()
      return line.startsWith(`${count} bodies`) && Number(line.split('t ').pop()) >= .048 && (await rate()).startsWith('WebGPU')
    },30000)
    console.log(await stats(),await rate())
    check('no CPU-only merging at this scale',await page.locator('#merge').isDisabled())
  }
  await page.click('#play')
  await page.click('#follow')
  await until('inspect one in a million',async () => (await page.locator('#details').textContent()).includes('Speed'))
  await page.selectOption('#count','10000')
  await until('back to 10k',async () => (await stats()).startsWith('10000 bodies'))
  check('restored solver',await page.inputValue('#solver') === 'auto')
  check('merging available',await page.locator('#merge').isEnabled())
},120000)
