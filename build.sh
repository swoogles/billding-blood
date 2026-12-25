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
"$blood" build physics --cdylib --target wasm32-unknown-unknown --dev --opt 3 -o out/physics.wasm
"$blood" build reel --cdylib --target wasm32-unknown-unknown --dev --opt 3 -o out/reel.wasm
"$blood" build highway --cdylib --target wasm32-unknown-unknown --dev --opt 3 -o out/highway.wasm
"$blood" build server --release -o out/billding
"$blood" build client --cdylib --target wasm32-unknown-unknown --dev --opt s -o out/client.wasm
node tools/site.mjs
find web/dist -type f ! -name '*.gz' -exec gzip -9kn {} +
node -e "WebAssembly.compile(require('fs').readFileSync('out/client.wasm')).catch(e => { console.error('client.wasm is not valid:', e.message); process.exit(1) })"
