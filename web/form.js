import { hold } from './photos.js'

// The one form every app uses: the module says what's in it, and hears what was filled in.
export function forms(filled) {
  const dialog = document.getElementById('form'), part = s => dialog.querySelector(s)
  let asked = null

  // `kind` is text, note, long, number, date, choice or photos.
  function field({ label, value, kind, choices, hint }, i) {
    const row = document.createElement('label')
    row.append(label)
    const input = document.createElement(kind === 'choice' ? 'select' : kind === 'note' || kind === 'long' ? 'textarea' : 'input')
    if (kind === 'choice') for (const c of choices) input.append(new Option(c, c))
    else input.placeholder = hint
    if (kind === 'long') input.className = 'long'
    if (kind === 'text') { input.maxLength = 200; input.autocomplete = 'off' }
    if (kind === 'date') input.type = 'date'
    if (kind === 'photos') { input.type = 'file'; input.accept = 'image/*'; input.multiple = true }
    if (kind === 'number') { input.inputMode = 'numeric'; input.maxLength = 3 }
    if (kind === 'text' && choices.length) {
      const list = document.createElement('datalist')
      list.id = `offers-${i}`
      for (const c of choices) list.append(new Option(c, c))
      input.setAttribute('list', list.id)
      row.append(list)
    }
    if (kind !== 'photos') input.value = value
    row.append(input)
    return row
  }

  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'ok' && dialog.returnValue !== 'extra') return
    const values = [...dialog.querySelectorAll('.fields :is(input, select, textarea)')].map(e => e.type === 'file' ? hold(e.files) : e.value)
    filled({ id: asked.id, extra: dialog.returnValue === 'extra', values })
  })

  return {
    ask(form) {
      asked = form
      part('h2').textContent = form.title
      part('.about').textContent = form.about
      part('.about').hidden = !form.about
      part('.fields').replaceChildren(...form.fields.map(field))
      part('[value=ok]').textContent = form.ok
      part('[value=ok]').className = form.danger ? 'danger' : 'primary'
      part('[value=cancel]').autofocus = !!form.danger
      part('[value=extra]').textContent = form.extra
      part('[value=extra]').hidden = !form.extra
      dialog.returnValue = ''
      dialog.showModal()
    },
    isOpen: () => dialog.open,
  }
}
