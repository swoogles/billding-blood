// Photos, for any app: chosen in a form, made small here, and sent straight to where they're kept, so
// the server never carries them. Or sent together to be read, and not kept. Shown over the page.
import { sendFile, sendStraight } from './files.js'
import { photoJPEG } from './thumbs.js'

const LONG_EDGE = 2000, READ_EDGE = 1568, ENCLOSED_EDGE = 1200, GIVE_UP = 60_000

const chosen = new Map() // what forms had in them, until it's sent
let count = 0

// Keeps files a form had, and names them. '' for none.
export function hold(files) {
  if (!files.length) return ''
  const name = `photos-${++count}`
  chosen.set(name, [...files])
  return name
}
export const holding = () => chosen.size > 0

// What the share sheet left for this app (web/sw.js), held like a form's files: { handle, names }, or no handle for
// none. They stay on the device until `sharedDone`, so signing in first loses nothing.
const sharedStore = async (mode, act) => {
  const db = await new Promise((done, failed) => {
    const open = indexedDB.open('shared-in', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onsuccess = () => done(open.result)
    open.onerror = () => failed(open.error)
  })
  try {
    return await new Promise((done, failed) => {
      const r = act(db.transaction('files', mode).objectStore('files'))
      r.onsuccess = () => done(r.result)
      r.onerror = () => failed(r.error)
    })
  } finally { db.close() }
}
export async function sharedIn() {
  const files = await sharedStore('readonly', s => s.get('in')).catch(() => null) ?? []
  return { handle: hold(files), names: files.map(f => f.name) }
}
export const sharedDone = () => sharedStore('readwrite', s => s.delete('in')).catch(() => {})
// A share the worker stopped reading partway (web/parts/share-in.js holds `reading` until its outcome is known). One held longer than
// this is let go, and its size given back so the page can say so (as share-in-died): null when the size wasn't known. Nothing else is kept.
const READ_LOST = 120_000
export async function lostShare() {
  const held = await sharedStore('readonly', s => s.get('reading')).catch(() => null)
  if (!held || Date.now() - held.at < READ_LOST) return null
  await sharedStore('readwrite', s => s.delete('reading')).catch(() => {})
  return { bytes: held.bytes ?? null }
}
// The files named `name`, which are off this page's hands.
export function taken(name) {
  const files = chosen.get(name) ?? []
  chosen.delete(name)
  return files
}

// At most `edge` on the longest side, as a JPEG, the right way up. A phone's own are big, and its
// camera's format isn't one every browser shows. One this browser can't read goes as it is.
async function small(file, edge = LONG_EDGE) {
  try {
    return (await photoJPEG(file, edge)).blob
  } catch (err) { console.error(JSON.stringify({ stage: 'photo-shrink', type: file.type, detail: String(err) })) }
  return file
}

// Sends the files named `name` to `path` (sendStraight). The last answer, or the first that isn't good.
export async function sendPhotos(name, path) {
  let answer = { status: 400, body: 'Choose the photos again.' }
  for (const file of taken(name)) {
    answer = await sendStraight(path, await small(file))
    if (answer.status !== 200) break
  }
  return answer
}

// Sends a request whose `body` names photos: the first of each goes in place of its name, small enough to go along.
export async function enclosed({ key, method, path, body }) {
  try {
    const all = JSON.parse(body)
    for (const [k, name] of Object.entries(all)) {
      if (!chosen.has(name)) continue
      const bytes = new Uint8Array(await (await small(taken(name)[0], ENCLOSED_EDGE)).arrayBuffer())
      let s = ''
      for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
      all[k] = btoa(s)
    }
    const r = await fetch(path, { method, body: JSON.stringify(all), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(GIVE_UP) })
    return { key, status: r.status, body: await r.text() }
  } catch (err) {
    console.error(JSON.stringify({ stage: 'photo-enclose', detail: String(err) }))
    return { key, status: 0, body: '' }
  }
}

// Sends the photos and PDFs named `name` to `path`, end to end as one file, for an answer that takes a while: what's in
// them. At most `most`. They're no bigger than whoever reads them makes use of. `soFar` hears how many percent are there.
export async function sendToRead(name, path, most, soFar) {
  const files = taken(name)
  if (!files.length) return { status: 400, body: 'Choose the photos again.' }
  if (files.length > most) return { status: 400, body: `Choose at most ${most} at a time.` }
  const parts = []
  for (const file of files) parts.push(file.type === 'application/pdf' ? file : await small(file, READ_EDGE))
  return sendFile(path, new File(parts, 'photos'), { parts: parts.map(p => ({ kind: p.type, size: p.size })) }, soFar, { tries: 1, giveUp: 90_000 })
}

const dialog = document.getElementById('photos')
dialog.querySelector('button').addEventListener('click', () => dialog.close())
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close() })
dialog.addEventListener('close', () => { stepping = null; dialog.querySelector('div').replaceChildren() })

// One photo (kit's Shown) with its title, what it is, and a way to the ones either side, which `step(-1 or 1)` asks for.
// Several (a list of links) one under another. Nothing (null) closes them.
let stepping = null
dialog.addEventListener('keydown', e => { if (stepping && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) stepping(e.key === 'ArrowLeft' ? -1 : 1) })
let swipe = null
dialog.addEventListener('pointerdown', e => { swipe = e.isPrimary ? e.clientX : null })
dialog.addEventListener('pointerup', e => {
  const by = swipe === null ? 0 : e.clientX - swipe
  if (stepping && Math.abs(by) > 60) stepping(by > 0 ? -1 : 1)
  swipe = null
})
export function showPhotos(shown, step, tool) {
  if (!shown) return dialog.close()
  if (!Array.isArray(shown)) return showOne(shown, step, tool)
  stepping = null
  dialog.querySelector('div').replaceChildren(...shown.map((link, i, links) => {
    const img = document.createElement('img')
    img.alt = links.length > 1 ? `Photo ${i + 1} of ${links.length}` : 'Photo'
    img.onerror = () => {
      const p = document.createElement('p')
      p.textContent = navigator.onLine ? "This photo couldn't be opened." : 'Photos need a connection.'
      img.replaceWith(p)
    }
    img.src = link
    return img
  }))
  if (!dialog.open) dialog.showModal()
}

function showOne({ link, title, about, fallback, before, after, tools }, step, tool) {
  const make = (tag, props) => Object.assign(document.createElement(tag), props)
  const img = make('img', { alt: title || 'Photo' })
  img.onerror = () => {
    if (fallback && img.src !== fallback) { img.src = fallback; return }
    img.replaceWith(make('p', { textContent: navigator.onLine ? "This photo couldn't be opened." : 'Photos need a connection.' }))
  }
  img.src = link
  const go = (by, text, label, on) => make('button', { type: 'button', textContent: text, disabled: !on, onclick: () => step(by), ariaLabel: label })
  stepping = by => { if (by < 0 ? before : after) step(by) }
  dialog.querySelector('div').replaceChildren(
    ...(title ? [make('h2', { textContent: title })] : []), img,
    ...(about ? [make('p', { className: 'about', textContent: about })] : []),
    ...(tools?.length ? [make('div', { className: 'tools' })] : []),
    ...(before || after ? [make('nav', {})] : []))
  dialog.querySelector('div .tools')?.append(...tools.map(t => make('button', { type: 'button', textContent: t.label, onclick: () => tool?.(t.key) })))
  const nav = dialog.querySelector('div nav')
  nav?.append(go(-1, '‹ Previous', 'Previous', before), go(1, 'Next ›', 'Next', after))
  if (!dialog.open) dialog.showModal()
}
