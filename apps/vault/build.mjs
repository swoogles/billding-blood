// Builds the blood-web Vault beside the canvas one, apart from web/dist (BLOOD_WEB_PLAN.md, Vault).
//   node apps/vault/build.mjs          out/vault-preview/site, and out/vault-preview/dist: web/dist with the site at vault/next
//   node apps/vault/build.mjs test     the client's Blood tests
// The server serves it from that WEB_DIR at vault.<domain>/next/index.html, beside the canvas page at /, with the same sign-in, API
// and data. Run ./build.sh first.
import fs from 'node:fs'
import { run, next } from '../../tools/blood_web.mjs'

if (process.argv[2] === 'test') {
  run('test', 'apps/vault/client')
  process.exit(0)
}
// Nothing of the vault is kept by its worker: no reads (`kept` is empty), and the bucket's links are another site's. What the page's
// JS does is the canvas page's own modules, unchanged.
await next({ app: 'vault', name: 'Vault', css: 'vault.css', kept: [], extra: site => {
  // Keeping a video on this device (V13): the copy store and its transfer, for both viewers (apps/vault/public/keep.js).
  for (const f of ['passkey', 'thumbs', 'files', 'sending', 'awake', 'photos', 'film', 'counts', 'local-media', 'media-transfer']) fs.copyFileSync(`web/${f}.js`, `${site}/${f}.js`)
  // The shared player's look (film.js loads it), and the canvas page's, for a recipient's page (server/vault_grants.blood).
  for (const f of ['film.css', 'page.css']) fs.copyFileSync(`web/${f}`, `${site}/${f}`)
} })
