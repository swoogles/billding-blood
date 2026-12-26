import { begin, tell } from '/page.js'
import { stage, closeStage, picks, stageNote, filmStage, filmLineup, stagePlay } from './stage.js'
import { drafts } from '/drafts.js'
import { kept } from '/outbox.js'

// Shared links from the Scala page keep their fragment across the redirect.
const legacy = location.hash.slice(1).toLowerCase()
const query = new URLSearchParams(location.search)
if (['music', 'videos', 'schedule'].includes(legacy) && !query.has('show')) {
  query.set('show', legacy)
  history.replaceState(null, '', `?${query}`)
}

const storage = kept('dance')
const account = () => storage.get('who')
const active = () => document.querySelector('#formations[open]')
const local = drafts(account, (path, status) => {
  if (active()?.path === path) active().sync(status)
})

async function snapshot(path, raw, offline) {
  const sheet = JSON.parse(raw)
  const owner = account()
  if (!owner || owner !== sheet.owner || !sheet.positions) return raw
  const row = await local.load(path)
  if (owner !== account()) throw Error('Account changed')
  const version = row?.version ?? '', pending = row?.queue.length ?? 0
  const conflict = row?.conflict ?? ''
  const document = { sheet }
  const backups = row?.backups?.length ?? 0
  if (row?.document) {
    if (offline || pending) return JSON.stringify({ document: row.document, version, pending, conflict, backups, writable: true })
    const old = row.document.sheet.blocking, current = sheet.blocking
    if (JSON.stringify(old.teams) === JSON.stringify(current.teams) &&
        JSON.stringify(old.stage) === JSON.stringify(current.stage)) document.history = row.document.history
    await local.refresh(path, version, document)
  }
  return JSON.stringify({ document, version, pending, conflict, backups, writable: true })
}

function download(data) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = 'formation-backup.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

async function recover(panel) {
  const row = await local.load(panel.path)
  if (!row || row.version !== panel.version) { panel.failed('Draft changed. Close and reopen.'); return }
  const dialog = document.createElement('dialog')
  dialog.innerHTML = `<h2>Formation drafts</h2><p></p><form method="dialog">
    <button value="close">Close</button><button value="download">Export backup</button>
    <button value="archive">Back up and reopen</button></form>`
  dialog.querySelector('p').textContent = row.conflict
    ? `${row.conflict}. ${row.queue.length} unsent changes. Back up and reopen keeps this draft on this device, stops sending its changes and opens the server version. Export a copy before signing out.`
    : `${row.backups.length} previous drafts on this device. Export a copy before signing out.`
  dialog.querySelector('[value=archive]').hidden = !row.conflict
  document.body.append(dialog)
  dialog.onclose = async () => {
    dialog.remove()
    if (dialog.returnValue === 'download') download(row)
    if (dialog.returnValue !== 'archive') return
    try {
      const response = await fetch(panel.path, { signal: AbortSignal.timeout(15000) })
      if (!response.ok || (await response.json()).owner !== account()) throw Error()
      await local.archive(panel.path, panel.version)
      panel.close()
      panel.addEventListener('close', () => tell(4, 'ReopenStage'), { once: true })
    } catch { panel.failed('Could not reopen. Connect and check your account.') }
  }
  dialog.showModal()
}

async function stageChange({ body }) {
  const panel = active()
  if (!panel) return
  const { document, change, index, spans, passes } = JSON.parse(body)
  try {
    const row = await local.save(panel.path, {
      owner: change.owner, version: panel.version, document,
      request: { path: panel.path + '/positions', body: JSON.stringify(change) }
    })
    panel.version = row.version
    panel.committed(index, document.sheet, document.history, change.movement, spans, passes)
  } catch {
    panel.failed('Not saved. Reopen to check your draft and device storage.')
  }
}

// New names go the same way as moves: kept with the draft first, then sent in order.
async function stageNames({ body }) {
  const panel = active()
  if (!panel) return
  const { document, change, people } = JSON.parse(body)
  try {
    const row = await local.save(panel.path, {
      owner: change.owner, version: panel.version, document,
      request: { path: panel.path + '/names', body: JSON.stringify(change) }
    })
    panel.version = row.version
    panel.renamed(people)
  } catch {
    panel.failed('Not saved. Reopen to check your draft and device storage.')
  }
}

async function beforeLogout() {
  if (local.busy()) return false
  try {
    if (!await local.pending()) return true
    if (!confirm('Unsent drafts are on this device. Export a backup before signing out? Cancel to keep editing.')) return false
    download(await local.exportPending())
    return confirm('Check that your backup downloaded. Signing out clears local drafts, including unsent changes. Sign out?')
  } catch {
    alert('Local drafts are unavailable. Check your device storage before signing out.')
    return false
  }
}

local.start()
begin({ app: 'dance', theme: 'pop', accent: 'fuchsia', keys: { screen: 'show', piece: 'piece', video: 'video', from: 'from', to: 'to' }, snapshot, beforeLogout,
  busy: () => local.busy() || !!active(), ops: { stage: r => stage(r, recover), filmStage, filmLineup, stagePlay, closeStage, picks, stageChange, stageNames, stageNote,
    stagePreview: r => active()?.preview(JSON.parse(r.body)) } })
