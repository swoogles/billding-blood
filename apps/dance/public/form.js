import { hold } from './photos.js'

// The one form every app uses: the module says what's in it, and hears what was filled in.
export function forms(filled) {
  const dialog = document.getElementById('form'), part = s => dialog.querySelector(s)
  let asked = null
  let picked = null
  // A single choice commits immediately. Suggestions only highlight a button.
  function picker({ value, choices, suggest, tones = [], captions = [] }) {
    const grid = document.createElement('div')
    grid.className = 'picker'
    const buttons = new Map()
    for (const [index, choice] of choices.entries()) {
      const button = document.createElement('button')
      if (Number.isInteger(tones[index])) button.style.setProperty('--choice', `#${tones[index].toString(16).padStart(6, '0')}`)
      button.type = 'button'
      button.disabled = choice === value
      button.textContent = button.disabled ? `✓ ${choice}` : choice
      if (captions[index]) {
        const detail = document.createElement('small')
        detail.textContent = captions[index]
        button.append(detail)
      }
      button.onclick = () => { picked = choice; dialog.close('ok') }
      buttons.set(choice, button)
      grid.append(button)
    }
    if (suggest && navigator.onLine && document.documentElement.dataset.suggestions === 'on') {
      const ask = document.createElement('button'), note = document.createElement('p')
      ask.type = 'button'
      ask.className = 'suggest'
      ask.textContent = 'Suggest with Claude'
      note.role = 'status'
      note.textContent = 'Sends the item name and current section to Claude.'
      ask.onclick = async () => {
        ask.disabled = true
        note.textContent = 'Checking…'
        try {
          const r = await fetch(suggest, { method: 'POST', signal: AbortSignal.timeout(10000) })
          if (!r.ok) throw Error()
          const { choice } = await r.json()
          if (!buttons.has(choice)) throw Error()
          buttons.get(choice).classList.add('recommended')
          note.textContent = choice === value ? `Already in ${value}.` : `Try ${choice}. Tap it to confirm.`
        } catch {
          note.textContent = 'No suggestion available. You can still choose a section.'
          ask.disabled = false
        }
      }
      grid.append(ask, note)
    }
    return grid
  }

  // Any of a few: what's sent back is the ones picked, with commas between.
  function some(label, value, choices) {
    const set = document.createElement('fieldset'), name = document.createElement('legend'), on = value.split(', ')
    set.className = 'some'
    name.textContent = label
    set.append(name, ...choices.map(c => {
      const row = document.createElement('label'), input = document.createElement('input')
      input.type = 'checkbox'
      input.checked = on.includes(c)
      input.value = c
      row.append(input, c)
      return row
    }))
    return set
  }

  // `kind` is text, note, long, number, date, time, phone, link, choice, some, photos, pages, pdf, video or sound.
  function field({ label, value, kind, choices, hint, accept, capture }, i) {
    if (kind === 'some') return some(label, value, choices)
    const row = document.createElement('label')
    row.append(label)
    const input = document.createElement(kind === 'choice' ? 'select' : kind === 'note' || kind === 'long' ? 'textarea' : 'input')
    if (kind === 'choice') for (const c of choices) input.append(new Option(c, c))
    else input.placeholder = hint
    if (kind === 'long') input.className = 'long'
    if (kind === 'text') { input.maxLength = 200; input.autocomplete = 'off' }
    if (kind === 'date' || kind === 'time') input.type = kind
    if (kind === 'pdf') { input.type = 'file'; input.accept = 'application/pdf,.pdf'; input.required = true }
    if (kind === 'photos') { input.type = 'file'; input.accept = 'image/*'; input.multiple = true }
    if (kind === 'pages') { input.type = 'file'; input.accept = 'image/*,application/pdf'; input.multiple = true; input.required = true }
    if (kind === 'video') { input.type = 'file'; input.accept = 'video/*'; input.required = true }
    if (kind === 'files') {
      input.type = 'file'
      input.accept = accept
      input.required = true
      input.multiple = !capture
      if (capture) input.setAttribute('capture', capture)
    }
    if (kind === 'sound') { input.type = 'file'; input.accept = 'audio/*,.mp3,.m4a'; input.required = true }
    if (kind === 'phone') { input.type = 'tel'; input.maxLength = 32 }
    if (kind === 'link') { input.type = 'url'; input.maxLength = 2000; input.required = true; input.autocomplete = 'off'; input.autocapitalize = 'off' }
    if (kind === 'number') { input.inputMode = 'numeric'; input.maxLength = 3 }
    if (kind === 'text' && choices.length) {
      const list = document.createElement('datalist')
      list.id = `offers-${i}`
      for (const c of choices) list.append(new Option(c, c))
      input.setAttribute('list', list.id)
      row.append(list)
    }
    if (input.type !== 'file') input.value = value
    row.append(input)
    return row
  }

  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'ok' && dialog.returnValue !== 'extra') return
    const values = [...part('.fields').children].flatMap(row => row.className === 'some'
      ? [[...row.querySelectorAll(':checked')].map(e => e.value).join(', ')]
      : [...row.querySelectorAll('input, select, textarea')].map(e => e.type === 'file' ? hold(e.files) : e.value))
    filled({ id: asked.id, extra: dialog.returnValue === 'extra', values: picked === null ? values : [picked] })
  })

  return {
    ask(form) {
      asked = form
      picked = null
      part('h2').textContent = form.title
      part('.about').textContent = form.about
      part('.about').hidden = !form.about
      const sheet = form.fields.length === 1 && form.fields[0].kind === 'sheet'
      dialog.classList.toggle('sheet', sheet)
      const quick = sheet || (form.fields.length === 1 && form.fields[0].kind === 'picker')
      part('.fields').replaceChildren(...(quick ? [picker(form.fields[0])] : form.fields.map(field)))
      part('[value=ok]').hidden = quick
      part('[value=ok]').textContent = form.ok
      part('[value=ok]').className = form.danger ? 'danger' : 'primary'
      part('[value=cancel]').autofocus = !!form.danger
      part('[value=extra]').textContent = form.extra
      part('[value=extra]').hidden = !form.extra
      part('[value=extra]').classList.toggle('mild', !!form.mild)
      dialog.returnValue = ''
      dialog.showModal()
    },
    isOpen: () => dialog.open,
  }
}
