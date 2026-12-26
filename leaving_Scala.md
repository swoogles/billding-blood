# Leaving Scala

**Goal:** Run Billding Software entirely from this repository on the existing PostgreSQL data. A fresh checkout must also work against an empty database. Scala stays available for rollback until the final gate.

## Resume here

Branch `leaving-scala` in `billding-blood`. Read `AGENTS.md`, `README.md`, `DEPLOY.md`, then `git status -sb` and `git log -5 --oneline`. Start at the first open task below. Check upstream changes in both repositories before assuming the inventory still matches. Keep implementation and production activation separate.

**Next:** M1, register the 12 schemas and import reviewed SQL. Resolve the two OpenSpaces exceptions below. Load script contents in `migrate.catalog` order before passing checksums to `migrate.pending`. Scala owns live migrations and jobs.

At each handoff update **Next**, check only verified items, and append date, change, tests, blockers and owner of any active work below. Keep private data, credentials and database URLs out of this public repo. Delegate isolated fixtures, inventories and tests to smaller models when available. Review history compatibility, side effects and deployments centrally.

## M1. Shared Blood migrations

- [x] Count Scala production migrations at `a51a383`: auth 9, dance 16, distributed_discussion 3, feasts 1, help 1, lines 2, list 7, openspaces 28, sayings 3, school 1, secret_santa 3, trmnl 3. Exclude test resources.
- [x] Screen 77 files for public release. OpenSpaces V15:34 and V19:2,7 contain identifiers. Never publish the originals. V27 removes the old approval column.
- [ ] Import app-owned SQL, verify bytes against the source where safe, and register schemas. For V15/V19 test sanitized fresh-install scripts against the original final state. Pin original and replacement checksums separately for these exact files; reject other changes. Verify partial upgrades before adopting this approach.
- [x] Shared `migrate` package: validate `V<number>__description.sql` names, duplicates, numeric order and missing versions.
- [x] Unit-test history prefix validation and compare checksum vectors with Flyway 10.21.0.
- [ ] Read each schema's `flyway_schema_history`. Verify version, script, success and Flyway checksum against real fixtures. Account for schema creation markers. Fail closed on drift, unknown history or untracked existing schemas. Never infer an applied baseline from table existence.
- [ ] Add read-only `status` and `validate`, plus `up` with optional `--schema`. Lock before reading history, isolate search paths, execute whole scripts including dollar-quoted functions, commit history and SQL atomically. Report schema/version on failure.

## M2. Prove compatibility on disposable Postgres

- [ ] Empty database: compare tables, constraints, indexes, functions, triggers and seeds to Scala/Flyway. Repeat with no changes.
- [ ] Existing Flyway database: no replay. Partially migrated: only pending files run. Reject changed, failed, missing or unexpected history. Document explicit rebuild or verified adoption for old untracked local databases.
- [ ] Inject failure and retry; race two runners and prove exactly one application. Test with the deployment connection mode.

## M3. Independent builds and releases

- [ ] Replace `local-db.sh`'s sibling checkout dependency. Keep demo seed data local. Build and run `blood test`, `blood check`, `blood lint`, server build and `node e2e/all.cjs` without Scala.
- [ ] Package SQL and runner in the release image. Test a Fly release command that blocks rollout on failure. Document adding an app and recovery. Leave live activation for M7.

## M4. Verify parity against code and running behavior

For each gap record evidence, decision (blocker, required, optional, retire), test and owner. These are leads from the initial comparison; verify before implementing.

- [ ] Lists: Siri, shopping notifications, store locations. Feasts: deletion, step ingredients.
- [ ] Dance: formation editing and video sync, video removal. Discussion: join by ID.
- [ ] OpenSpaces: activities, lightning talks, hackathons, room changes, Slack, weather and locations.
- [ ] CB Buses: saved trips and links, reorder, location integration, timetable updates. Compare Traffic and Lines too.
- [ ] Help: deletion, push enrollment, agent access. TRMNL: firmware. Sayings: photo-only and offline uploads. Santa: letter links.
- [ ] Platform: access/admin, session revocation, MCP, location, push, accessibility, existing links and PWAs, logging and recovery. Review pre-alpha TLS and cryptography before sole production use.

## M5. Transfer runtime responsibilities

For each job document trigger, pending work, retries, monitoring and rollback. Test with external effects disabled. Ensure exactly one active sender/worker during transfer.

- [ ] Shared scheduling, coordination, retry and logging where needed.
- [ ] Dance schedule source, video processing and Google Calendar subscriptions; bucket CORS management.
- [ ] DistributedDiscussion recording processing. School menu imports.
- [ ] Help daily reminders. Secret Santa pending letters: pause old sender, reconcile pending deliveries, then enable new sender.
- [ ] OpenSpaces automatic scheduling and Slack synchronization.

## M6. Readiness

- [ ] Close blockers and required gaps with regression tests; record explicit deferrals and retirements.
- [ ] Rehearse on an isolated Neon branch with Scala stopped. Exercise sign-in, uploads, calendars, notifications and queued work. Verify backup restore and rollback with backward-compatible schema changes.

## M7. Production cutover

- [ ] Recheck migration inventory and backups. Disable Scala migration execution before activating Blood releases. Transfer each worker with a rollback checkpoint.
- [ ] Switch canonical domains, certificates, OAuth callbacks, storage origins and links. Verify real traffic and installed clients.
- [ ] Stop Scala. On errors, pause Blood workers before restoring Scala ownership and routing. Monitor a full job cycle and reconcile deliveries before archiving Scala and removing compatibility dependencies.

## Session log

- 2026-12-25 — Baseline Blood `0f0a7e5`, Scala `a51a383`. Compared source and deployment notes. No production changes.
- 2026-12-25 — M1 started after plan commit `2fe5661`. Two delegated read-only audits completed. Worker review confirmed `server/discuss.blood:5`, `server/dance_videos.blood:1` and `server/santa_organize.blood:4`. `blood test migrate` passed 5 tests, `blood check` passed, `blood lint migrate` clean. Workspace lint reports unrelated findings. Run Blood commands sequentially because they share the store. No SQL imported, database accessed or rollout started.
