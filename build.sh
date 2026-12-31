#!/usr/bin/env bash
# Builds the server to out/billding and the browser's files to web/dist.
#
# The browser module is a --release build with full LTO at --opt z, about a quarter smaller: that needs LLD 23 or
# later (`brew install lld`), as LLD 16 can't read the compiler's LLVM 22 bitcode. Physics, reel and highway stay
# --dev at --opt 3, for the speed of their loops. BLOOD_WASM_LD says which wasm-ld to use.
set -euo pipefail
cd "$(dirname "$0")"
blood="${BLOOD:-$HOME/.blood/bin/blood}"
mkdir -p out
brew_ld=/opt/homebrew/opt/lld/bin/wasm-ld
if [ -z "${BLOOD_WASM_LD:-}" ] && [ -x "$brew_ld" ]; then export BLOOD_WASM_LD="$brew_ld"; fi
"$blood" build physics --cdylib --target wasm32-unknown-unknown --dev --opt 3 -o out/physics.wasm
"$blood" build reel --cdylib --target wasm32-unknown-unknown --dev --opt 3 -o out/reel.wasm
"$blood" build highway --cdylib --target wasm32-unknown-unknown --dev --opt 3 -o out/highway.wasm
"$blood" build server --release -o out/billding
"$blood" build client --cdylib --target wasm32-unknown-unknown --release --opt z --lto full -o out/client.wasm
node tools/site.mjs
# Each app's blood-web version, at /next/ beside its canvas page (BLOOD_WEB_PLAN.md). PREVIEWS=0 leaves them out, for a quicker build.
if [ "${PREVIEWS:-1}" != 0 ]; then node tools/previews.mjs; fi
find web/dist -type f ! -name '*.gz' ! -path '*/next/*' -exec gzip -9knf {} +  # previews come gzipped, and a switched app's pages (tools/switched.mjs)
node -e "WebAssembly.compile(require('fs').readFileSync('out/client.wasm')).catch(e => { console.error('client.wasm is not valid:', e.message); process.exit(1) })"
