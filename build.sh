#!/usr/bin/env bash
# Builds the server to out/billding and the browser's files to web/dist.
#
# The browser module is a --dev build at --opt s: --release needs LLD 23, and --dev alone makes a
# module browsers refuse (Blood 0.0.19 emits a 64-bit load in std.rt.str_block_take).
# BLOOD_WASM_LD says which wasm-ld to use when none is on the PATH.
set -euo pipefail
cd "$(dirname "$0")"
blood="${BLOOD:-$HOME/.blood/bin/blood}"
mkdir -p out
rust_ld="$HOME/.rustup/toolchains/stable-aarch64-apple-darwin/lib/rustlib/aarch64-apple-darwin/bin/gcc-ld/wasm-ld"
if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null && [ -x "$rust_ld" ]; then export BLOOD_WASM_LD="$rust_ld"; fi
"$blood" build server --release -o out/billding
"$blood" build client --cdylib --target wasm32-unknown-unknown --dev --opt s -o out/client.wasm
rm -rf web/dist
mkdir -p web/dist
cp web/*.html web/*.js web/*.svg web/*.png web/*.webmanifest web/vendor/*.js web/vendor/ui.wgsl web/dist/
cp -R web/plays web/dist/plays
cp out/client.wasm web/dist/surface.wasm
# The service worker's list of files, and a version that changes when any of them does.
node - <<'JS'
const fs = require('fs'), hash = require('crypto').createHash('sha256')
const files = fs.readdirSync('web/dist').filter(f => /\.(html|js|svg|wgsl|wasm|webmanifest)$/.test(f) && !['index.html', 'app.js', 'icon.svg', 'sw.js'].includes(f)).sort()
for (const f of files) hash.update(f).update(fs.readFileSync(`web/dist/${f}`))
const paths = files.map(f => f === 'list.html' ? '/' : `/${f}`)
const sw = fs.readFileSync('web/dist/sw.js', 'utf8')
fs.writeFileSync('web/dist/sw.js', sw.replace("'BUILD'", `'${hash.digest('hex').slice(0, 12)}'`).replace("['FILES']", JSON.stringify(paths)))
JS
find web/dist -type f ! -name '*.gz' -exec gzip -9kn {} +
node -e "WebAssembly.compile(require('fs').readFileSync('out/client.wasm')).catch(e => { console.error('client.wasm is not valid:', e.message); process.exit(1) })"
