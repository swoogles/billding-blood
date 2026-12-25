#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$HOME/.rustup/toolchains/stable-aarch64-apple-darwin/lib/rustlib/aarch64-apple-darwin/bin/gcc-ld/wasm-ld}"
blood test hali/skies_tests.blood
blood build reel --cdylib --target wasm32-unknown-unknown --dev --opt 3 -o out/skies/reel.wasm
cp web/apps/hali/reel.js web/apps/hali/card.css out/skies/
cp tools/skies.html out/skies/index.html
exec python3 -m http.server "${PORT:-8437}" --bind "${HOST:-$(ipconfig getifaddr en0)}" --directory out/skies
