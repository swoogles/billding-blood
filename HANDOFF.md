# Handoff: leaving Scala

For a new session picking up the move from billding-software (Scala) to this repository (Blood). Read this first, then
`leaving_Scala.md` (the tracker, with evidence for everything below), AGENTS.md, README.md and DEPLOY.md.

## Where things are

- **Integration branch:** `leaving-scala`, worktree `~/Documents/Default Project/leaving-scala`. `main` is fast-forwarded to it
  after each full test pass and deployed. At handoff both were at `0222847`, deployed to Fly app `billding-blood`.
- **Scala reference:** `~/Repositories/billding-software` (public). Its own changes go in a separate worktree,
  `~/Repositories/billding-software-handoff`. Pushing Scala's `main` deploys it, because Fly builds on push. Scala is at `2a79d3a`.
- **The owner's priorities:**
  - Run OpenSpaces on Blood well before the conference. There are no OpenSpaces events for two months, so hiccups there are fine.
  - Be aggressive about retiring Scala.
  - **Never delete or corrupt family recipes (`feasts`, `list`) or Move the Butte data (`dance`, music, videos, schedule).**

## Done

- All 77 historical Flyway migrations run under Blood's own runner, which is checksum-compatible. Blood adds a `jobs` schema,
  V1 (the scheduler and Santa claims) and V2 (adds a `making` state to `distributed_discussion.segments`). These are **not yet
  applied in production**: production migrations are still Scala's.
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

## Running at handoff

Six agents, one worktree each, branched from `0222847`. Each commits on its branch and doesn't push. Their reports went to the
previous session, so **check each worktree's `git log` for a new commit** and review it as if no report exists:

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

1. **Production `jobs` migrations:** run `/app/migrate up` against production (it applies only `jobs` V1–V2; tested on the
   rehearsal copy). Take a fresh Neon snapshot branch first.
2. **Secret Santa emails:** see JOBS.md.
   - Check for pending assignments (`emailed_at IS NULL`).
   - Stop Scala's sender with a Scala commit.
   - Run `billding jobs run santa` as an always-on Fly process group, then enable the schedule.
   - Never run both senders at once.
3. **Discussion cleanup:** stop Scala's `catchUp` (`EpisodeService`), then set `DISCUSS_MAKING=on`. This needs `jobs/V2`.
4. **Dance schedule:** Scala rewrites `dance.schedule` from `Butte.scala` at every startup (`DanceApp.scala:59`,
   `SharedSchedule.publish`).
   - Export the current production value to a JSON file in this repo. It's already public in Scala's repo.
   - Remove the publish call in Scala.
   - From then on, publish with `billding schedule FILE --apply NAME` (`dance/SCHEDULE.md`).
   - **Dance data: diff the exported JSON against the database before anything is applied.**
5. **Help reminders and Dance Google publishing:** after the ports above land, stop Scala's sender or publisher, then set
   Blood's flag.
6. **Bucket CORS:** Scala's `DanceApp.BrowserOrigins` already lists every Blood origin. Hand it over only when Scala shuts
   down (`tools/BUCKET_CORS.md`).
7. **Domains: decided.** Attendees use **`openspaces.billdingsoftware.com`**, so that name moves from Scala to Blood before the
   conference.
   - This needs a Blood host-mapping change: serving an app at `<app>.billdingsoftware.com` as well as `<app>.blood.`.
   - It also needs a Fly certificate on `billding-blood`, a Netlify DNS change for that one name (the wildcard and apex stay on
     Scala), and sign-in callbacks that work there.
   - Test it on the rehearsal app first. Other Scala names follow the same path later.
8. **M7:** move migration ownership to Blood, stop Scala, archive it, then delete the rehearsal app and branch.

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
- The automations belong to the previous session. List them with the `automation` tools and recreate them in the new session
  if they're missing.

## Gotchas

- Run Blood commands one at a time per worktree, because they share a store.
- Tests use disposable PostgreSQL only:
  `PG_BIN=/opt/homebrew/opt/postgresql@15/bin PLAYWRIGHT="$PWD/out/browser-tests/node_modules/playwright" SLOW=3 bash tools/test-migrate.sh --e2e [suites]`.
  Keep Playwright at 1.49.1, which matches the cached Chromium. Never use `billding_blood` or production for tests.
- Production's Blood login is the Neon owner role, the only role there.
- Strip `channel_binding` from Neon URLs.
- With dev login on, the server binds only loopback. This is deliberate.
- On/off switches accept only the exact lowercase string `on`.
- Scala encodes enums as strings, for example `{"night":"Tuesday"}` (Scala 3.9.0, zio-json 1.1.0). To check an encoding,
  compile a small scala-cli script against those versions.
