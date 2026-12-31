#!/usr/bin/env bash
# Run from a checkout with out/migrate built. Never use an inherited database.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
bin="$root/out/migrate"
[[ -x "$bin" ]] || { echo "Build out/migrate first" >&2; exit 1; }
export PATH="${PG_BIN:-$(pg_config --bindir)}:$PATH"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/test-migrate.XXXXXX")
cleanup() {
  if [[ -f "$tmp/data/postmaster.pid" ]]; then
    pg_ctl -D "$tmp/data" -m immediate -w stop >/dev/null || return
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
initdb -D "$tmp/data" -A trust -U tester -E UTF8 --locale=C >/dev/null
pg_ctl -D "$tmp/data" -l "$tmp/log" -o "-h 127.0.0.1 -p $port -c unix_socket_directories=''" -w start >/dev/null
export DATABASE_URL="postgres://tester@127.0.0.1:$port/postgres?sslmode=disable"
cp -R "$root/migrations" "$tmp/"
cd "$tmp"
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$DATABASE_URL" -c "$1"; }
reject() {
  if "$bin" "$@" >error.log 2>&1; then echo "Unexpected success: $*" >&2; exit 1; fi
}
assert() {
  local actual
  actual=$(sql "$1")
  [[ "$actual" == "$2" ]] || { echo "$1: expected $2, got $actual" >&2; exit 1; }
}
histories="SELECT count(*) FROM pg_tables WHERE tablename='flyway_schema_history'"
"$bin" status
"$bin" validate
assert "$histories" 0
reject up --schema unknown
sql "CREATE SCHEMA list"
reject up --schema list
grep -q 'no history table' error.log
sql "DROP SCHEMA list"
"$bin" up
# One history for each schema in migrations/.
schemas=(migrations/*/)
assert "$histories" "${#schemas[@]}"
for dir in migrations/*; do
  files=("$dir"/V*.sql)
  assert "SELECT count(*) FROM ${dir##*/}.flyway_schema_history WHERE type='SQL' AND success" "${#files[@]}"
done
"$bin" up
"$bin" validate
sql "UPDATE openspaces.flyway_schema_history SET checksum=CASE version WHEN '15' THEN 353186156 ELSE -14981798 END WHERE version IN ('15','19')"
"$bin" up --schema openspaces
assert "SELECT checksum FROM openspaces.flyway_schema_history WHERE version='19'" -14981798
sql "UPDATE openspaces.flyway_schema_history SET checksum=123 WHERE version='19'"
reject validate --schema openspaces
grep -q 'Checksum mismatch' error.log
sql "UPDATE openspaces.flyway_schema_history SET checksum=-14981798 WHERE version='19'"
file=migrations/auth/V1__grants.sql
echo '-- drift' >> "$file"
reject validate
grep -q 'Checksum mismatch' error.log
cp "$root/$file" "$file"

# Apply a pending version against existing data. Fail after the DDL has executed.
n=$(sql "SELECT max(version::int) FROM list.flyway_schema_history")
file="migrations/list/V$((n+1))__probe.sql"
echo 'CREATE TABLE probe(id integer); SELECT 1/0;' > "$file"
reject up --schema list
grep -q 'probe.sql' error.log
assert "SELECT to_regclass('list.probe') IS NULL" t
assert "SELECT count(*) FROM list.flyway_schema_history" "$n"

# Both runners must succeed, but the non-idempotent CREATE must run once.
echo 'SELECT pg_sleep(0.2); CREATE TABLE probe(id integer);' > "$file"
"$bin" up --schema list &
first=$!
"$bin" up --schema list &
second=$!
wait "$first"
wait "$second"
assert "SELECT count(*) FROM list.flyway_schema_history" "$((n+1))"
assert "SELECT to_regclass('list.probe') IS NOT NULL" t
echo 'PASS: fresh install, validation, drift, rollback, concurrent retry'

if [[ "${1:-}" == --jobs || "${1:-}" == --e2e ]]; then
  node "$root/tools/test-jobs.mjs" "$DATABASE_URL"
  # School's CLI takes reviewed data and a file, without fetching the source URL.
  menu=("$root/out/billding" school)
  source=https://finalsite.net/test/menu.pdf
  printf '%%PDF-1.7\n' >menu.pdf
  echo '{"month":"2028-02","days":[{"day":1,"items":["Soup"]}]}' >menu.json
  "${menu[@]}" validate menu.json menu.pdf "$source" 2>menu.log
  if "${menu[@]}" save menu.json menu.pdf "$source" 2>menu.log; then exit 1; fi
  assert 'SELECT count(*) FROM school.menus' 0
  "${menu[@]}" save menu.json menu.pdf "$source" --allow-warnings 2>menu.log || { cat menu.log; exit 1; }
  assert 'SELECT items[1] FROM school.lunch_days' Soup
  echo '{"month":"2028-02","days":[{"day":2,"items":["Salad"]}]}' >menu.json
  "${menu[@]}" save menu.json menu.pdf "$source" --allow-warnings 2>menu.log
  assert 'SELECT items[1] FROM school.lunch_days' Salad
  assert 'SELECT read_by FROM school.menus' tester
  echo 'PASS: reviewed month import and replacement'
fi
if [[ "${1:-}" == --e2e ]]; then
  cd "$root"
  unset PGHOSTADDR PGSERVICE DB DATABASE_URL
  export PGHOST=127.0.0.1 PGPORT="$port" PGUSER=tester DB_FROM=billding_blood
  ./local-db.sh
  ./local-db.sh
  shift
  node e2e/all.cjs "$@"
fi
