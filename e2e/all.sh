#!/usr/bin/env bash
# Every app in a browser, after ./build.sh and ./local-db.sh. See harness.cjs.
set -euo pipefail
cd "$(dirname "$0")"
for app in lines lists sayings; do echo "== $app"; node "$app.cjs"; done
