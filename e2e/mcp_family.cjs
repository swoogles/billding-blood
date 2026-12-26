// Help's, Lists', Feasts' and Move the Butte's tools, through the SDK's own client, for e2e/mcp.cjs. Each write is made once
// through its tool and once through the app's own route, on rows of their own, and what each left is compared. Reads of a
// Help record the Scala app sealed answer what the Scala app's own code answers (help/fixtures/scala_mcp_fixtures.sc).
const fs = require('fs'), path = require('path')

// The fixture and the answers Scala's code gave for it, as server/mcp_family_tests.blood has them.
const tests = fs.readFileSync(path.join(__dirname, '../server/mcp_family_tests.blood'), 'utf8')
const constant = name => JSON.parse(tests.match(new RegExp(`priv const ${name}: str = ("(?:[^"\\\\]|\\\\.)*")`))[1])

module.exports = async function family({ person, sql, check, authorize, text, names, raw, mcpAt, n, PORT, ANA, BO, CY }) {
  const call = async (client, name, args = {}) => {
    const r = await client.callTool({ name, arguments: args })
    return { error: !!r.isError, text: text(r), json: r.isError ? undefined : JSON.parse(text(r)) }
  }
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${ANA}', 'app:help', 'test'), ('${BO}', 'app:help', 'test') ON CONFLICT DO NOTHING`)
  sql(`INSERT INTO list.lists (id, name, kind) VALUES ('groceries', 'Groceries', 'groceries') ON CONFLICT DO NOTHING`)

  // ---- Help: a record the Scala app sealed, for ana@example.com (an admin here, so let in).
  const OWNER = 'ana@example.com', REV = '8a2a3e8e-0b1b-4c55-9d1e-6f5f1c1d2e3f'
  sql(`INSERT INTO help.people (owner, revision, content) VALUES ('${OWNER}', '${REV}', decode('${constant('SCALA_HELP')}', 'hex')) ON CONFLICT (owner) DO NOTHING`)
  const sealedBefore = sql(`SELECT md5(content) FROM help.people WHERE owner = '${OWNER}'`)
  const scalaPage = await person('auth', '')
  const helpReads = await authorize(scalaPage, OWNER, 'help')
  check('help: reads only, no check-in', await names(helpReads.client) === 'check_in_options,document_excerpts,my_cards,my_check_ins,my_documents', await names(helpReads.client))
  check("help: a Scala-sealed record's check-ins, as Scala's tool answers", (await call(helpReads.client, 'my_check_ins')).text === constant('SCALA_MOMENTS'))
  check('help: its documents', (await call(helpReads.client, 'my_documents')).text === constant('SCALA_DOCUMENTS'))
  check('help: its cards', (await call(helpReads.client, 'my_cards')).text === constant('SCALA_CARDS'))
  const options = await call(helpReads.client, 'check_in_options')
  check('help: options for its copy', options.json?.revision === REV && options.json.groups.length === 4 && options.json.groups.every(g => g.words.length === 8), options.text)
  check('help: reading changed nothing', sql(`SELECT md5(content) FROM help.people WHERE owner = '${OWNER}'`) === sealedBefore)
  const sneak = await call(helpReads.client, 'record_check_in', { revision: REV, group: 'Good', word: 'Calm' })
  check('help: no check-in without its box', sneak.error && /unavailable/.test(sneak.text) && sql(`SELECT md5(content) FROM help.people WHERE owner = '${OWNER}'`) === sealedBefore, sneak.text)
  const missing = await call(helpReads.client, 'document_excerpts', { id: '6f1d3a52-0000-4000-8000-000000000000' })
  check('help: no such document', missing.error && /HTTP 404/.test(missing.text), missing.text)

  // Ana checks in through the tool, Bo through Help's own page route; each is read back through Help's own route.
  const ana = await person('auth', '')
  const helpWrites = await authorize(ana, ANA, 'help', ['help_record_check_in'])
  check('help: the check-in listed once allowed', (await names(helpWrites.client)).includes('record_check_in'))
  const anaOptions = (await call(helpWrites.client, 'check_in_options')).json
  check('help: the first read made her record, as Scala does', sql(`SELECT count(*) FROM help.people WHERE owner = '${ANA}'`) === '1')
  const stale = await call(helpWrites.client, 'record_check_in', { revision: 'old', group: 'Good', word: 'Calm' })
  check('help: a stale copy is refused', stale.error && stale.text === 'Check-in options changed. Start again.', stale.text)
  const odd = await call(helpWrites.client, 'record_check_in', { revision: anaOptions.revision, group: 'Good', word: 'Furious' })
  check("help: a word not in that group's pool is refused", odd.error && odd.text === 'Choose a group and word from check_in_options.', odd.text)
  const saved = await call(helpWrites.client, 'record_check_in', { revision: anaOptions.revision, group: 'good', word: 'hopeful' })
  check('help: saved, as the word is written', !saved.error && saved.json.word === 'Hopeful' && saved.json.group === 'Good' && !('note' in saved.json), saved.text)
  const anaHelp = await person('help', ANA)
  const viaTool = await (await anaHelp.api('GET', '/api/help')).json()
  const bo = await person('help', BO)
  const boBefore = await (await bo.api('GET', '/api/help')).json()
  const boAfter = await (await bo.api('PUT', `/api/help/${boBefore.revision}`, { Record: { group: 0, word: 'Hopeful' } })).json()
  const same = s => JSON.stringify({ ...s, revision: '', moments: s.moments.map(m => ({ ...m, at: 0 })) })
  check("help: the tool's check-in is the page's, byte for byte but its time and copy", same(viaTool) === same(boAfter) && viaTool.moments.length === 1, [same(viaTool), same(boAfter)])
  check('help: the tool was told when it was saved', viaTool.moments[0].at === saved.json.at)

  // Cy has no grant for Help: turned away, and nothing of Help at the bare domain.
  const cy = await person('auth', '')
  const cyHelp = await authorize(cy, CY, 'help')
  check('help: no grant, access_denied', cyHelp.answer.get('error') === 'access_denied' && !cyHelp.client)

  // ---- Lists: two fresh lists, one added to by the tool and one by the page's route, the same pieces.
  const lists = await person('list.family', ANA)
  const A = `mcpa${n}`, B = `mcpb${n}`, NAME = `Tool run ${n}`
  for (const [id, name] of [[A, NAME], [B, `Page run ${n}`]]) check(`lists: ${id} made`, (await lists.api('POST', '/api/lists', { id, name, kind: 'shopping' })).ok())
  const listReads = await authorize(ana, ANA, 'list.family')
  check('lists: reads only, no add', await names(listReads.client) === 'get_items,lists', await names(listReads.client))
  const notAllowed = await call(listReads.client, 'add_items', { text: 'eggs', list: NAME })
  check('lists: no add without its box, and nothing added', notAllowed.error && /unavailable/.test(notAllowed.text) && sql(`SELECT count(*) FROM list.items WHERE list_id = '${A}'`) === '0', notAllowed.text)
  const all = await call(listReads.client, 'lists')
  check('lists: the lists, as the page has them', JSON.stringify(all.json) === JSON.stringify(await (await lists.api('GET', '/api/lists')).json()), all.text)
  const listWrites = await authorize(ana, ANA, 'list.family', ['list_add_items'])
  const typed = '2 cups flour, eggs\n- [ ] 1 cup flour, Ana: milk, https://example.org/x'
  const added = await call(listWrites.client, 'add_items', { text: typed, list: NAME.toUpperCase(), requestId: `run-${n}` })
  check('lists: added through the tool', !added.error && added.json.list === NAME && added.json.added.join('|') === '2 cups flour|eggs|1 cup flour|Ana: milk' && added.json.url === `http://list.family.localhost:${PORT}/lists/${A}`, added.text)
  const pieces = added.json.added.map((t, i) => ({ id: `p${n}-${i}`, text: t }))
  check('lists: added through the page', (await lists.api('POST', `/api/lists/${B}/items`, { pieces })).ok())
  const rows = id => sql(`SELECT string_agg(concat_ws('|', name, key, section, note, added_by, checked, grp, deleted_at IS NULL), E'\\n' ORDER BY created_at, name) FROM list.items WHERE list_id = '${id}'`)
  const parts = id => sql(`SELECT string_agg(concat_ws('|', i.name, p.source, p.added_by, p.recipe_id, p.recipe_title, p.amount, p.unit), E'\\n' ORDER BY p.added_at, i.name) FROM list.parts p JOIN list.items i ON i.id = p.item_id WHERE i.list_id = '${id}'`)
  check("lists: the tool's rows are the page's, byte for byte", rows(A) === rows(B) && rows(A).split('\n').length === 3, [rows(A), rows(B)])
  check("lists: and so are their amounts", parts(A) === parts(B) && parts(A).split('\n').length === 4, [parts(A), parts(B)])
  const again = await call(listWrites.client, 'add_items', { text: typed, list: A, requestId: `run-${n}` })
  check('lists: a retry with the same requestId adds nothing', !again.error && parts(A) === parts(B), again.text)
  const view = await call(listWrites.client, 'get_items', { list: NAME })
  check('lists: get_items, as Scala compacts it', view.json?.list === NAME && view.json.open === 3 && view.json.sections.flatMap(s => s.rows).some(r => r.displayText.includes('flour') && r.amountText) && !('shopping' in view.json), view.text)
  const nowhere = await call(listWrites.client, 'add_items', { text: 'eggs', list: 'Nowhere' })
  check('lists: an unknown list is named back', nowhere.error && /^No list named "Nowhere"\. The lists are: /.test(nowhere.text), nowhere.text)
  const cyList = await authorize(cy, CY, 'list.family')
  check('lists: no grant, access_denied', cyList.answer.get('error') === 'access_denied' && !cyList.client)
  // Bo, in the family, may add; once his grant is taken back, the token he has adds nothing.
  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('${BO}', 'group:family', 'test') ON CONFLICT DO NOTHING`)
  const boWrites = await authorize(await person('auth', ''), BO, 'list.family', ['list_add_items'])
  check('lists: Bo adds', !(await call(boWrites.client, 'add_items', { text: 'pears', list: A, requestId: `bo-${n}` })).error)
  sql(`DELETE FROM auth.grants WHERE email = '${BO}' AND target = 'group:family'`)
  const beforeRevoked = parts(A)
  const add = { name: 'add_items', arguments: { text: 'plums', list: A, requestId: `bo-late-${n}` } }
  const late = await raw(mcpAt('list.family'), boWrites.provider.saved.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: add })
  check('lists: grant taken back, the add is refused', late.status === 403, late.status)
  check('lists: and nothing was added', parts(A) === beforeRevoked && !parts(A).includes('plums'))

  // ---- Feasts: two recipes alike but their ids, one put on Groceries by the tool and one by the recipe page's route.
  const SOUP = `Agent soup ${n}`, R1 = `agent1${n}`, R2 = `agent2${n}`
  const ingredients = `[{"id":"a","name":"leeks${n}","amount":2,"prep":"sliced"},{"id":"b","name":"broth${n}","amount":1.5,"unit":"cup"},{"id":"c","name":"salt","onList":false}]`
  for (const id of [R1, R2]) sql(`INSERT INTO feasts.recipes (id, title, servings, ingredients, steps, source_url, tags, created_by, updated_by) VALUES ('${id}', '${SOUP}', 4, '${ingredients}', '[{"id":"1","text":"Simmer."}]', 'https://example.org/${id}#top', '{soup}', '${ANA}', '${ANA}')`)
  const recipeRow = id => sql(`SELECT md5(t::text) FROM feasts.recipes t WHERE id = '${id}'`)
  const recipesBefore = recipeRow(R1) + recipeRow(R2)
  const feastsReads = await authorize(ana, ANA, 'feasts.family')
  check('feasts: every tool listed, prepare_groceries too', await names(feastsReads.client) === 'get_recipe,list_recipes,prepare_groceries,prepare_import', await names(feastsReads.client))
  const recipe = await call(feastsReads.client, 'get_recipe', { id: R1 })
  check('feasts: a recipe as Scala encodes it', recipe.json?.createdBy === ANA && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3}|\.\d{6})?Z$/.test(recipe.json.createdAt) && recipe.json.ingredients[1].amount === 1.5 && !('trip' in recipe.json) && /"amount":2\.0/.test(recipe.text), recipe.text)
  const prepared = await call(feastsReads.client, 'prepare_groceries', { id: R1 })
  check('feasts: only prepared', !prepared.error && prepared.json.added === false && prepared.json.ingredients.length === 2 && /^Not added\. Offer/.test(prepared.json.next), prepared.text)
  const sneakAdd = await call(feastsReads.client, 'prepare_groceries', { id: R1, add: true })
  check('feasts: add=true without the box is refused', sneakAdd.error && /needs the Add to family lists permission/.test(sneakAdd.text), sneakAdd.text)
  check('feasts: and nothing went on Groceries', sql(`SELECT count(*) FROM list.parts WHERE recipe_id = '${R1}'`) === '0')
  const existing = await call(feastsReads.client, 'prepare_import', { url: `https://example.org/${R2}` })
  check('feasts: a link already here', existing.json?.existing === SOUP && /\/recipes\/agent[12]/.test(existing.json.url), existing.text)
  const feastsWrites = await authorize(ana, ANA, 'feasts.family', ['list_add_items'])
  const put = await call(feastsWrites.client, 'prepare_groceries', { id: R1, add: true })
  check('feasts: put on Groceries through the tool', !put.error && put.json.added === true && /^On Groceries now/.test(put.json.next), put.text)
  const feastsPage = await person('feasts.family', ANA)
  check("feasts: the other through the recipe page's route", (await feastsPage.api('POST', `/api/recipes/${R2}/groceries`, { ingredients: ['a', 'b'] })).ok())
  const recipeParts = id => sql(`SELECT string_agg(concat_ws('|', i.name, i.key, i.list_id, p.source, p.added_by, p.recipe_title, p.amount, p.unit), E'\\n' ORDER BY i.name) FROM list.parts p JOIN list.items i ON i.id = p.item_id WHERE p.recipe_id = '${id}'`)
  check("feasts: the tool's Groceries rows are the page's, byte for byte", recipeParts(R1) === recipeParts(R2) && recipeParts(R1).split('\n').length === 2, [recipeParts(R1), recipeParts(R2)])
  const putAgain = await call(feastsWrites.client, 'prepare_groceries', { id: R1, add: true })
  check('feasts: again replaces, never doubles', !putAgain.error && recipeParts(R1) === recipeParts(R2))
  check('feasts: neither recipe changed', recipeRow(R1) + recipeRow(R2) === recipesBefore)

  // ---- Move the Butte: reads only, of the schedule the Scala app leaves in dance.schedule.
  const dates = fs.readFileSync(path.join(__dirname, 'dance-schedule.json'), 'utf8').replace(/'/g, "''")
  sql(`INSERT INTO dance.schedule (id, body) VALUES (1, '${dates}'::jsonb) ON CONFLICT (id) DO NOTHING`)
  const dance = await authorize(ana, ANA, 'dance')
  check('dance: its eight reads', (await names(dance.client)).split(',').length === 8, await names(dance.client))
  const schedule = await call(dance.client, 'get_schedule')
  check('dance: the schedule Scala wrote, in its order', schedule.json?.length === JSON.parse(sql(`SELECT jsonb_array_length(body->'events') FROM dance.schedule`)) && schedule.json.every(e => 'mandatory' in e && 'allDay' in e), schedule.text.slice(0, 200))
  check('dance: no picks yet', (await call(dance.client, 'my_preferences')).text === '{"pieces":[],"done":[],"own":[],"chosen":false}')
  const nothing = await call(dance.client, 'next_rehearsal')
  check('dance: no saved pieces, as Scala says', nothing.error && nothing.text === 'No saved pieces. Ask which piece to check.', nothing.text)
  const practice = await call(dance.client, 'practice_piece', { piece: 'uprising' })
  check('dance: practice link', practice.json?.piece === 'Uprising' && /\/\?piece=uprising#music$/.test(practice.json.url), practice.text)
  const todos = await call(dance.client, 'list_todos')
  check('dance: to-dos, which she leads none of', todos.json?.canEdit === false && todos.json.leads.length === 0 && Array.isArray(todos.json.todos), todos.text)
  const videos = await call(dance.client, 'list_videos')
  check('dance: videos', Array.isArray(videos.json?.videos) && 'recentIds' in videos.json, videos.text)
  const write = await call(dance.client, 'add_items', { text: 'x' })
  check("dance: another app's tool isn't here", write.error && /unavailable/.test(write.text))

  // ---- The bare domain: each app she gets into, prefixed, List's add once allowed.
  const home = await authorize(ana, ANA, '', ['list_add_items'])
  const at = await names(home.client)
  check('bare domain: the family apps, prefixed', ['help_my_check_ins', 'list_lists', 'list_add_items', 'feasts_prepare_groceries', 'dance_get_schedule'].every(t => at.includes(t)) && !at.includes('help_record_check_in'), at)
  const viaRead = await call(home.client, 'read_app', { app: 'feasts', tool: 'get_recipe', id: R1 })
  check('bare domain: read_app, the same recipe', viaRead.text === recipe.text, viaRead.text)
  const viaHome = await call(home.client, 'list_get_items', { list: NAME })
  check('bare domain: list_get_items', viaHome.json?.list === NAME)
  const cyHome = await authorize(cy, CY, '')
  const cyAt = await names(cyHome.client)
  check('bare domain: no family app without the grant, Move the Butte still', !cyAt.split(',').some(t => /^(help|feasts)_/.test(t) || (t.startsWith('list_') && t !== 'list_apps')) && cyAt.includes('dance_get_schedule'), cyAt)
  const cySneak = await call(cyHome.client, 'list_lists')
  check('bare domain: nor by calling it', cySneak.error && /unavailable/.test(cySneak.text))
}
