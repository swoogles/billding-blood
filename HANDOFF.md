# Handoff: leaving Scala

For a new session picking up the move from billding-software (Scala) to this repository (Blood). Read this first, then
`leaving_Scala.md` (the tracker, with evidence for everything below), AGENTS.md, README.md and DEPLOY.md.

## Where things are

**Current as of 2026-12-26 18:40 UTC:** `8e38ac9`, Fly v187. Auth, apex, wildcard and central MCP are on Blood.
The earlier per-host rollback notes below describe the transition; deleting a record now cannot restore Scala.
`BASE_DOMAIN=billdingsoftware.com`, `ALIAS_DOMAIN=blood.billdingsoftware.com` in fly.toml. `APEX_APPS` removed.
Provider client pairs match Scala, Blood’s signing key unchanged. Former OAuth values saved outside git in a private
operator file (`prod/rollback-oauth` under this session’s temporary directory). Snapshots `backup-before-central-dns-2026-12-26`
and `backup-before-auth-cors-2026-12-26`. Blood’s CORS rule and original Dance rule both verified. Real provider login
and installed-device checks remain unverified. Shutdown check scheduled for 19:45 UTC after one-hour DNS TTL and job cycle.
Scala v261 still available for rollback. Do not restart it without rechecking bucket CORS. See DEPLOY.md.

- **Integration branch:** `leaving-scala`, worktree `~/Documents/Default Project/leaving-scala`. `main` is fast-forwarded to it
  after each full test pass and deployed to Fly app `billding-blood`. **Only one session integrates and deploys at a time:** on
  2026-12-26 a second session cherry-picked into this worktree while a new one was working; check `git reflog` before you start.
- **Scala reference:** `~/Repositories/billding-software` (public). Its own changes go in a separate worktree,
  `~/Repositories/billding-software-handoff`. Pushing Scala's `main` deploys it. Scala `e948c67` (v261) redirects Dance
  to Blood and refuses stale music PUTs. Keep that guard: Scala's cue sheets lack per-song `speeds`.
- **The owner's priorities:**
  - Run OpenSpaces on Blood well before the conference. There are no OpenSpaces events for two months, so hiccups there are fine.
  - Be aggressive about retiring Scala.
  - **Never delete or corrupt family recipes (`feasts`, `list`) or Move the Butte data (`dance`, music, videos, schedule).**

## Done

- All 77 historical Flyway migrations run under Blood's own runner, which is checksum-compatible. Blood adds a `jobs` schema,
  V1 (the scheduler and Santa claims) and V2 (adds a `making` state to `distributed_discussion.segments`). **`jobs` V1–V2 are
  applied in production** (2026-12-26, after the Neon snapshot `backup-before-jobs-migrations-2026-12-26`). The other 12 schemas'
  migrations also run under Blood's release command. Keep `MIGRATIONS_OWNER=blood` on Scala.
- **Scala `e4e7d37` (v256) stops three more jobs:** its Santa letter sender (`SantaApp.build(letters = false)`), Discussion's
  `catchUp` loop and the Dance schedule writer (`SharedSchedule.publish` at startup). To undo, revert it; never with Blood's
  counterpart on.
  - Discussion cleanup is Blood's: `DISCUSS_MAKING=on` on `billding-blood`. It logs only when it has work.
  - The Dance schedule is Blood's: `dance/schedule.json`, identical to production when exported (`updated` 2026-12-17, 24 events).
    Publish changes with `billding schedule dance/schedule.json --apply NAME` (`dance/SCHEDULE.md`). Scala's page still shows
    its compiled `Butte.scala`, so change a date in both until Scala's Dance page is retired.
  - Santa is Blood's: the `jobs` process group (`fly.toml`, its own 256 MB machine) runs `billding jobs run santa`, and
    `jobs.schedules` has santa enabled since 2026-12-26 15:01 UTC (snapshot `backup-before-santa-handoff-2026-12-26` first).
    To pause: `UPDATE jobs.schedules SET enabled=false WHERE name='santa'`.
- **Scala `2f7439b` (v257) stops its hourly Google calendar sync;** `DANCE_GOOGLE_PUBLISH=on` on `billding-blood`, with Scala's
  key and Google client as `SCALA_SIGNING_KEY` and `DANCE_GOOGLE_CLIENT_ID`/`_SECRET`. `dance.google_calendars` is empty: the
  organizer never connected, so no calendar has been published by either server and Blood's rounds do nothing yet. Blood now
  also has the connect, share and subscribe routes (`server/dance_google_connect.blood`). Use `dance.billdingsoftware.com`
  to reuse Scala's original Google callback. `4a344d1` uses the initiating host for both steps. Connecting directly from
  `dance.blood.` still requires registering that additional callback. Real Google consent remains unverified.
