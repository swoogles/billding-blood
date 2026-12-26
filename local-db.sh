#!/usr/bin/env bash
# ./local-db.sh [database] — local PostgreSQL only. Demo dates never run in the migration binary.
set -euo pipefail
cd "$(dirname "$0")"
db="${1:-billding_blood}"
export PGHOST=127.0.0.1 PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-$(id -un)}"
unset PGHOSTADDR PGSERVICE
[[ $# -le 1 && "$db" =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ && "$PGPORT" =~ ^[0-9]+$ && "$PGUSER" =~ ^[a-zA-Z0-9_.-]+$ ]] ||
  { echo 'Usage: ./local-db.sh [database] (check PGPORT and PGUSER)' >&2; exit 1; }
mkdir -p out
"${BLOOD:-blood}" build runner.main --dev -o out/migrate
if [[ $(psql -XAtqc "SELECT 1 FROM pg_database WHERE datname = '$db'" postgres) != 1 ]]; then createdb "$db"; fi
DATABASE_URL="postgres://$PGUSER@127.0.0.1:$PGPORT/$db?sslmode=disable" ./out/migrate up
psql -qX -v ON_ERROR_STOP=1 -v body="$(cat e2e/dance-schedule.json)" "$db" <<<"INSERT INTO dance.schedule (body) VALUES (:'body') ON CONFLICT DO NOTHING"
