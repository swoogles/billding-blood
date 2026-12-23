#!/usr/bin/env bash
# Every app in a browser, after ./build.sh and ./local-db.sh. See harness.cjs.
set -euo pipefail
cd "$(dirname "$0")"
for app in at_once home install release lines lists sayings feasts school bus trmnl help santa santa_organize dance dance_music display; do echo "== $app"; node "$app.cjs"; done
