# Publish the Dance schedule

The Blood operator command publishes a complete, manually supplied JSON snapshot
to `dance.schedule`. It runs before normal server startup and is separate from migrations.
Before making Blood the source of schedule changes, turn off Scala's startup
publication; a Scala restart otherwise overwrites the same row.

From the repository root:

```sh
mkdir -p out
blood build server -o out/billding
./out/billding schedule /path/to/reviewed-schedule.json
```

The default dry run validates the file and prints its date and counts without
connecting to Postgres. `e2e/dance-schedule.json` is a test fixture, not a file to
publish for the show.

Use the fixture as a format example. The snapshot needs an `updated` date
(`YYYY-MM-DD`), an `official` HTTPS URL, and nonempty `pieces` and `events` arrays.
Pieces have `id`, `name`, `style`, and `when`; IDs, names and styles must match the
Dance catalog. Events have a stable lowercase ID (letters, digits and hyphens),
title, kind (`Rehearsal`, `Showing`, `Stage`, `Dress`, or `Show`), start, end, and
a place (`name` and `town`). Optional fields are `pieces` (empty means everyone),
`mandatory`, `allDay`, and `note`. Use `YYYY-MM-DDTHH:MM:00-07:00`; events end
later the same day or at the next midnight. All-day events run midnight to next
midnight. Keep event IDs when changing dates so existing calendar entries can
update. Update `updated` when editing the schedule.

**The schedule and calendar feeds are public.** Review every field before
publishing. Keep the reviewed input outside the repository if it is not a test fixture.

To publish, set `DANCE_SCHEDULE_DATABASE_URL` explicitly to the intended Postgres
connection URL, then run:

```sh
./out/billding schedule /path/to/reviewed-schedule.json --apply EXPECTED_DATABASE_NAME
```

Use a database with the Dance migrations applied. The command checks the connected
database name before replacing the singleton row, in one transaction. Identical
JSON content reports “Already current” and leaves `updated_at` intact. To restore
a previous schedule, publish its reviewed snapshot with the same command.
The Blood schedule endpoint and iCalendar feeds read the updated row on their next
request. Google-hosted calendar copies still have their own Scala publishing job.

For a local integration test after building, run `bash e2e/dance-schedule-publish.sh`.
It uses only the fixture and starts its own disposable PostgreSQL cluster.
