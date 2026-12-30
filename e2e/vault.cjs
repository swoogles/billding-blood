// Vault in a browser: it's kept to the `vault` group, so someone not in it is turned away (and the API refuses
// them), while someone in it sees the, for now empty, vault.
const { run, sql, check, until, tree, serverErrors } = require('./harness.cjs')

const has = (p, ...words) => async () => { const t = await tree(p); return words.every(w => t.includes(w)) }

run(async person => {
  const stranger = await person('vault', 'fam@example.com')
  await until('someone not in the group is turned away', () => stranger.url().includes('/ask'))
  check('and so is what they ask for', (await stranger.api('GET', '/api/vault')).status() === 403)

  sql(`INSERT INTO auth.grants (email, target, granted_by) VALUES ('fam@example.com', 'group:vault', 'test')`)
  const member = await person('vault', 'fam@example.com')
  await until('someone in the group sees the vault, empty for now', has(member, 'Vault', 'Nothing here yet'))
  check('nothing went wrong', serverErrors().length === 0, serverErrors())
})
