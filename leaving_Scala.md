# Leaving Scala

**Goal:** Run Billding Software entirely from this repository on the existing PostgreSQL data. A fresh checkout must also work against an empty database. Scala stays available for rollback until the final gate.

## Resume here

Branch `leaving-scala` in `billding-blood`. **New session? Start with [HANDOFF.md](HANDOFF.md).** Read `AGENTS.md`, `README.md`, `DEPLOY.md`, then `git status -sb` and `git log -5 --oneline`. Start at the first open task below. Check upstream changes in both repositories before assuming the inventory still matches. Keep implementation and production activation separate.

**Next:** Help reminder delivery and OpenSpaces scheduling. In parallel, review platform security and CB Buses compatibility. M2/M3 cloud rehearsal requires an isolated Neon branch and test Fly app; only the two live Billding apps were visible. Scala still owns live migrations and assignment emails. Do not enable the production release command or a second sender. Test locally with `PG_BIN=/opt/homebrew/opt/postgresql@15/bin bash tools/test-migrate.sh --jobs`; the older `libpq` initdb on this machine lacks its ICU runtime.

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
- [x] Neon branch `leaving-scala-rehearsal` (copy of production, 0.25–1 CU) with the owner role over TLS, without `channel_binding`: `validate` accepted all 77 historical scripts including the V15/V19 exceptions; `up` applied `jobs` V1–V2. Production has only the owner role, so a separate least-privilege server role is still to be decided.
- [ ] Pin the database endpoint and prevent competing Scala releases before activating.

## M3. Independent builds and releases

- [x] Replace `local-db.sh`'s sibling checkout dependency. Keep demo seed data local. Run `blood test`, `blood check`, scoped lint, server and browser builds.
- [x] Run all 36 browser suites using `bash tools/test-migrate.sh --e2e` after `./build.sh`.
- [x] Package SQL and runner in the Linux image. Test migrations and default server health locally. Document adding an app and recovery.
- [x] Private Fly app `billding-rehearsal` (`rehearsal/fly.toml`: no public IP or service, dev login on loopback, no bucket, mail or Help key). `release_command = "/app/migrate up"` succeeded; a deliberately failing `jobs/V3` aborted the deploy, rolled back its own transaction (no table, no history row) and left the previous image serving with health 200. Live activation stays in M7.
- [ ] On the rehearsal app: image rollback, the Santa handoff against a mail sink, and Discussion cleanup with a scratch bucket. Delete the Neon branch and the app when M7 is done.

## M4. Verify parity against code and running behavior

For each gap record evidence, decision (blocker, required, optional, retire), test and owner. These are leads from the initial comparison; verify before implementing.

- [x] Verify Lists and Feasts gaps; implementation remains open below.
- [x] Dance: formation edits and conflict checks in `server/dance_stage.blood`, live timing in `web/film.js`, removal via `server/dance.blood:45` and `server/dance_videos.blood:121`. Discussion: existing participants can open by ID; a new participant still needs an invitation (`e2e/discuss.cjs`).
- [ ] OpenSpaces: activities, lightning talks (sign-up and admin draw), hackathon projects (`e2e/openspaces_entities.cjs`), room changes (move, unschedule, swap), live locations (`e2e/openspaces_live.cjs`, memory only, 2 hours) and admin-only demo guests (off unless `OPENSPACES_CHAOS=on`) are ported; the scheduler is ported but off (`OPENSPACES_SCHEDULER=on`). Retired: Slack, weather, MCP. Not ported: lightning `SetAssignment` (MCP only), locking a topic's time, Clear schedule, the schedule-moving chaos mode.
- [ ] CB Buses: import Scala `savedplans:index`, `savedplan:<id>`, `draft:v1` and `current:savedplanid` (`Persistence.scala`); accept `plan` and `add=1` links (`BusPage.scala`) alongside `?trip=` without overwriting existing trips. Verify on the canonical origin, where browser storage lives. Retiming after a reorder, location sharing and timetable comparisons remain.
- [ ] Compare Traffic behavior and bundled Lines play links. Both versions implement script CRUD (`LinesApp.scala:113–133`, `server/lines.blood:12–16`).
- [ ] Help: port removals for check-ins, cards, PDFs and friends and opt-in device push (`Main.scala:227,239,271,304,349–357`). Sayings: photo-only sayings done (`511f7e3`, `e2e/sayings.cjs`); if the photos fail, the blank saying is deleted again. Untested in a browser: that failure cleanup, and two photo-only sayings in flight at once (`Sayings.bare` holds one). Decide separately about durable offline photos.
- [x] TRMNL firmware parity: both implementations announce updates and link to release notes (`Main.scala:96–99`, `client/trmnl_view.blood:51–52`, `client/trmnl.blood:265`). Device installation is not a Scala feature.
- [ ] Platform: access/admin, session revocation, MCP, location, push, accessibility, existing links and PWAs, logging and recovery. Review pre-alpha TLS and cryptography before sole production use.

