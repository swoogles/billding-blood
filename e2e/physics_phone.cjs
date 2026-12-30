const {run,check,until} = require('./harness.cjs')

run(async person => {
  const p = await person('physics')
  await until('ready', async () => (await p.locator('#stats').textContent()).includes('bodies'))
  // The controls start closed; this wants a small scene.
  await p.locator('#count').evaluate(s => { s.value = '1536'; s.dispatchEvent(new Event('change')) })
  await until('restarted small', async () => (await p.locator('#stats').textContent()).includes('1536 bodies'))
  await p.click('#play')
  for (const [width,height] of [[390,660],[320,480],[568,320],[844,390],[430,820]]) {
    await p.setViewportSize({width,height})
    const visible = async selector => p.locator(selector).evaluate(e => {
      const r=e.getBoundingClientRect(), v=window.visualViewport
      return r.width>0 && r.height>0 && r.top>=-.5 && r.bottom<=v.height+.5 && r.left>=-.5 && r.right<=v.width+.5
    })
    await p.click('#toggle')
    check(`${width}×${height}: controls and playback fit`, await visible('#settings') && await visible('#toggle') && await visible('#dock'))
    await p.check('#merge')
    check('last option accessible',await visible('#merge'))
    await p.uncheck('#merge')
    await p.click('#toggle')
    await p.click('#apps button[aria-label="Account"]')
    check('account menu fits',await visible('#account'))
    await p.keyboard.press('Escape')
    await p.click('#follow')
    await p.click('#edit')
    check('editor fits',await visible('#editor'))
    await p.click('#cancel')
    await p.click('#home')
  }
})
