# Leaving Scala

**Goal:** Run Billding Software entirely from this repository on the existing PostgreSQL data. A fresh checkout must also work against an empty database. Scala stays available for rollback until the final gate.

## Resume here

Branch `leaving-scala` in `billding-blood`. Read `AGENTS.md`, `README.md`, `DEPLOY.md`, then `git status -sb` and `git log -5 --oneline`. Start at the first open task below. Check upstream changes in both repositories before assuming the inventory still matches. Keep implementation and production activation separate.

**Next:** Continue M4 with Dance, Discussion and CB Buses. M2/M3 cloud rehearsal requires an isolated Neon branch and test Fly app; only the two live Billding apps were visible. Scala owns live migrations and jobs. Do not enable the production release command until M7. Test locally with `PG_BIN=/opt/homebrew/opt/postgresql@15/bin bash tools/test-migrate.sh`; the older `libpq` initdb on this machine lacks its ICU runtime.

At each handoff update **Next**, check only verified items, and append date, change, tests, blockers and owner of any active work below. Keep private data, credentials and database URLs out of this public repo. Delegate isolated fixtures, inventories and tests to smaller models when available. Review history compatibility, side effects and deployments centrally.

## M1. Shared Blood migrations

- [x] Count Scala production migrations at `a51a383`: auth 9, dance 16, distributed_discussion 3, feasts 1, help 1, lines 2, list 7, openspaces 28, sayings 3, school 1, secret_santa 3, trmnl 3. Exclude test resources.
- [x] Screen 77 files for public release. OpenSpaces V15:34 and V19:2,7 contain identifiers. Never publish the originals. V27 removes the old approval column.
- [x] Import all 77 scripts under `migrations/<schema>` and register 12 schemas in `runner/main.blood`. 75 are byte-identical. OpenSpaces V15/V19 have pinned public and legacy checksums. Never rewrite existing history. V19 no longer auto-approves an account; V27 removes the temporary column.
- [x] Shared `migrate` package: validate `V<number>__description.sql` names, duplicates, numeric order and missing versions.
- [x] Unit-test history prefix validation and compare checksum vectors with Flyway 10.21.0.
- [x] Read each schema's `flyway_schema_history`. Verify version, script, success and Flyway checksum against real fixtures. Account for schema creation markers. Fail closed on drift, unknown history or untracked existing schemas. Never infer an applied baseline from table existence.
- [x] Add read-only `status` and `validate`, plus `up` with optional `--schema`. Lock before reading history, isolate search paths, execute whole scripts including dollar-quoted functions, commit history and SQL atomically. Report schema/version on failure.

## M2. Prove compatibility on disposable Postgres

- [x] Empty database: compare tables, constraints, indexes, functions, triggers and seeds to Scala/Flyway. Repeat with no changes.
- [x] Existing Flyway database: no replay. Partially migrated: only pending files run. Reject changed, failed, missing or unexpected history. Document explicit rebuild for old untracked local databases.
- [x] Inject failure and retry; race two runners and prove exactly one application on local PostgreSQL.
- [ ] Test the actual Neon connection mode and privileges on an isolated branch. Pin the database endpoint and prevent competing Scala releases before activating.

## M3. Independent builds and releases

- [x] Replace `local-db.sh`'s sibling checkout dependency. Keep demo seed data local. Run `blood test`, `blood check`, scoped lint, server and browser builds.
- [x] Run all 36 browser suites using `bash tools/test-migrate.sh --e2e` after `./build.sh`.
- [x] Package SQL and runner in the Linux image. Test migrations and default server health locally. Document adding an app and recovery.
- [ ] Test a Fly release command that blocks rollout on failure, using a separate test app. Leave live activation for M7.

## M4. Verify parity against code and running behavior

For each gap record evidence, decision (blocker, required, optional, retire), test and owner. These are leads from the initial comparison; verify before implementing.

- [x] Verify Lists and Feasts gaps; implementation remains open below.
- [ ] Dance: formation editing and video sync, video removal. Discussion: join by ID.
- [ ] OpenSpaces: activities, lightning talks, hackathons, room changes, Slack, weather and locations.
- [ ] CB Buses: saved trips and links, reorder, location integration, timetable updates. Compare Traffic and Lines too.
- [ ] Help: deletion, push enrollment, agent access. TRMNL: firmware. Sayings: photo-only and offline uploads. Santa: letter links.
- [ ] Platform: access/admin, session revocation, MCP, location, push, accessibility, existing links and PWAs, logging and recovery. Review pre-alpha TLS and cryptography before sole production use.