### Evidence and acceptance checks

Proposed priorities below are for review. Each unchecked feature still needs an implementation owner or an explicit decision to defer or retire.

- [x] Lists store locations: foreground opt-in save, lookup and forget tested in `e2e/store_locations.cjs`. Nearest is an explicit lookup; consider suggesting the store at trip start.
- [ ] **Lists, required:** `ListApp.scala:192–217,403–415,455–471`. Test Shortcut add, revocation, grants and rate limits. Deliver one shopping alert per trip to other authorized subscribers.
- [x] Feasts online deletion: confirmation, authorization, stale links, failure recovery and clearing cached recipes and active cooking tested in `e2e/feasts.cjs`. A queued save from an offline device can still recreate a removed recipe; decide whether to add tombstones.
- [x] **Feasts, required:** `RecipeForm.scala:198–225` vs `feasts/forms.blood:54–79`. Step assignment editing (`Recipe.with_uses`, Edit → "What each step uses"), round trips tested against Scala-encoded fixtures (`feasts/feasts_tests.blood`, `e2e/feasts.cjs`), dangling references dropped on ingredient removal. Saving keeps unknown fields of ingredients and steps (`kept_parts` in `server/feasts.blood`).
- [ ] **School:** [Reviewed JSON and PDF import](school/IMPORT.md) works independently. `SchoolApp.scala:67–104` also accepts shared links and reads the PDF automatically; port the share target and automatic extraction.
- [ ] **Feasts, required:** `RecipeForm.scala:198–225` vs `feasts/forms.blood:54–79`. Add step assignment editing, test round trips and remove dangling references.
- [x] **School:** [Reviewed JSON and PDF import](school/IMPORT.md) works independently, and the app reads a pasted or shared menu link as `SchoolApp.scala:67–104` does (`server/school_read.blood`, `e2e/school_read.cjs`). Production needs `ANTHROPIC_API_KEY` (and optionally `LLM_MODEL_CHEAP`); without it adding says it isn't set up.
- [ ] **Dance and uploads, blockers:** stop Scala's startup schedule writer before switching to [Blood publication](dance/SCHEDULE.md). `server/dance_calendar.blood:15–46` serves feeds and saved Google links; port publishing from `GoogleSubscriptions.scala:36–42,131–137`. Disable `ObjectStore.allowBrowsers` before applying [managed CORS](tools/BUCKET_CORS.md); test GET/PUT/HEAD on staging.
- [ ] **Dance and uploads, blockers:** stop Scala's startup schedule writer before switching to [Blood publication](dance/SCHEDULE.md). `server/dance_calendar.blood:15–46` serves feeds and saved Google links; publishing is ported (`server/dance_google.blood`, `DANCE_GOOGLE_PUBLISH=on`, `e2e/dance_google.cjs`); at handoff remove the hourly `publisher.sync…repeat(Schedule.spaced(1.hour)).forkScoped` at `GoogleSubscriptions.scala:36-42` (keep the routes: connecting the organizer and sharing stay there). Disable `ObjectStore.allowBrowsers` before applying [managed CORS](tools/BUCKET_CORS.md); test GET/PUT/HEAD on staging.
- [ ] **OpenSpaces, blocker:** `OpenSpacesApp.scala:91–106` starts 30-minute scheduling, five-minute Slack refresh and ten-minute location expiry. Before switching, stop Scala's scheduler, then set `OPENSPACES_SCHEDULER=on` (`openspaces/scheduling.blood`). Slack is retired. Blood expires locations itself, in memory. The Blood demo guests need `OPENSPACES_CHAOS=on` and an admin; never set it in production.
- [ ] **Help, blocker:** `HelpApp.scala:51–66` runs reminder delivery. Blood retains settings without delivery. Verify opt-in, disable, and one reminder per due day across restarts.

