// A drop of Blood in the bar, for a while after something happens that Blood made easy. A page says it happened by drawing
// `<i data-shine="its-id" data-n="…">`, its count one higher each time; several ids, apart by spaces, when it took more than one
// thing Blood does well. With one, the drop opens that highlight, with the code behind it. With several, it opens a peek at each:
// its title and what it's about, a way to its highlight and to its code on GitHub. The first time each one shines on this device, its
// title comes up above the drop too. The build fills in SHONE (tools/highlights.mjs `shineAt`): each highlight the code shines, by id.
const SHONE = {}
// How long the drop stays, and how long a title it hasn't shown before stays up beside it.
const STAYS = 30_000, TELLS = 7_000

const DROP = '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5C9 7 5.5 10.6 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10.6 15 7 12 2.5Z"/><path class="glint" d="M9.2 14.2a3 3 0 0 0 2.3 3.1" fill="none" stroke-width="1.6" stroke-linecap="round"/></svg>'

const made = (tag, about, ...inside) => {
  const e = Object.assign(document.createElement(tag), about)
  e.append(...inside)
  return e
}

// The title goes above the drop, kept on the screen, its point at the drop.
function place(link) {
  const told = link.querySelector('.told'), drop = link.getBoundingClientRect(), wide = told.offsetWidth
  const middle = drop.left + drop.width / 2, left = Math.max(8, Math.min(innerWidth - wide - 8, middle - wide / 2))
  told.style.left = `${left}px`
  told.style.bottom = `${innerHeight - drop.top + 8}px`
  told.style.setProperty('--point', `${middle - left}px`)
}

/** The drop for the bar `#apps`: `saved` keeps which have been told on this device, and `where` is the highlights' address. */
export function shining(saved, where) {
  const bar = document.getElementById('apps')
  let link = null, peek = null, shown = [], gone = 0, told = 0
  // Its own page, or its code on GitHub before the bar knows where the highlights are.
  const page = id => where() ? `${where()}?show=${encodeURIComponent(id)}` : SHONE[id].link
  function make() {
    const a = made('a', { id: 'shine', target: '_blank', rel: 'noopener', hidden: true, innerHTML: DROP }, made('span', {}, 'Blood'), made('span', { className: 'told' }))
    // Another site: blood-web's router mustn't take it.
    a.dataset.native = ''
    // Several: a peek at each first.
    a.onclick = e => {
      if (shown.length < 2) return
      e.preventDefault()
      clearTimeout(gone)
      a.classList.remove('telling')
      peek.replaceChildren(made('p', {}, 'Made with Blood'), ...shown.map(id => made('section', {},
        made('h2', {}, SHONE[id].title),
        made('p', { className: 'about' }, SHONE[id].about),
        made('div', {},
          made('a', { href: page(id), target: '_blank', rel: 'noopener' }, 'See how'),
          made('a', { href: SHONE[id].link, target: '_blank', rel: 'noopener' }, 'Code on GitHub')))))
      // Just above the bar, however tall the bar is on this page.
      peek.style.bottom = `${innerHeight - bar.getBoundingClientRect().top + 8}px`
      peek.showPopover()
    }
    peek = made('div', { id: 'shone', popover: 'auto' })
    peek.setAttribute('aria-label', 'Made with Blood')
    // Gone once it's put away, as it would have gone.
    peek.addEventListener('toggle', e => { if (e.newState === 'closed') gone = setTimeout(() => { a.hidden = true }, STAYS) })
    bar.prepend(a)
    document.body.append(peek)
    return a
  }
  function shine(ids) {
    ids = ids.filter(id => SHONE[id])
    if (!ids.length || !bar) return
    link ??= make()
    shown = ids
    const titles = ids.map(id => SHONE[id].title)
    link.href = page(ids[0])
    link.title = ids.length > 1 ? `Made with Blood, ${ids.length} ways: ${titles.join('; ')}` : `Made with Blood: ${titles[0]}`
    link.setAttribute('aria-label', link.title)
    if (ids.length > 1) link.setAttribute('aria-haspopup', 'dialog')
    else link.removeAttribute('aria-haspopup')
    const seen = JSON.parse(saved.get('shone') ?? '[]')
    const fresh = ids.filter(id => !seen.includes(id))
    if (fresh.length) saved.set('shone', JSON.stringify([...seen, ...fresh]))
    link.querySelector('.told').replaceChildren(...fresh.map(id => made('span', {}, SHONE[id].title)))
    // Again from the start, each time it shines.
    link.classList.remove('lit', 'telling')
    link.hidden = false
    void link.offsetWidth
    link.classList.add('lit')
    link.classList.toggle('telling', fresh.length > 0)
    if (fresh.length) place(link)
    clearTimeout(told)
    told = setTimeout(() => link.classList.remove('telling'), TELLS)
    clearTimeout(gone)
    gone = setTimeout(() => { if (!peek.matches(':popover-open')) link.hidden = true }, STAYS)
  }
  // Each count higher than the last seen for that drawing. A page starts at 0, so what was drawn before opening shines nothing.
  const counted = {}
  function look() {
    for (const { dataset: { shine: ids, n } } of document.querySelectorAll('[data-shine]')) {
      if (+n > (counted[ids] ?? 0)) { counted[ids] = +n; shine(ids.split(' ').filter(Boolean)) }
    }
  }
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-n'] })
  return shine
}