- **Help reminders are Blood's:** Scala `23fbefa` (v258) sends none; `HELP_REMINDERS=on` on `billding-blood` (it logs "Help's
  daily reminders are sent from here"). To undo: unset the flag first, then revert `23fbefa`.
- **`openspaces.billdingsoftware.com` is Blood's** (2026-12-26 ~15:40 UTC): `APEX_APPS=openspaces`, Fly certificate issued,
  Netlify records `_acme-challenge.openspaces` (CNAME) and `openspaces` A/AAAA → Blood's IPs, TTL 300. To undo: delete the
  `openspaces` A and AAAA records in Netlify (the wildcard sends it back to Scala). Rehearsed on `billding-rehearsal` with
  `APEX_DOMAIN=apex.localhost`. A real browser sign-in there is still to be tried by the owner.
- **MCP:** the authorization server and Sayings' tools are live (schema `mcp` V1 applied after snapshot
  `backup-before-mcp-schema-2026-12-26`). Read-only apps live. Bus and Traffic passed private rehearsal on the parent
  domain (page and MCP). Family tools live after `backup-before-mcp-family-2026-12-26`.
  OpenSpaces and location live in v171 (`77cb314`), after `backup-before-openspaces-mcp-2026-12-26`. Keep production
  chaos off. The live view uses SSE with polling fallback; the stream was tested directly, the embedded view still needs
  a real MCP host check. `ALIAS_DOMAIN` and `SIGN_IN_DOMAIN` support is deployed but inactive. Both domains have separate
  MCP audiences and share one issuer. Rehearse each remaining name and get approval before changing DNS.
- **Bus** moved 2026-12-26 after snapshot `backup-before-bus-dns-2026-12-26`. Public `next_bus` links stay on
  `bus.billdingsoftware.com`. To undo while the wildcard still points to Scala, remove Netlify `bus` A
  `6b2ffc71f962b9225ad00bf8` and AAAA `6b2ffc714ca2175b6e3d036f`. Keep Blood serving cached requests through DNS expiry.
- **Traffic** moved next after snapshot `backup-before-traffic-dns-2026-12-26`. Same rollback for `traffic` A
  `6b2ffcc32de8558690cec591` and AAAA `6b2ffcc3e23d5b74035319b1`. Both hosts have their own Fly certificates and
  `_acme-challenge` CNAMEs.
- **All individual Scala apps moved** (v185). Former `APEX_APPS=openspaces,bus,traffic,lines,sayings,santa,trmnl,distributeddiscussion,help,school,list,feasts,dance`.
  `distributeddiscussion` serves `discuss`; school, list and feasts use `.family`; `sayings.family` redirects to `sayings`
  with the safe path and query. Auth, apex and wildcard followed with approval in v187.
  For each newly moved host the snapshot is `backup-before-<subdomain with dots replaced by hyphens>-dns-2026-12-26`.
  Rollback while Scala is running: restore explicit A `66.241.125.81` and AAAA `2a09:8280:1::241:ad48:0` for just that
  name before removing its Blood A `66.241.125.126` and AAAA `2a09:8280:1::269:77d5:0`. Keep serving cached addresses.
  Child records can mask wildcard answers, so use explicit addresses for rollback, including Bus, Traffic and OpenSpaces.
- Lists' "someone's shopping" heads-up and Siri adds are live on Blood, reading Scala's `list.push_key` with
  `SCALA_SIGNING_KEY`.
- Rehearsal: the Neon branch `leaving-scala-rehearsal` (a private copy of production) and the Fly app `billding-rehearsal` (no
  public IP, machine stopped; config in `rehearsal/fly.toml`). `validate`, `up` as a release command, and a failing migration
  blocking rollout were all verified there.
- Live on Blood:
  - Help removals, Feasts deletion, photo-only Sayings, Lists store locations and Discussion open-by-ID.
  - Dance video processing (from before this work).
  - OpenSpaces: activities, lightning talks, hackathons, room moves and swaps, live locations, and demo guests (admin only,
    needs `OPENSPACES_CHAOS=on`, which is unset).
- **OpenSpaces scheduler handed over:** Scala `2a79d3a` starts no scheduler; `OPENSPACES_SCHEDULER=on` is set on
  `billding-blood`. To undo: unset the secret and revert that commit.
