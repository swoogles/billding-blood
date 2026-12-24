#!/usr/bin/env bash
# Makes a local database for trying this out, with tables from the Scala apps' own migrations: they
# own the schema, and nothing here changes it. A schema that's already there is left alone.
#   ./local-db.sh [database] [where billding-software is]
set -euo pipefail
cd "$(dirname "$0")"
db="${1:-billding_blood}"
scala="${2:-../billding-software}"
psql -Atqc "SELECT 1 FROM pg_database WHERE datname = '$db'" postgres | grep -q 1 || createdb "$db"
for schema in auth lines list sayings feasts school secret_santa dance trmnl help distributed_discussion openspaces; do
  if psql -Atqc "SELECT 1 FROM pg_namespace WHERE nspname = '$schema'" "$db" | grep -q 1; then echo "$schema: already there"; continue; fi
  files=$(find "$scala/platform" "$scala/apps" -path "*/src/main/resources/db/$schema/V*.sql" | sort -V)
  [ -n "$files" ] || { echo "$schema: no migrations found under $scala" >&2; exit 1; }
  { echo "CREATE SCHEMA $schema; SET search_path = $schema;"; for f in $files; do cat "$f"; echo; done; } |
    psql -qX -v ON_ERROR_STOP=1 --single-transaction "$db" >/dev/null
  echo "$schema: made from $(echo "$files" | wc -l | tr -d ' ') files"
done
# The Scala app's server writes the show's dates each time it starts. Without it, these are some to try things with.
if psql -Atqc "SELECT 1 FROM pg_tables WHERE schemaname = 'dance' AND tablename = 'schedule'" "$db" | grep -q 1; then
  psql -qX -v ON_ERROR_STOP=1 -v body="$(cat e2e/dance-schedule.json)" "$db" <<<"INSERT INTO dance.schedule (body) VALUES (:'body') ON CONFLICT DO NOTHING"
fi
