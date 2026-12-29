// Lists: something checked off flies to its place in the cart, or into the cart's fold when that's put away, and
// something taken out flies back to its place, or, on a trip, to the heading on screen when its section isn't the one showing.
const { run, sql, tap, tree, check, until, shot } = require('./harness.cjs')

run(async person => {
  const id = `flight${Date.now()}`, email = `${id}@example.com`
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${email}', 'all', 'test')`)
  try {
    sql(`INSERT INTO list.lists (id,name,kind) VALUES ('${id}','Market','shopping');
         INSERT INTO list.items (id,list_id,name,key,section,added_by) VALUES
           ('a${id}','${id}','Apples','a${id}','Produce','${email}'),
           ('o${id}','${id}','Oranges','o${id}','Produce','${email}'),
           ('b${id}','${id}','Bagels','b${id}','Bakery','${email}')`)
    const p = await person('list.family', email, `/?list=${id}`)
    p.setDefaultTimeout(5000)
    await until('the list opens A–Z', async () => { const t = await tree(p); return t.includes('Apples') && t.includes('Bagels') })
    // Where each word is drawn, and how strongly, frame by frame.
    await p.evaluate(() => {
      const ink = document.getElementById('labels').getContext('2d')
      const draw = ink.fillText
      window.seen = []
      ink.fillText = function (text, x, y, w) {
        // Words fade by their color as well as by the canvas's own alpha.
        const fill = /rgba?\(([^)]*)\)/.exec(String(this.fillStyle))?.[1].split(',')
        window.seen.at(-1)?.push({ text, y, alpha: this.globalAlpha * (fill?.length === 4 ? Number(fill[3]) : 1), fill: String(this.fillStyle) })
        draw.call(this, text, x, y, w)
      }
      const frame = () => { window.seen.push([]); requestAnimationFrame(frame) }
      frame()
    })
    // The frames since the tap, each with where `word` was drawn, if it was.
    const flight = (word, from) => p.evaluate(([word, from]) => window.seen.slice(from).map(f => f.find(d => d.text.endsWith(word))).filter(Boolean), [word, from])
    const now = () => p.evaluate(() => window.seen.length)
    // Where it was last drawn: the canvas is drawn only when something changes.
    const at = async word => (await flight(word, 0)).at(-1)
    const settle = () => p.waitForTimeout(1800)
    // Seen in full until it's all but there, then faded where it went. A frame is about 1/60 s.
    const inView = (path, to) => {
      const from = path[0].y, near = path.findIndex(d => Math.abs(d.y - to) < Math.abs(to - from) * 0.1)
      return near > 20 && path.slice(0, near).every(d => d.alpha > 0.8)
    }

    // A moment to settle after opening, as anyone takes before their first tap: the rows come in from the device's copy, then the server's.
    await p.waitForTimeout(1500)
    let start = await now()
    await tap(p, 'Apples')
    await p.waitForTimeout(250)
    await shot(p, 'into-fold')
    await p.waitForTimeout(700)
    await shot(p, 'arrived')
    await settle()
    let path = await flight('Apples', start)
    const apples = path[0]
    const fold = await at('In cart (1)')
    const end = path.at(-1)
    check('into the fold: it goes down toward it', end.y > apples.y + 60 && end.y > fold.y - 60, { apples, fold })
    check('seen all the way there, then faded', inView(path, end.y) && end.alpha < 0.05, path.map(d => [d.y, +d.alpha.toFixed(2)]))
    check('then it is nowhere to read', !(await tree(p)).includes('Apples'))
    await shot(p, 'flown-into-fold')

    // What waits at the fold can't be pressed: a press there opens it.
    const box = await p.locator('#access [aria-label*="In cart"], #access :text("In cart")').first().boundingBox()
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await until('the fold opens', async () => (await tree(p)).includes('✓  Apples'))
    check('nothing was checked or unchecked by it', sql(`SELECT string_agg(name || checked, ',' ORDER BY name) FROM list.items WHERE list_id='${id}'`) === 'Applestrue,Bagelsfalse,Orangesfalse')
    await settle()

    start = await now()
    await tap(p, 'Bagels')
    await settle()
    path = await flight('Bagels', start)
    const bagels = path[0]
    const landed = await at('Bagels')
    check('into an open cart: it flies down to its place, seen all the way', landed.y > bagels.y + 40 &&
      new Set(path.map(d => Math.round(d.y))).size > 3 && path.every(d => d.alpha > 0.5), path.map(d => [d.y, d.alpha]))

    start = await now()
    await tap(p, 'Apples')
    await settle()
    path = await flight('Apples', start)
    const out = path[0]
    check('out to its place in the list: it flies up there', (await at('Apples')).y < out.y - 40 && path.every(d => d.alpha > 0.5), path.map(d => [d.y, d.alpha]))

    await tap(p, 'Start shopping')
    await until('Produce is the section shown', async () => (await tree(p)).includes('Produce, 2 left'))
    await settle()
    start = await now()
    await tap(p, 'Bagels')
    await settle()
    path = await flight('Bagels', start)
    const heading = await at('Produce'), before = path[0]
    check('out to a section not shown: it flies up to the heading that is, seen all the way, then fades', path.at(-1).y < before.y - 100 &&
      path.at(-1).y < heading.y + 60 && inView(path, path.at(-1).y) && path.at(-1).alpha < 0.05, { before, heading, path: path.map(d => [d.y, +d.alpha.toFixed(2)]) })
    check('and is not there to read', !(await tree(p)).includes('Bagels'))
  } finally {
    sql(`DELETE FROM auth.grants WHERE email='${email}';
         DELETE FROM list.section_overrides WHERE key LIKE '%${id}';
         DELETE FROM list.heads_ups WHERE trip_id IN (SELECT id FROM list.trips WHERE list_id='${id}');
         DELETE FROM list.check_events WHERE trip_id IN (SELECT id FROM list.trips WHERE list_id='${id}');
         DELETE FROM list.history WHERE list_id='${id}'; DELETE FROM list.trips WHERE list_id='${id}';
         DELETE FROM list.items WHERE list_id='${id}'; DELETE FROM list.lists WHERE id='${id}'`)
  }
})
