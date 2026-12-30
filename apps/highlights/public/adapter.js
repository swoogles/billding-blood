// What blood-web has no command for yet, and so is written by hand (BLOOD_WEB_PLAN.md, H4). Remove each part when it does.

import { start } from './start.js'

// The menu every app shares, and the worker that keeps this version on the device (web/blood-web).
const worker = new URL('./sw.js', import.meta.url).pathname
start({ app: 'highlights', name: 'Highlights', worker, cache: worker === '/sw.js' ? 'highlights' : 'highlights-next' })

// A button with data-share (an address here) passes it to the share sheet, or else copies it, or else shows it to copy.
const said = document.getElementById('said')
document.addEventListener('click', async e => {
  const button = e.target.closest?.('[data-share]')
  if (!button) return
  const url = new URL(button.dataset.share, location.href).href
  try {
    if (navigator.share) return await navigator.share({ title: document.title, text: button.dataset.shareText, url })
  } catch (err) {
    if (err.name === 'AbortError') return
  }
  try {
    await navigator.clipboard.writeText(url)
    said.textContent = 'Link copied'
    setTimeout(() => { said.textContent = '' }, 2500)
  } catch {
    prompt('Copy this link', url)
  }
})
