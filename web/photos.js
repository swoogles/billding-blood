// Photos, for any app: chosen in a form, made small here, and sent straight to where they're kept, so
// the server never carries them. Or sent together to be read, and not kept. Shown over the page.
import { sendFile } from './files.js'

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
    const url = URL.createObjectURL(file), img = new Image()
    try {
      img.src = url
      await img.decode()
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ink = canvas.getContext('2d')
      ink.fillStyle = '#fff'
      ink.fillRect(0, 0, canvas.width, canvas.height)
      ink.drawImage(img, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85))
      if (blob) return blob
    } finally { URL.revokeObjectURL(url) }
  } catch (err) { console.error(JSON.stringify({ stage: 'photo-shrink', type: file.type, detail: String(err) })) }
  return file
}

// Sends the files named `name` to `path`, which says where each goes and then hears that it's there.
// The last answer, or the first that isn't good.
export async function sendPhotos(name, path) {
  const files = taken(name)
  let stage = 'photo-shrink', answer = { status: 400, body: 'Choose the photos again.' }
  try {
    for (const file of files) {
      const blob = await small(file), about = JSON.stringify({ kind: blob.type, size: blob.size })
      const say = (method, to) => fetch(to, { method, body: about, headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000) })
      stage = 'photo-ticket'
      const ticket = await say('POST', path)
      if (!ticket.ok) return { status: ticket.status, body: await ticket.text() }
      const { id, url } = await ticket.json()
      stage = 'photo-send'
      const sent = await fetch(url, { method: 'PUT', body: blob, headers: { 'content-type': blob.type }, signal: AbortSignal.timeout(GIVE_UP) })
      if (!sent.ok) {
        console.error(JSON.stringify({ stage, status: sent.status, detail: (await sent.text()).slice(0, 300).replace(/https?:\S+/g, '') }))
        return { status: 502, body: "The photo couldn't be saved. Try again." }
      }
      stage = 'photo-add'
      const added = await say('PUT', `${path}/${id}`)
      answer = { status: added.status, body: await added.text() }
      if (!added.ok) return answer
    }
    return answer
  } catch (err) {
    console.error(JSON.stringify({ stage, detail: String(err) }))
    return { status: 0, body: '' }
  }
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
dialog.addEventListener('close', () => dialog.querySelector('div').replaceChildren())

export function showPhotos(links) {
  dialog.querySelector('div').replaceChildren(...links.map((link, i) => {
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
  dialog.showModal()
}
