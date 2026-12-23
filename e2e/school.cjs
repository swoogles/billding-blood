// School in a browser: the lunches ahead, their allergens, the school's own menu, and no signal.
const { run, down, sql, check, until, tree, tap, shot, ready, serverErrors } = require('./harness.cjs')

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

run(async person => {
  // Its days are around today, so the test makes its own, in the school's time as the server does.
  const today = "(now() AT TIME ZONE 'America/Denver')::date"
  sql(`DELETE FROM school.menus; INSERT INTO school.menus (month, source_url, pdf, daily_note, read_by) VALUES (date_trunc('month', ${today}), 'https://example.com/menu.pdf', '%PDF-1.4 test', 'Milk every day.', 'ana@example.com');
    INSERT INTO school.lunch_days (day, month, no_school, items, vegetarian, allergens, note) VALUES
      (${today} - 1, date_trunc('month', ${today}), false, '{Yesterday stew}', false, '{}', NULL),
      (${today}, date_trunc('month', ${today}), false, '{Bean chili,Cornbread}', true, '{milk,wheat}', NULL),
      (${today} + 1, date_trunc('month', ${today}), true, '{}', false, '{}', 'Winter break'),
      (${today} + 2, date_trunc('month', ${today}), true, '{}', false, '{}', NULL)`)
  const p = await person('school.family', 'admin@example.com')
  await p.context().newPage().then(q => q.close())
  await until('today on', has(p, 'School lunch', 'Milk every day.', 'Today', 'Bean chili', 'Vegetarian'))
  const t = await tree(p)
  check("not yesterday's", !t.includes('Yesterday stew'), t)
  check('days off together', /no school · Winter break/.test(t) && t.match(/no school/g).length === 1, t)
  check('the next menu is missing', t.includes("menu isn't in yet"), t)
  await shot(p, 'school')
  await tap(p, 'Allergens')
  await until('allergens', has(p, 'Allergens: milk, wheat'))
  const month = sql(`SELECT to_char(${today}, 'YYYY-MM')`), pdf = await p.api('GET', `/menus/${month}/pdf`)
  check("the school's own menu", pdf.status() === 200 && pdf.headers()['content-type'] === 'application/pdf' && await pdf.text() === '%PDF-1.4 test', pdf.status())
  check('no such menu', (await p.api('GET', '/menus/2001-01/pdf')).status() === 404 && (await p.api('GET', '/menus/x/pdf')).status() === 404)
  await ready(p)
  await down()
  await p.reload()
  await until('opens with the server gone', has(p, 'Bean chili'))
  check('no server errors', serverErrors().length === 0, serverErrors())
})