### Evidence and acceptance checks

Proposed priorities below are for review. Each unchecked feature still needs an implementation owner or an explicit decision to defer or retire.

- [ ] **Lists, required:** `ListApp.scala:192–217,403–415,455–471,483–512` vs `server/list.blood:29–52`. Test Shortcut add to a chosen list, revocation, grant checks and rate limits. Deliver one shopping alert per trip to other authorized subscribers. Save/forget store locations and reject imprecise nearest-store readings without storing the shopper's fix.
- [ ] **Feasts, required:** `FeastsApp.scala:154–156` vs `server/feasts.blood:16–23`: deleting a recipe must clear cached views and active cooking. `RecipeForm.scala:198–225` vs `feasts/forms.blood:54–79` and `client/feasts.blood:385–454`: Blood displays and preserves existing step assignments. Add assignment editing, test round trips and remove dangling references.
- [ ] **School, blocker:** `SchoolApp.scala:67–104` accepts a menu link, fetches and reads the PDF and saves the month. `server/school.blood:11–18` only reads existing menus. Port the share target and import; verify a new month appears with Scala offline.
- [ ] **Dance and uploads, blockers:** `dance/schedule.blood:1–3` depends on Scala's startup write. `server/dance_calendar.blood:15–46` serves feeds and saved Google links; `GoogleSubscriptions.scala:36–42,131–137` publishes them. Test schedule edits and calendar updates without duplicate events. `ObjectStore.scala:77–86` configures bucket CORS; provision and test GET/PUT/HEAD for the new origins before handoff.
- [ ] **OpenSpaces, blocker:** `OpenSpacesApp.scala:91–106` starts 30-minute scheduling, five-minute Slack refresh and ten-minute location expiry. Verify all three with Scala offline. The separate admin chaos simulator defaults off; propose retiring it.
- [ ] **Help, blocker:** `HelpApp.scala:51–66` runs reminder delivery. Blood retains settings without delivery. Verify opt-in, disable, and one reminder per due day across restarts.

- **Agent integrations (required if active):** Scala `AuthApp.scala:21–25` registers MCP authorization. Seven apps register agent tools: CB Buses, Dance, Feasts, Help, Lists, OpenSpaces and Sayings. OpenSpaces also serves MCP directly (`OpenSpacesApp.scala:88`). No matching Blood server routes found. Inventory clients and scopes, then test allowed and denied reads, writes and revoked grants for each retained tool.
- **Location (decision needed):** Scala `LocationSharing.scala:101–114` serves `/auth/location`, `/api/location/device` and location updates. No corresponding Blood API found. Verify opt-in, expiry, revocation and agent access before retaining the feature.
- **Logout (shared limitation):** Scala `AuthGate.scala:213–215` and `AuthApp.scala:384–391` clear the app and central cookies, as do Blood `server/gate.blood:54` and `server/auth.blood:152–157`. Global session revocation needs a separate security decision; do not assume Scala provides it.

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
- 2026-12-25 — M1 started after plan commit `e04535f` (rebased onto `0e925c3`). Worker review confirmed `server/discuss.blood:5`, `server/dance_videos.blood:1` and `server/santa_organize.blood:4`. Workspace lint reports unrelated findings. Run Blood commands sequentially because they share the store.
- 2026-12-25 — Flyway 10.21.0 applied 77 SQL files plus 12 schema markers on disposable PostgreSQL 15. Blood `up` replayed zero; a copy restored to OpenSpaces V27 applied only V28. Comparing `pg_dump` without history or ownership showed only the Groceries creation timestamp and a narrower captured `note_change` search path (`openspaces` only). Trigger verified with caller search path `pg_catalog`. Fresh Blood databases have different V15/V19 checksums; use a Flyway-initialized database for dual-server tests.
- 2026-12-25 — 418 Blood tests passed, check and `blood lint runner migrate` clean. Built macOS, Wasm and Linux; the amd64 Docker image migrated and validated PostgreSQL 16 and served HTTP 200 at `/__health` on an isolated network. No live change.
- 2026-12-25 — First browser run: missing Chromium in Help and timing failure in Dance. Retried all 36 suites with Playwright 1.49.1 and its matching cached Chromium, `SLOW=3`, on disposable PostgreSQL 15. All passed in 95.3s. No assertions changed. Delegated audits complete; evidence above.