- The Blood machine is always on (`fly.toml`). Both apps run shared-cpu-1x with 1 GB. The owner doesn't want resizing for now.
- Backups taken before the handoff: the Neon branch `backup-before-openspaces-handoff-2026-12-26` (no compute), and a local
  `pg_dump` of `feasts`, `dance` and `list` under `~/Backups/billding/`. Production is PostgreSQL 18, so use
  `docker run postgres:18 pg_dump`.

## Agents (from the first session)

Six agents, one worktree each, branched from `0222847`. Each commits on its branch and doesn't push. Their reports went to the
first session, so **check each worktree's `git log` for a new commit** and review it as if no report exists. Integrated on
`leaving-scala` and deployed on 2026-12-26: all six below, including the restarted Help port, plus the OpenSpaces host change.

| Worktree / branch | Task | Off-switch |
|---|---|---|
| `leaving-help-push` | Help: device opt-in and the daily reminder sender, sharing Scala's subscriptions | `HELP_REMINDERS=on` |
| `leaving-lists-siri` | Lists: `/shortcut/add` keys and rate limit; the "someone's shopping" Web Push, once per trip | |
| `leaving-dance-gcal` | Dance: Google Calendar publishing, using Scala's rows | `DANCE_GOOGLE_PUBLISH=on` |
| `leaving-feasts-steps` | Feasts: editing step assignments, with round-trip tests | |
| `leaving-bus-trips` | CB Buses: reorder, importing Scala's saved plans, `plan`/`add=1` links | |
| `leaving-school-share` | School: share target and link import with PDF reading | |

If a worktree has no new commit, the agent probably died. Restart the task with the same brief, taken from this table and
the matching `leaving_Scala.md` items.

**Integrating each one:**
1. Review the diff, especially recipe and Dance data paths, and formats Scala also reads.
2. `git cherry-pick` it onto `leaving-scala`. Expect conflicts in README.md, leaving_Scala.md and shared server files.
3. **Check route-number collisions:** two agents taking the same `u32` route constant makes the server refuse to start with
   "the routes conflict". Also check for duplicate private helper names.
4. Run `blood test`, `blood check` and `./build.sh`, then the affected suites, then the full suite (below).
5. Fast-forward `main`, run `./linux.sh` and `fly deploy --local-only --ha=false`, then check `/__health` and the logs.

## Handoffs still Scala's, in order

1. ~~Production `jobs` migrations~~ done 2026-12-26.
2. ~~Secret Santa emails~~ done 2026-12-26 (nothing was pending; Scala's sender stopped; Blood's enabled). Not yet seen on a real
   draw: watch the `jobs` machine's log at the next one.
3. ~~Discussion cleanup~~ done 2026-12-26 (`e4e7d37`, then `DISCUSS_MAKING=on`). Not yet seen on a real recording.
4. ~~Dance schedule~~ done 2026-12-26: exported, `jq -S` diff against the database identical, Scala's writer removed, the row's
   `updated_at` unchanged across Scala's restart.
5. ~~Help reminders and Dance Google publishing~~ done 2026-12-26, see above. Kept for the record: after the ports above land, stop Scala's sender or publisher, then set
   Blood's flag.
   - Help: needs nothing copied (its key and devices are sealed with `HELP_DATA_KEY`, which both already share). Steps in
     `leaving_Scala.md` M5: check both give the same `/api/help-key`, remove the fiber at `HelpApp.scala:48–66`, then
     `HELP_REMINDERS=on`.
   - Dance: production's Blood `AUTH_SIGNING_KEY` and Google client differ from Scala's (checked by hash), and the organizer's
     refresh token is sealed with Scala's key and belongs to Scala's client. So first copy Scala's values into Blood's
     `SCALA_SIGNING_KEY`, `DANCE_GOOGLE_CLIENT_ID` and `DANCE_GOOGLE_CLIENT_SECRET` without printing them, then stop
     Scala's `GoogleSubscriptions` loop (its routes for connecting stay), then set `DANCE_GOOGLE_PUBLISH=on`.
