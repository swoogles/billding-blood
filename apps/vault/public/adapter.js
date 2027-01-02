// What blood-web has no command for, done by the canvas page's own modules, unchanged (BLOOD_WEB_PLAN.md, Vault): the passkey, sending
// originals, the photo viewer, the video player, passing a link on, and what the share sheet left. The island asks for each by an
// order in #bridge (vault.client.Bridge: [data-op], whose data-n goes up by one each time it's asked) and hears back in its `heard`
// field (vault.client.Told). Nothing here keeps anything of the vault on the device.
import { start, teller } from './start.js'
import { make, prove } from './passkey.js'
import { thumbnail } from './thumbs.js'
import { sendStraight, controlUpload } from './files.js'
import { sendChosen } from './sending.js'
import { hold, taken, sharedIn, sharedDone, showPhotos, lostShare } from './photos.js'
import { report } from './trouble.js'
import { films } from './film.js'
import { keeping } from './keep.js'
import { sections } from './sections.js'

const island = document.getElementById('vault')
// Signing out forgets what this browser keeps of the vault (keep.js), before the page goes (web/blood-web/start.js).
start({ app: 'vault', name: 'Vault', worker: '/next/sw.js', cache: 'vault-next', forgetFiles: () => keep.forgetAll() })
// A share the worker was still reading when it stopped is said so once, and an admin is told (server/trouble.blood).
lostShare().then(lost => { if (lost) report('share-in-died', lost.bytes === null ? 'size unknown' : `${lost.bytes} bytes`) }).catch(() => {})
const tell = teller(island)
const told = (what, body = '', status = 0) => tell({ what, status, body })

// Blurred while it's out of sight, so the app switcher's picture of it shows nothing private.
function privacy() { document.documentElement.style.filter = document.hidden ? 'blur(24px)' : '' }
document.addEventListener('visibilitychange', privacy)
privacy()

// The original is already safe. A missing preview leaves the plain tile.
async function afterUpload(file, item) {
  try {
    const { blob, ...dimensions } = await thumbnail(file)
    return await sendStraight('/api/vault/thumbs', blob, { item, ...dimensions })
  } catch { return null }
}

// Where a video was is kept only while the page is open: nothing of the vault stays on the device, but a copy kept on purpose (keep.js).
const where = new Map()
const film = films({
  saved: { get: k => where.get(k) ?? null, set: (k, v) => where.set(k, v) },
  share: () => {}, moved: () => {},
  closed: () => told('closed', 'film'),
  stepped: by => told('step', String(by)),
  acted: (action, [from, to]) => told('act', `${action} ${from} ${to}`),
  tool: key => key === 'remove-copy' ? keep.removeCopy() : told('tool', key),
})
const keep = keeping({ player: film, ended: status => told('media', '', status), dismissed: () => told('closed', 'film') })
document.getElementById('photos').addEventListener('close', () => told('closed', 'photo'))

const ops = {
  async passkey(body) {
    const { make: making, options } = JSON.parse(body)
    try { told('proof', JSON.stringify(await (making ? make : prove)(JSON.parse(options))), 200) }
    catch (err) {
      told('proof', err.name === 'NotAllowedError' ? 'Fingerprint cancelled or timed out. Try again.'
        : 'Couldn’t use a passkey. Check that your browser and device support passkeys.', 400)
    }
  },
  async send(body) {
    const { handle, about, path, multipart, most } = JSON.parse(body)
    const answer = await sendChosen(taken(handle), { path, about: JSON.parse(about), most, multipart, afterUpload,
      progress: (label, done, total) => told('progress', JSON.stringify({ label, done, total })),
      state: s => told('state', s),
      done: n => told('added', String(n)) })
    told('sent', answer.body ?? '', answer.status)
  },
  control: action => controlUpload(action),
  photo: body => showPhotos(body ? JSON.parse(body) : null, by => told('step', String(by)), key => told('tool', key)),
  // The player opens only after the browser has the whole video.
  film: body => {
    if (!body) { keep.close(); return film.close() }
    const f = JSON.parse(body)
    return keep.open({ ...f, nudge: 1, keepOnStop: true,
      sections: player => sections(`/api/vault/items/${f.version}/sections`, player, status => told('media', '', status), {
        share: ({ id, name }) => told('share-cut', JSON.stringify({ item: f.version, id, name }))
      }) }, f.path)
  },
  // The phone's share sheet where there is one, else copied, else shown to copy.
  async share(body) {
    const { link, title } = JSON.parse(body)
    try {
      if (navigator.share) { await navigator.share({ title, url: link }); return told('shared', 'done') }
    } catch (err) { if (err.name === 'AbortError') return told('shared', 'done') }
    try { await navigator.clipboard.writeText(link); told('shared', 'copied') }
    catch { told('shared', 'shown') }
  },
  // Done, or dropped (cancelled, or a send that failed): what was kept is forgotten. Asked, it's offered, and a share the device
  // refused (web/parts/share-in.js) says why, once, from the address it came back to.
  async shared(body) {
    if (body === 'done' || body === 'drop') return sharedDone()
    const url = new URL(location.href)
    let refused = ''
    if (url.searchParams.get('shared') === '0') {
      refused = url.searchParams.get('why') || 'failed'
      url.searchParams.delete('shared')
      url.searchParams.delete('why')
      history.replaceState(null, '', url)
    }
    told('shared-in', JSON.stringify({ ...(await sharedIn()), refused }), 200)
  },
}

// Each order once, as it's asked; then any form the island drew opens over everything, a viewer too.
const done = {}
new MutationObserver(() => {
  for (const { dataset: { op, n, body } } of island.querySelectorAll('[data-op]')) {
    if (+n <= (done[op] ?? 0)) continue
    done[op] = +n
    Promise.resolve(ops[op]?.(body)).catch(err => console.error(JSON.stringify({ stage: `vault-${op}`, detail: String(err) })))
  }
  for (const d of island.querySelectorAll('dialog[data-modal]:not([open])')) d.showModal()
}).observe(island, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-n'] })

// Files chosen are held here and named in the form's hidden field; Escape is a form's Cancel, so the island knows it's gone.
island.addEventListener('change', e => { const to = e.target.dataset?.hold; if (to) e.target.form.elements[to].value = hold(e.target.files) })
island.addEventListener('cancel', e => {
  if (!e.target.matches?.('dialog[data-modal]')) return
  e.preventDefault()
  e.target.querySelector('[data-cancel]')?.click()
}, true)
