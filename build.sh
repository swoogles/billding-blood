#!/usr/bin/env bash
# Builds the server to out/billding and the browser's files to web/dist.
#
# Each app's page (tools/blood_web.mjs) is a --release build with full LTO at --opt z, about a quarter smaller: that
# needs LLD 23 or later (`brew install lld`), as LLD 16 can't read the compiler's LLVM 22 bitcode. Physics, reel and
# highway stay --dev at --opt 3, for the speed of their loops. BLOOD_WASM_LD says which wasm-ld to use.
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
node tools/site.mjs
# Each app's page (tools/previews.mjs). PREVIEWS=0 leaves them out, for a quicker build when only one app's is wanted.
if [ "${PREVIEWS:-1}" != 0 ]; then node tools/previews.mjs; fi
find web/dist -type f ! -name '*.gz' ! -path '*/next/*' -exec gzip -9knf {} +  # the pages come gzipped, and what's at their / (tools/main_page.mjs)
