// For reports people paste into a message: what they're using, and copying it.
export async function device() {
  let about = navigator.userAgent
  try {
    const d = await navigator.userAgentData.getHighEntropyValues(['model','platformVersion','fullVersionList'])
    const browser = d.fullVersionList.filter(b => !/not.*brand/i.test(b.brand)).map(b => `${b.brand} ${b.version}`).join(', ')
    about = [d.model, `${d.platform} ${d.platformVersion}`, browser].filter(Boolean).join(' · ')
  } catch {} // Only Chrome says more than the user agent.
  return `${about} · ${navigator.hardwareConcurrency} cores${navigator.deviceMemory ? ` · ${navigator.deviceMemory} GB or more` : ''} · ${innerWidth}×${innerHeight} at ${devicePixelRatio.toFixed(2)}x`
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true } catch {}
  const area = document.createElement('textarea')
  area.value = text
  document.body.append(area)
  area.select()
  const done = document.execCommand('copy')
  area.remove()
  return done
}
