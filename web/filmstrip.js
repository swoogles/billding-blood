// Keep cards mounted while the selection moves. A preview can be updated
// independently of its button and the strip's native scroll position.
export function filmstrip(row, choose) {
  row.classList.add('filmstrip')
  let active
  function center(button, animate) {
    if (!button || !row.clientWidth) return
    const smooth = animate && document.documentElement.dataset.motion !== 'Minimal' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    row.scrollTo({ left: button.offsetLeft + (button.offsetWidth - row.clientWidth) / 2,
      behavior: smooth ? 'smooth' : 'instant' })
  }
  function select(index, animate = true) {
    const next = row.children[index]
    if (active === next) return
    active?.removeAttribute('aria-current')
    active = next
    active?.setAttribute('aria-current', 'true')
    center(active, animate)
  }
  function set(cards) {
    active = null
    row.replaceChildren(...cards.map(({ title, caption, preview }, i) => {
      const button = document.createElement('button')
      const name = document.createElement('strong'), detail = document.createElement('small')
      name.textContent = title
      detail.textContent = caption
      button.title = `${title} · ${caption}`
      button.type = 'button'
      button.classList.toggle('empty', !preview)
      button.append(name, preview ?? document.createElement('span'), detail)
      button.onclick = () => choose(i)
      return button
    }))
  }
  const resize = new ResizeObserver(() => center(active, false))
  resize.observe(row)
  function replacePreview(i, node) { row.children[i]?.children[1].replaceWith(node) }
  return { set, select, replacePreview, dispose: () => resize.disconnect() }
}
