#!/usr/bin/env bash
# Requires out/billding with the schedule subcommand. Uses a fresh, local Postgres cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="${PG_BIN:-$(pg_config --bindir)}:$PATH"
unset PGHOSTADDR PGSERVICE PGOPTIONS
mkdir -p out
tmp=$(mktemp -d "$PWD/out/test-dance-schedule.XXXXXX")
cleanup() {
  if [[ -f "$tmp/data/postmaster.pid" ]]; then
    pg_ctl -D "$tmp/data" -m immediate -w stop >/dev/null || return
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT

fixture=e2e/dance-schedule.json
bin=./out/billding
DANCE_SCHEDULE_DATABASE_URL=invalid "$bin" schedule "$fixture" | grep 'Dry run:'

port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
initdb -D "$tmp/data" -A trust -U tester -E UTF8 --locale=C >/dev/null
pg_ctl -D "$tmp/data" -l "$tmp/log" -o "-h 127.0.0.1 -p $port -c unix_socket_directories=''" -w start >/dev/null
export DANCE_SCHEDULE_DATABASE_URL="postgres://tester@127.0.0.1:$port/postgres?sslmode=disable"
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$DANCE_SCHEDULE_DATABASE_URL" "$@"; }
reject() {
  if "$bin" schedule "$@" >"$tmp/error" 2>&1; then
    echo "Expected schedule command to fail: $*" >&2
    exit 1
  fi
}

sql -c 'CREATE SCHEMA dance' -c 'SET search_path TO dance' -f migrations/dance/V15__schedule.sql
reject "$fixture" --apply wrong_database
grep -q 'does not match' "$tmp/error"
[[ "$(sql -c 'SELECT count(*) FROM dance.schedule')" == 0 ]]

"$bin" schedule "$fixture" --apply postgres | grep 'Published:'
snapshot='SELECT id, body, updated_at FROM dance.schedule'
original=$(sql -c "$snapshot")
[[ "$(sql -c "SELECT jsonb_array_length(body->'events') FROM dance.schedule")" == 24 ]]

python3 -c 'import json, sys; print(json.dumps(json.load(open(sys.argv[1])), indent=2, sort_keys=True))' "$fixture" >"$tmp/same.json"
"$bin" schedule "$tmp/same.json" --apply postgres | grep 'Already current:'
[[ "$(sql -c "$snapshot")" == "$original" ]]

printf '{"events":[]}\n' >"$tmp/invalid.json"
reject "$tmp/invalid.json" --apply postgres
[[ "$(sql -c "$snapshot")" == "$original" ]]

sed -e 's/2026-12-17/2026-12-18/' -e 's/First Showing/Updated showing/' "$fixture" >"$tmp/edited.json"
"$bin" schedule "$tmp/edited.json" --apply postgres | grep 'Published:'
[[ "$(sql -c "SELECT body->>'updated' FROM dance.schedule WHERE id = 1")" == 2026-12-18 ]]
[[ "$(sql -c "SELECT count(*) FROM dance.schedule, jsonb_array_elements(body->'events') e WHERE e->>'id' = 'first-showing' AND e->>'title' = 'Updated showing'")" == 1 ]]
echo 'PASS: offline dry run, target check, publication, idempotency, invalid input, and edit'