6. **Bucket CORS:** Blood rule applied; recheck after Scala shutdown (`tools/BUCKET_CORS.md`).
7. **Domains:** complete. Private rehearsal passed for both domains, auth redirects and MCP audiences.
8. **M7:** ~~move migration ownership to Blood~~ (done 2026-12-26: snapshot `backup-before-migration-ownership-2026-12-26`;
   Scala `fbcdd64` skips Flyway when `MIGRATIONS_OWNER=blood`, which is set on `billding-software`; Blood's `fly.toml` runs
   `/app/migrate up` as its release command; to undo, remove the release command and drain releases before unsetting the secret). Then stop Scala,
   archive it, and delete the rehearsal app and branch.
   **Owner decisions (2026-12-26):**
   - **Port all MCP/agent tools** before Scala stops, using James Ward's https://github.com/jamesward/blood-mcp. The owner's
     Claude Code uses the central MCP at `billdingsoftware.com/mcp`. All ports are deployed; see `MCP_PLAN.md`.
   - **Move every Scala name to Blood** (the apex, the wildcard's names, sign-in callbacks) the same way as openspaces
     (`APEX_APPS`), rehearsed, one name at a time; ask the owner before changing the apex and wildcard records.
   - Before M7, also port the Dance organizer's Google connect routes (done, live).
   - **OAuth at the end of M7:** Scala's and Blood's provider callbacks share a path (`/callback/{google,github}` on the
     `auth.` host). Reuse Scala's Google and GitHub client pairs once Blood generates callbacks at `auth.billdingsoftware.com`
     and handles that host. Rehearse both flows first. Keep Blood's `AUTH_SIGNING_KEY` unchanged to preserve its sessions,
     MCP credentials and admin push keys. Keep `SCALA_SIGNING_KEY` for sealed data and client registrations. Keep the old
     OAuth apps available for rollback. MCP clients must authorize again when moving from Scala to Blood.

## Automation (OpenCode)

- **Local worker:**
  - Every 10 minutes, `~/.local/share/billding-local-worker/worker.sh` checks for idle (15+ minutes), load under 3, AC power and
    a free Ollama.
  - When all hold, it takes the oldest open issue labelled `local-ok` and written by `swoogles`, then runs `qwen3-coder:30b` as
    agent `~/.config/opencode/agents/local-worker.md`, in `local-work/issue-N` on branch `local/issue-N`.
  - The agent uses V1 permission syntax, which the CLI reads. It may only use an allowlist of commands, and reads Scala through
    a read-only copy. Push, network and edits outside its worktree are blocked, as verified.
  - Labels move from `local-ok` to `local-working`, then to `local-review` or `local-stuck`. Its log is `worker.log` in the same
    folder.
- **Reviewer:**
  - Every 15 minutes, a model-free check looks for `local-review` issues and starts Opus to verify, test, merge and deploy each
    one.
  - It hard-stops with `needs-human` on migrations, deploy config, auth, workers or flags, formats Scala reads, and anything
    touching recipe, list or Dance data paths.
- **Queued issues:** #1 (CB Buses audit) and #2 (Traffic and Lines audit).
- Automations are per session. Recreated 2026-12-26 in the second session: `aut_2b10a4d3e0019w3hepkBCZXWPG` (worker, a shell
  action running `worker.sh`, 200-minute timeout) and `aut_2b10a4d43001npZB3R5he0zH3c` (reviewer: a code action that asks
  GitHub's public API for `local-review` issues and only then starts an Opus `general` subagent with the review brief). List
  them with the `automation` tools and recreate them if they're missing.

## Gotchas

- Run Blood commands one at a time per worktree, because they share a store.
- Tests use disposable PostgreSQL only:
  `PG_BIN=/opt/homebrew/opt/postgresql@15/bin PLAYWRIGHT="$PWD/out/browser-tests/node_modules/playwright" SLOW=3 bash tools/test-migrate.sh --e2e [suites]`.
  Keep Playwright at 1.49.1, which matches the cached Chromium. Never use `billding_blood` or production for tests.
- Production's Blood login is the Neon owner role, the only role there.
- Strip `channel_binding` from Neon URLs.
- The `mcp` browser suite needs the MCP SDK client: `mkdir -p out/mcp-client && cd out/mcp-client && npm i @modelcontextprotocol/client@^2.6.0`.
- Two agents' tests have collided on a private name (`SCALA_SEALED`): `blood test` refuses with `duplicate_definition`.
- For private read-only checks of production, fetch `DATABASE_URL` over `fly ssh console -C 'printenv DATABASE_URL'` into a
  file outside every repo (mode 600) and run `docker run postgres:18 psql` with
  `PGOPTIONS='-c default_transaction_read_only=on'`. Never print the URL.
- With dev login on, the server binds only loopback. This is deliberate.
- On/off switches accept only the exact lowercase string `on`.
- Scala encodes enums as strings, for example `{"night":"Tuesday"}` (Scala 3.9.0, zio-json 1.1.0). To check an encoding,
  compile a small scala-cli script against those versions.
