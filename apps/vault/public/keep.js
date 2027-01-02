// Every open checks access, then the local bytes. Only an explicit confirmation can start a transfer.
import { accountsKept, capabilities, clearAccount, remove, resolve } from './local-media.js'
import { transfer } from './media-transfer.js'

export const size = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} kB` : `${n} bytes`
const notes = {
  cancelled: 'Cancelled. Nothing was kept.',
  changed: 'The video changed. Open it again to save the new version.',
  busy: 'Already saving in another tab.',
  unsupported: 'This browser lacks the file storage Vault needs for video. Update to Safari 26 or later, or use a current Chrome, Edge or Firefox browser. On iPhone or iPad, update iOS or iPadOS.',
  blocked: 'Vault couldn’t access browser storage. Open this link in a regular browser window outside Private or Incognito mode, and allow site data for Vault.',
  'range-hidden': 'The storage server didn’t expose the byte range needed to verify this video.',
  failed: 'Couldn’t finish saving. Try again.',
}
const space = c => `There isn’t room in this browser. Saving this video needs about ${size(2 * c.d.bytes - c.done)} free. Remove other saved copies or free space on this device, then reopen the video.`

async function describe(base, use = '') {
  const r = await fetch(use ? `${base}?use=${use}` : base, { cache: 'no-store' })
  if (!r.ok) throw r
  return r.json()
}
const same = (a, b) => ['account', 'item', 'version', 'bytes'].every(k => a[k] === b[k])
// How a kept save went: its size, time, slices and whether it resumed. Nothing names the video. A report that doesn't arrive
// changes nothing the person sees.
function reportSave(stats) {
  fetch('/api/vault/save-stats', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(stats), cache: 'no-store', keepalive: true }).catch(() => {})
}

export function keeping({ player, ended, changed = () => {}, dismissed = () => {} }) {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
  const head = el('h2', { id: 'keep-title' }), about = el('p'), status = el('p', { className: 'status', role: 'status' })
  const bar = el('progress', { hidden: true, max: 1, value: 0 }), row = el('div', { className: 'buttons' })
  const panel = el('dialog', { id: 'keep' }, head, about, status, bar, row)
  panel.setAttribute('aria-labelledby', 'keep-title')
  bar.setAttribute('aria-label', 'Saved')
  let cur, playing, temporary
  function close() {
    const c = cur
    cur = null
    clearTimeout(c?.timer)
    c?.run?.pause()
    if (panel.open) panel.close()
  }
  function dismiss() { close(); dismissed() }
  panel.oncancel = e => { e.preventDefault(); dismiss() }

  function draw(c, note, label, act) {
    if (cur !== c) return
    clearTimeout(c.timer)
    head.textContent = c.film.title
    about.textContent = c.film.about
    status.textContent = note
    bar.hidden = !c.run
    const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className })
    row.replaceChildren()
    if (label) row.append(button(label, act, 'primary'))
    if (c.run) row.append(button('Cancel', () => c.run?.cancel()))
    else row.append(button('Close', dismiss))
    if (!panel.isConnected) document.body.append(panel)
    if (!panel.open) panel.showModal()
  }
  function refused(c, err) {
    if (cur !== c) return
    if ([401, 403, 404, 410, 423].includes(err?.status)) {
      close()
      temporary = null
      return ended(err.status)
    }
    draw(c, 'Couldn’t open this video. Check your connection and try again.', 'Retry', () => open(c.film, c.base))
  }
  function play(c, file) {
    close()
    playing = c
    changed('ready')
    player.show({ ...c.film, local: file })
  }
  function confirmSave(c, note) {
    const remaining = size(c.d.bytes - c.done)
    const warning = c.tab ? `This older upload can only be saved for this tab. Download ${remaining}? This may use mobile data.`
      : `Download ${remaining} to this browser? This may use mobile data.`
    draw(c, note ? `${note} ${warning}` : warning, c.paused ? 'Resume' : c.done ? 'Continue saving' : 'Keep in this browser', () => save(c))
  }
  async function open(film, base) {
    close()
    const c = cur = { film, base, done: 0 }
    c.timer = setTimeout(() => draw(c, 'Checking saved video…'), 400)
    try { c.d = await describe(base) } catch (err) { return refused(c, err) }
    if (cur !== c) return
    if (!isSecureContext) return draw(c, 'Browser storage requires a secure connection. Open Vault over HTTPS.')
    const caps = capabilities()
    if (!caps.opfs || !caps.locks || !window.FileSystemFileHandle?.prototype.createWritable) return draw(c, notes.unsupported)
    let dir
    try { dir = await navigator.storage.getDirectory() } catch (err) {
      return draw(c, err.name === 'QuotaExceededError' ? space(c) : notes.blocked)
    }
    if (cur !== c) return
    if (temporary && same(c.d, temporary.d)) return play(c, temporary.file)
    c.tab = !c.d.version
    if (!c.tab) {
      const s = await resolve(c.d).catch(() => ({ state: 'failed' }))
      if (cur !== c) return
      if (s.state === 'ready') return play(c, s.file)
      changed(s.state)
      if (s.state === 'changed') return draw(c, 'The saved copy is damaged.', 'Remove copy', () => forget(c))
      if (!['partial', 'missing'].includes(s.state)) return draw(c, `Couldn’t check the copy kept here. ${notes.blocked}`)
      c.done = s.done
      // Some browsers expose the API but refuse writes. Find out before asking for any video bytes.
      const probe = `vault-check-${crypto.randomUUID()}`
      try {
        const handle = await dir.getFileHandle(probe, { create: true })
        await (await handle.createWritable()).close()
      } catch (err) {
        return draw(c, err.name === 'QuotaExceededError' ? space(c) : notes.blocked)
      } finally { await dir.removeEntry(probe).catch(() => {}) }
    }
    confirmSave(c)
  }

  // Older direct uploads lack a stable version. Keep one complete Blob only for this tab.
  async function inTab(c, first) {
    const controller = new AbortController()
    c.run = { cancel: () => controller.abort(), pause: () => controller.abort() }
    draw(c, 'Saving in this tab…')
    bar.removeAttribute('value')
    try {
      const r = await fetch(first.url, { signal: controller.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!r.ok) throw Error()
      const file = await r.blob()
      if (file.size !== first.bytes) throw Error()
      return file
    } finally { c.run = null }
  }
  async function save(c) {
    if (cur !== c || c.run) return
    draw(c, 'Preparing…')
    if (!c.tab) navigator.storage.persist?.().catch(() => {})
    try {
      const first = await describe(c.base, c.d.version ? 'save' : 'download')
      if (cur !== c) return
      if (!same(c.d, first)) return draw(c, notes.changed)
      let file
      if (c.tab) {
        file = await inTab(c, first)
      } else {
        bar.max = first.bytes
        bar.value = c.done
        c.run = transfer(first, 'opfs', () => describe(c.base, 'save'), (done, total) => {
          if (cur !== c) return
          bar.value = done
          status.textContent = `Saving ${size(done)} of ${size(total)}…`
        }, { saved: reportSave })
        draw(c, 'Saving…', 'Pause', () => c.run?.pause())
        const result = await c.run.result
        c.run = null
        if (cur !== c) return
        if (result === 'denied') return refused(c, { status: 403 })
        const s = await resolve(c.d).catch(() => null)
        if (cur !== c) return
        if (!s) return draw(c, notes.blocked)
        changed(s.state)
        if (s.state !== 'ready') {
          c.done = s.done
          c.paused = result === 'paused'
          if (result === 'quota') return draw(c, space(c))
          if (result === 'unsupported' || result === 'busy') return draw(c, notes[result])
          return confirmSave(c, c.paused ? `Paused at ${size(c.done)}.` : notes[result] ?? notes.failed)
        }
        file = s.file
      }
      // A large save can outlast the invitation or the unlock.
      if (cur !== c) return
      const now = await describe(c.base)
      if (cur !== c) return
      if (!same(now, c.d)) return draw(c, notes.changed)
      if (c.tab) temporary = { d: c.d, file }
      play(c, file)
    } catch (err) {
      if (err.name === 'AbortError') return confirmSave(c, notes.cancelled)
      refused(c, err)
    }
  }
  async function forget(c) {
    try {
      if (c.tab) temporary = null
      else await remove(c.d)
      changed('missing')
      if (cur === c) dismiss()
      if (playing === c) player.close()
    } catch { alert('Couldn’t remove the saved copy. Try again.') }
  }
  function removeCopy() {
    if (playing && confirm('Remove this browser’s copy? The original stays in Vault.')) return forget(playing)
  }
  async function forgetAll() {
    const c = cur
    close()
    playing = temporary = null
    await c?.run?.result?.catch(() => {})
    for (const account of await accountsKept()) await clearAccount(account)
  }
  return { open, close, removeCopy, forgetAll }
}
