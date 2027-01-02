// Keeping a Vault video on this device (V13), for a member and for a named recipient alike. Each time a video is opened its
// descriptor is asked for again: that is the authorization check. Then a copy this browser already keeps, and has verified,
// plays from its own file with no request to the bucket. Anything else plays only when the person asks: Watch now streams,
// and Keep in this browser saves a copy through web/media-transfer.js, which resumes from what is durable. A browser without
// that storage, and a file the person picks, get the browser's own download, which Vault can't pause or resume. A refused
// descriptor or link stops everything and keeps nothing.
import { accountsKept, capabilities, clearAccount, connect, remove, resolve } from './local-media.js'
import { transfer } from './media-transfer.js'

// "1.5 MB", as a phone's files show it.
export const size = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} kB` : `${n} bytes`

// Statuses that end access: nothing more is asked for, and nothing is kept.
const ENDED = [401, 403, 404, 410, 423]
const WHERE = 'Keep in this browser saves a private copy for this account. Vault checks access online, then plays the copy even after app updates. Signing out or clearing browser storage removes it.'
const HOW = 'Download: the browser saves the video itself. On an iPhone it goes to Files, usually On My iPhone, then Downloads. On Android it goes to Downloads, which the Files app shows. Vault can’t pause or resume a download.'
const WORDS = {
  missing: 'Not kept in this browser. Watch now streams once. Keep in this browser saves it for repeat playback.',
  ready: 'Kept in this browser. It plays here without going to Vault’s storage.',
  changed: 'The copy kept here isn’t this video, so it won’t play. Remove it, then save again.',
  failed: 'Couldn’t check the copy kept here. Try again.',
}
const NOTES = {
  ready: () => 'Kept in this browser. Play it here, as often as you like, without going to Vault’s storage.',
  paused: c => `Paused at ${size(c.done)} of ${size(c.d.bytes)}. Resume when you’re ready.`,
  cancelled: () => 'Cancelled. Nothing was kept.',
  denied: () => 'Access to this video has ended, so nothing was kept.',
  changed: () => 'The video changed while it was being kept, so that copy was thrown away. Save again to start over.',
  quota: () => 'There isn’t room in this browser for it. Keeping a copy needs about twice the video’s size free while it’s made. Free some space, or download it instead.',
  busy: () => 'It’s already being kept in another tab.',
  unsupported: () => 'This browser can’t keep videos here. Download it instead.',
  'range-hidden': c => 'Vault’s storage server didn’t expose the byte range needed to verify this video. ' +
    (c.done ? `${size(c.done)} saved. Continue saving later.` : 'Nothing saved. Try again later.') +
    ' Download saves a separate file that you’ll need to select each time.',
  failed: c => c.state === 'partial' ? 'Keeping stopped. Continue picks up where it stopped.' : 'Couldn’t keep it. Try again.',
}

// A refusal of the descriptor or of a link, with the status it came with (0: no answer at all).
class Refused extends Error { constructor(status) { super(`status ${status}`); this.status = status } }

// What a video's address answers: its descriptor, or the save or download link a descriptor asks for.
async function describe(base, use = '') {
  let res
  try { res = await fetch(use ? `${base}?use=${use}` : base, { cache: 'no-store', credentials: 'same-origin' }) } catch { throw new Refused(0) }
  if (!res.ok) { res.body?.cancel().catch(() => {}); throw new Refused(res.status) }
  try { return await res.json() } catch { throw new Refused(0) }
}

/** The keeping of one viewer's videos. `player` is web/film.js's films(...). `ended(status)` hears that access has gone (a
 *  refusal, or a save that was denied, as 403), after the panel is shut. Returns { open, watch, close, failed, forgetAll }. */
export function keeping({ player, ended = () => {}, changed = () => {} }) {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
  const head = el('h2', { id: 'keep-title' }), about = el('p', { className: 'about' }), status = el('p', { className: 'status', role: 'status' })
  const bar = el('progress', { hidden: true, max: 1, value: 0 }), row = el('div', { className: 'buttons' })
  const picker = el('input', { type: 'file', accept: 'video/*', hidden: true })
  const where = el('p', { className: 'where', textContent: WHERE })
  const panel = el('dialog', { id: 'keep' }, head, about, status, bar, row, picker, where, el('p', { className: 'where', textContent: HOW }))
  panel.setAttribute('aria-labelledby', 'keep-title')
  // Put on the page the first time it's shown, so a page that shows no video (signed out) has nothing of it in it.
  let mounted = false
  const mount = () => { if (!mounted) { mounted = true; document.body.append(panel) } }

  // The video being looked at, or null. Anything still being asked for checks it is still the one wanted.
  let cur = null, last = null, kept = null
  // Whether this browser can keep a copy at all: its own storage, which WebKit here refuses. Asked once.
  async function canKeep() {
    if (kept === null) {
      try { await navigator.storage.getDirectory(); kept = capabilities().locks } catch { kept = false }
    }
    return kept
  }

  // The person closing the panel pauses what was being kept. A panel shut on purpose (hush) has already cleared `cur`.
  panel.addEventListener('close', () => {
    if (panel.open || !cur) return
    const c = cur
    cur = null
    c.run?.pause()
  })
  // Shut on purpose: nothing is told, and what was being kept pauses (it keeps what's durable).
  function hush() {
    const c = cur
    cur = null
    c?.run?.pause()
    if (panel.open) panel.close()
  }

  const button = (label, onclick, primary = false) => el('button', { type: 'button', textContent: label, className: primary ? 'primary' : '', onclick })
  const stateWords = c => {
    if (!kept || c.d?.version == null) return 'Download saves a file on your device. Watch now streams each time. ' +
      (!kept ? 'This browser can’t store a private copy.' : 'Vault can’t verify a saved copy of this upload for automatic replay.') +
      ' To play a download here, choose “Use a file you have…” each time.'
    if (c.state === 'partial') return `Partly kept: ${size(c.done)} of ${size(c.d.bytes)}. Continue picks up where it stopped.`
    return WORDS[c.state] ?? WORDS.failed
  }
  // Draws the choices for `c`, and says `note` (or where its copy stands) above them.
  function draw(c, note) {
    mount()
    if (!panel.open) panel.showModal()
    head.textContent = c.film.title
    about.textContent = [c.d ? size(c.d.bytes) : '', c.film.about].filter(Boolean).join(' · ')
    status.textContent = note ?? stateWords(c)
    where.hidden = !kept || c.d?.version == null
    const running = !!c.run
    bar.hidden = !running
    const buttons = []
    if (running) buttons.push(button('Pause', () => c.run.pause()), button('Cancel', () => c.run.cancel()))
    else if (c.state === 'ready') buttons.push(button('Play saved copy', () => playSaved(c), true), button('Remove copy', () => forget(c)))
    else {
      if (kept && c.d?.version != null && (c.state === 'missing' || c.state === 'partial')) {
        buttons.push(button(c.paused ? 'Resume' : c.state === 'partial' ? 'Continue saving' : 'Keep in this browser', () => keep(c), true))
      }
      if (c.state === 'partial' || c.state === 'changed') buttons.push(button('Remove', () => forget(c)))
    }
    if (!running) {
      if (c.d) buttons.push(button('Download', () => download(c), !buttons.length))
      if (c.d) buttons.push(button('Use a file you have…', () => picker.click()))
      if (c.loose) buttons.push(button('Play without checking', () => playFile(c, c.loose)))
      if (c.d && c.state !== 'ready') buttons.push(button('Watch now', () => stream(c)))
      buttons.push(button('Check again', () => open(c.film, c.base)))
    }
    buttons.push(button('Close', () => panel.close()))
    row.replaceChildren(...buttons)
  }
  picker.onchange = () => { const file = picker.files[0]; picker.value = ''; if (file && cur) useFile(cur, file) }

  // Asks for the descriptor again, then where the copy stands. A refused descriptor is reported by the caller.
  async function check(c) {
    c.d = await describe(c.base)
    await refresh(c)
  }
  async function refresh(c) {
    try {
      const s = await resolve(c.d)
      c.state = s.state
      c.done = s.done
      c.file = s.file ?? null
    } catch { c.state = 'failed'; c.file = null }
    if (cur === c) changed(c.state)
  }
  // A refusal ends what's shown: access gone is said to the page (ended), and anything else is said in the panel.
  function refused(c, err) {
    if (cur !== c) return
    if (ENDED.includes(err?.status)) { hush(); return ended(err.status) }
    draw(c, err?.status === 0 ? 'Watching this needs a connection.' : 'Couldn’t open this video. Try again.')
  }

  function playLocal(c) {
    last = c
    hush()
    player.show({ ...c.film, local: c.file })
  }
  function playFile(c, file) {
    last = c
    hush()
    player.show({ ...c.film, local: file })
  }
  // The stream is asked for now, and only now: the person chose Watch now, or a saved copy couldn't be used.
  function stream(c) {
    hush()
    player.show({ ...c.film, stream: true, path: `${c.base}?use=stream` })
  }

  // Opens the panel for `film` at `base`, the video's address. A verified copy plays at once, unless the choices are wanted.
  async function open(film, base, { choose = false } = {}) {
    hush()
    const c = { film, base, d: null, state: 'missing', done: 0, file: null, run: null, paused: false, loose: null }
    cur = c
    await canKeep()
    if (cur !== c) return
    draw(c, 'Checking this video…')
    try { await check(c) } catch (err) { return refused(c, err) }
    if (cur !== c) return
    if (c.state === 'ready' && !choose) return playLocal(c)
    draw(c)
  }
  // If the person asked for their saved copy, never silently replace it with a stream.
  async function watch(film, base, localOnly = false) {
    hush()
    const c = { film, base, d: null, state: 'missing', done: 0, file: null, run: null, paused: false, loose: null }
    cur = c
    try { await check(c) } catch (err) { return refused(c, err) }
    if (cur !== c) return
    if (c.state === 'ready') return playLocal(c)
    if (localOnly || !['missing', 'unverified'].includes(c.state)) {
      await canKeep()
      if (cur === c) draw(c)
      return
    }
    hush()
    stream(c)
  }

  async function playSaved(c) {
    try { await check(c) } catch (err) { return refused(c, err) }
    if (cur !== c) return
    if (c.state === 'ready') return playLocal(c)
    draw(c)
  }

  // Keeps a copy, or resumes one. Pause and cancel are the panel's own buttons while it runs.
  async function keep(c) {
    // Ask for protection from automatic eviction only on an explicit save.
    navigator.storage?.persist?.().catch(() => {})
    let first
    try { first = await describe(c.base, 'save') } catch (err) { return refused(c, err) }
    if (cur !== c) return
    c.paused = false
    c.run = transfer(first, 'opfs', () => describe(c.base, 'save'), (done, total) => {
      bar.max = total
      bar.value = done
      status.textContent = `Keeping… ${size(done)} of ${size(total)}`
    })
    draw(c, 'Keeping…')
    const result = await c.run.result
    c.run = null
    c.paused = result === 'paused'
    await refresh(c)
    if (cur !== c) return
    if (result === 'unsupported') kept = false
    if (result === 'denied') { hush(); return ended(403) }
    const note = NOTES[result]?.(c) ?? NOTES.failed(c)
    draw(c, note)
  }

  // Removes the copy kept here. A file that was downloaded or picked is never touched.
  async function forget(c) {
    if (c.run) { c.run.cancel(); await c.run.result.catch(() => {}) }
    await remove(c.d)
    c.loose = null
    if (cur !== c) return
    await refresh(c)
    draw(c, 'Removed from this browser. Files you downloaded or kept elsewhere are untouched.')
  }

  // Export a verified copy locally when possible. Recheck authorization even for a local export.
  async function download(c) {
    const local = c.state === 'ready'
    let got
    try { got = await describe(c.base, local ? '' : 'download') } catch (err) { return refused(c, err) }
    if (cur !== c) return
    if (local && (got.account !== c.d.account || got.item !== c.d.item || got.version !== c.d.version || got.bytes !== c.file.size)) {
      return draw(c, 'This video changed. Check again before downloading.')
    }
    const href = local ? URL.createObjectURL(c.file) : got.url
    if (!href) return draw(c, 'Couldn’t start the download. Try again.')
    const a = Object.assign(document.createElement('a'), { href, download: got.name || c.film.title })
    document.body.append(a)
    a.click()
    a.remove()
    if (local) setTimeout(() => URL.revokeObjectURL(href), 60_000)
    draw(c, 'Sent to your browser to download. Check Downloads or Files.')
  }

  // A file the person picked, checked against the copy kept here. Without a copy to check it with, it plays for this visit only.
  async function useFile(c, file) {
    let s
    try { s = await connect(c.d, file) } catch { return draw(c, 'Couldn’t read that file. Try another.') }
    if (cur !== c) return
    if (s.state === 'ready') return playFile(c, s.file)
    if (s.state === 'unverified') {
      c.loose = file
      return draw(c, 'This browser hasn’t checked this file against the video, so it isn’t kept. It can play here for this visit only.')
    }
    draw(c, 'That file isn’t this video, so it wasn’t played.')
  }

  // When a copy can't play here: the choices again, for the same video.
  function failed() {
    if (last) open(last.film, last.base, { choose: true })
  }

  // Sign-out: what's being kept stops, and every copy this browser keeps for any account on this origin is deleted.
  async function forgetAll() {
    const c = cur
    hush()
    if (c?.run) await c.run.result.catch(() => {})
    for (const account of await accountsKept()) await clearAccount(account)
  }

  return { open, watch, close: hush, failed, forgetAll }
}
