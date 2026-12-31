// A drop of Blood in the bar, for a while after something happens that Blood made easy. It opens that highlight, with the code behind
// it. The first time each one shines on this device, its title comes up above the drop too. A page says it happened by drawing
// `<i data-shine="its-id" data-n="…">`, its count one higher each time; the build fills in SHONE (tools/highlights.mjs `shineAt`):
// each highlight the code shines, by id, with its title and its code on GitHub.
const SHONE = {}
// How long the drop stays, and how long a title it hasn't shown before stays up beside it.
const STAYS = 30_000, TELLS = 7_000

const DROP = '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5C9 7 5.5 10.6 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10.6 15 7 12 2.5Z"/><path class="glint" d="M9.2 14.2a3 3 0 0 0 2.3 3.1" fill="none" stroke-width="1.6" stroke-linecap="round"/></svg>'

// The title goes above the drop, kept on the screen, its point at the drop.
function place(link) {
  const told = link.querySelector('.told'), drop = link.getBoundingClientRect(), wide = told.offsetWidth
  const middle = drop.left + drop.width / 2, left = Math.max(8, Math.min(innerWidth - wide - 8, middle - wide / 2))
  told.style.left = `${left}px`
  told.style.bottom = `${innerHeight - drop.top + 8}px`
  told.style.setProperty('--point', `${middle - left}px`)
}

// `saved` remembers which titles have been shown here; `where()` is where the highlights are, or "" before the bar knows.

/** The drop for the bar `#apps`: `saved` keeps which have been told on this device, and `where` is the highlights' address. */
export function shining(saved, where) {
  const bar = document.getElementById('apps')
  let link = null, gone = 0, told = 0
  function make() {
    const a = document.createElement('a')
    Object.assign(a, { id: 'shine', target: '_blank', rel: 'noopener', hidden: true, innerHTML: DROP })
    const bubble = document.createElement('span'), name = document.createElement('span')
    bubble.className = 'told'
    name.textContent = 'Blood'
    a.append(name, bubble)
    // Another site: blood-web's router mustn't take it.
    a.dataset.native = ''
    bar.prepend(a)
    return a
  }
  function shine(id) {
    const h = SHONE[id]
    if (!h || !bar) return
    link ??= make()
    const at = where()
    link.href = at ? `${at}?show=${encodeURIComponent(id)}` : h.link
    link.title = `Made with Blood: ${h.title}`
    link.setAttribute('aria-label', link.title)
    const seen = JSON.parse(saved.get('shone') ?? '[]')
    const fresh = !seen.includes(id)
    if (fresh) saved.set('shone', JSON.stringify([...seen, id]))
    link.querySelector('.told').textContent = h.title
    // Again from the start, each time it shines.
    link.classList.remove('lit', 'telling')
    link.hidden = false
    void link.offsetWidth
    link.classList.add('lit')
    link.classList.toggle('telling', fresh)
    if (fresh) place(link)
    clearTimeout(told)
    told = setTimeout(() => link.classList.remove('telling'), TELLS)
    clearTimeout(gone)
    gone = setTimeout(() => { link.hidden = true }, STAYS)
  }
  // Each count higher than the last seen for that id. A page starts at 0, so what was drawn before opening shines nothing.
  const counted = {}
  function look() {
    for (const { dataset: { shine: id, n } } of document.querySelectorAll('[data-shine]')) {
      if (+n > (counted[id] ?? 0)) { counted[id] = +n; shine(id) }
    }
  }
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-n'] })
  return shine
}