- **Agent integrations (required if active):** Scala `AuthApp.scala:21–25` registers MCP authorization. Seven apps register agent tools: CB Buses, Dance, Feasts, Help, Lists, OpenSpaces and Sayings. OpenSpaces also serves MCP directly (`OpenSpacesApp.scala:88`). No matching Blood server routes found. Inventory clients and scopes, then test allowed and denied reads, writes and revoked grants for each retained tool.
- **Location (decision needed):** Scala `LocationSharing.scala:101–114` serves `/auth/location`, `/api/location/device` and location updates; Blood has none of those. OpenSpaces' own sharing (`LocationService.scala`) is ported: in memory only, two hours, tap to share, separate sets per version. Verify opt-in, expiry, revocation and agent access before retaining the feature.
- **Logout (shared limitation):** Scala `AuthGate.scala:213–215` and `AuthApp.scala:384–391` clear the app and central cookies, as do Blood `server/gate.blood:54` and `server/auth.blood:152–157`. Global session revocation needs a separate security decision; do not assume Scala provides it.

## M5. Transfer runtime responsibilities

For each job document trigger, pending work, retries, monitoring and rollback. Test with external effects disabled. Ensure exactly one active sender/worker during transfer.

- [x] Shared scheduling, coordination, retry and logging. `jobs/V1` is the first Blood-only migration, applied after the original 77. Only Santa is registered; it starts disabled.
- [x] Dance schedule operator CLI and local School menu replacement tested with disposable PostgreSQL. CORS tool tested with a mock CLI only.
- [ ] Dance: verify production video ownership (Blood `351c9c5`, Scala `67f4035`), switch schedule authority, Google Calendar subscriptions and CORS.
- [x] DistributedDiscussion: `server/discuss_making.blood` cleans up and joins recordings (`e2e/discuss_making.cjs`: processing, episode assembly, restart, raw and retry, against the test bucket). Off unless `DISCUSS_MAKING=on`, because production already sets `FFMPEG` for Dance. In Scala, a `making` turn shows as processed (`Api.scala:123`) and plays its raw file. Remaining: stop Scala's `catchUp` or run both (a turn Scala already read as `waiting` when Blood takes it can be cleaned twice, with identical keys and results), apply `jobs/V2` before the Blood worker runs, and rehearse on the isolated bucket.
- [x] [Secret Santa sender](JOBS.md): tested locally with fake SMTP including concurrent workers, per-letter delay, delivery uncertainty, retry and links. The worker runs separately from HTTP.
- [ ] Help daily reminders. Secret Santa live handoff: pause Scala, reconcile pending deliveries, then enable the worker on an always-on process. Monitor `running` or `review` after failures.
- [ ] OpenSpaces automatic scheduling and Slack synchronization. Scheduling is ready in Blood behind `OPENSPACES_SCHEDULER=on`: stop Scala's (`startAutomaticScheduling`) before turning it on, never both.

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
- 2026-12-25 — Integrated jobs (`jobs/V1`, disabled Santa sender), Feasts deletion, Discussion open-by-ID, reviewed School and Dance schedule imports, Lists store locations and the bucket CORS tool; merged `origin/main` `351c9c5` (Blood Dance video worker). 443 Blood tests, check and scoped lint clean; CORS tool 6/6. Disposable PostgreSQL 15: migrations, jobs, School replacement, Dance publisher and all 37 browser suites passed in 97.8s; `dance_making` passed with real ffmpeg. amd64 image (Debian + ffmpeg 7.1) on an isolated network with PostgreSQL 16: 78 scripts applied across 13 schemas, `/__health` 200, `jobs status santa` reports `enabled=f`, offline `schedule` dry run. Not merged to `main`; nothing deployed and no production change.
- 2026-12-25 — Ported DistributedDiscussion recording cleanup and episode assembly to Blood (`server/discuss_making.blood`, `jobs/V2` adds the `making` state to `segments_state_check`). Filters, MP3 settings and keys as Scala's `AudioProcessor`/`EpisodeService`. 448 Blood tests, e2e `discuss_making` passed on disposable PostgreSQL 15. Nothing deployed. Integrated as `47eeea1`; gated behind `DISCUSS_MAKING=on`. Help removals (`ead106f` → integration) match `Store.scala:83–87`; untested against the running Scala app.
- 2026-12-25 — Full suite (all browser suites, migrations, jobs, School) passed in 100.2s at `de3b1b7`. Fast-forwarded `main` to it and deployed `billding-blood` (web only; no release command, no `jobs` process, `DISCUSS_MAKING` unset, `jobs` schema not created in production). Health 200 on eight app hosts; startup reached all 97 tables. Production's Blood login is the Neon owner, so removals have DELETE. Live now: Help removals, Feasts deletion, Discussion open-by-ID, photo-only Sayings, Lists store locations. Scala still owns migrations, Santa email, Discussion cleanup and the Dance schedule writer.
- 2026-12-25 — Created the Neon rehearsal branch and the private `billding-rehearsal` Fly app (machine stopped after the checks). M2/M3 rehearsal evidence above. The branch holds a copy of real data: keep it private and delete it after cutover.
- 2026-12-25 — OpenSpaces activities, hackathons and lightning talks integrated (`dae6be5`; 460 tests, both OpenSpaces suites). Checked Scala's encoding with scala-cli against its exact versions (Scala 3.9.0, zio-json 1.1.0): `{"night":"Tuesday"}`, matching Blood. Production has no lightning-talk rows yet.
- 2026-12-25 — Ported OpenSpaces room changes (`SetRoomSlot`, `SwapTopics`: any participant, checked under the board lock, logged as Scala's classes with a NULL outcome actor) and the scheduler (`SchedulingService`, as "system", off unless `OPENSPACES_SCHEDULER=on`). Parity: Scala's algorithm and store checks copied verbatim into a scala-cli script (Scala 3.9.0); 30 random events kept in `openspaces/scala_scheduling_tests.blood`, 400 more checked once, all identical, including `HashMap` iteration order. 463 Blood tests, check and scoped lint clean; e2e `openspaces` passed on disposable PostgreSQL 15. Not run against the live Scala app (`both_openspaces`). Nothing deployed.
- 2026-12-25 — Full suite passed (104.3s) at `5adadbc`; fast-forwarded `main` and deployed `billding-blood`. OpenSpaces activities, lightning talks, hackathons and room moves are live on the shared tables; the scheduler is off (`OPENSPACES_SCHEDULER` unset), so Scala's stays the only one. Health 200 on eight hosts, no errors. Set up the idle-time local worker (GitHub issues labelled `local-ok`, qwen3-coder on a restricted agent) and an Opus reviewer that merges and deploys `local-review` branches, with hard stops for migrations, deploy config, auth, workers and shared formats.
- 2026-12-25 — OpenSpaces live locations and admin-only demo guests ported (`server/openspaces_where.blood`, `openspaces/where.blood`, `openspaces/chaos.blood`, `client/openspaces_where.blood`; `e2e/openspaces_live.cjs`). Locations: in `Live`'s memory only, 2 hours (`OPENSPACES_LOCATION_SECONDS` can only shorten), foreground fix on a tap, removed on stop, page hide, expiry and restart; Scala's and Blood's sets are separate. Demo guests: refused unless admin and `OPENSPACES_CHAOS=on`, same `Goer.*` paths, lock and logs, fake `demo-guest-N` users. Routes 1120–1125. Unit tests for expiry, own-spot-only stop, fix validation, chaos refusal and step choice; browser suite covers share, second page, stop, leave, expiry, refusal and demo run and clear on disposable PostgreSQL 15. Nothing deployed.
- 2026-12-26 — **OpenSpaces scheduler handed to Blood.** Before the change: Neon snapshot branch `backup-before-openspaces-handoff-2026-12-26` (no compute) and a local `pg_dump` (PostgreSQL 18, via Docker) of `feasts`, `dance` and `list` in `~/Backups/billding/` (private, outside every repo). Location sharing and admin-only demo guests merged (`3102f1e`, full suite 110.3s) and deployed; chaos off. Scala `2a79d3a` (release v255) starts no scheduler, demo spawner or Slack refresh; its last run was 06:00 UTC. Then `OPENSPACES_SCHEDULER=on` on `billding-blood`; the server logs that it schedules. Scala still serves its OpenSpaces page, MCP and websocket under the same lock. To go back: unset the secret, revert `2a79d3a`. Note: the Blood machine scales to zero, so with no visitors no runs happen; set `min_machines_running = 1` for the conference. The reviewer and local worker now hard-stop on any change to recipe, list or Dance data paths.
- 2026-12-26 — Feasts step assignments editable in Blood, stored as Scala's `Step.uses` (ingredient ids). Saves keep fields neither app reads and write no nulls (as Scala). 491 Blood tests, check clean, `e2e feasts` passed on disposable PostgreSQL 15. Nothing deployed.
