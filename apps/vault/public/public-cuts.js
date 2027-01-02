// Public video pages retain their native player and download. The token authorizes only reads.
import { sections } from './sections.js'

const video = document.querySelector('video')
const signal = new AbortController().signal
const make = (tag, props, ...children) => {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}
const button = (textContent, onclick, props) => make('button', { type: 'button', textContent, onclick, ...props })
const jump = t => { video.currentTime = t }
const play = () => video.play().catch(() => {})
const preferred = new URLSearchParams(location.search).get('cut')
const cuts = sections(`${location.pathname}/cuts`, {
  video, signal, button, make, jump, play, set: () => cuts.stop()
}, () => {
  video.pause()
  video.removeAttribute('src')
  video.load()
  document.getElementById('cuts').textContent = 'This link has expired.'
}, { readOnly: true, preferred })
document.getElementById('cuts').append(cuts.drawer)
if (video.readyState) cuts.onOpen()
else video.addEventListener('loadedmetadata', cuts.onOpen, { once: true })
function tick() {
  if (video.paused) return
  if (!video.seeking) cuts.advance()
  requestAnimationFrame(tick)
}
video.addEventListener('play', tick)
video.addEventListener('timeupdate', () => { if (!video.paused && !video.seeking) cuts.advance() })
video.addEventListener('ended', () => { if (cuts.active()) cuts.advance(true) })
