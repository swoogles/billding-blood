# Sharing code across the Blood apps

**Next: refresh the inventory at the next app or toolchain change.** R1–R8 are complete.
Start with `git diff --stat b633899..HEAD` and the verification commands below. Add the next
specific duplication or package trial as R9 with its callers, acceptance tests and decision.

## Resume here

1. Read [AGENTS.md](AGENTS.md) and [Shared first](README.md#shared-first). Start a worktree from current `origin/main`.
   Check `git log -5 --oneline` and `git diff --stat 1fe0e90..HEAD` for changes since the inventory.
2. Pick one unchecked item. Replace **Next** with its ID, branch, owner and first unfinished step.
   If blocked, record what would unblock it and pick an independent item.
3. Capture current behavior with a test, then change the smallest shared part and its callers together.
   A decision to keep implementations separate can close an item if the differing requirements are recorded.
4. Before stopping, update the affected inventory rows, check only verified work, append a log entry
   and point **Next** at the next concrete step. Keep this file as the handoff across sessions.

## Inventory at `1fe0e90` · 2026-12-26

[Cutover is complete](leaving_Scala.md). Blood owns migrations, jobs, OAuth, MCP and bucket configuration.
Keep compatibility with stored data, keys, bookmarks and offline devices. Historical Scala fixtures still test those promises.

There are **16 apps** in [the server registry](server/apps.blood), plus the HTML home page.
**15** browser entry points use `begin` for at least one screen. Physics uses its own renderer;
Traffic uses both paths. `home` isn't a seventeenth registered app. The table names the app directory
under `web/apps/`; the final column is the browser suite to start with.

| App | Shared code already in use | What belongs to the app | Suite |
|---|---|---|---|
| Learn your lines `lines` | Common page and account bar | Script layout, cues and rehearsal | `lines` |
| Lists `list` | `cookbook`, queued writes, live stream, `locate_now` | Merge keys, trip state and saved stores | `lists`, `store_locations` |
| Family Feasts `feasts` | `cookbook`, Lists groceries API, queued writes, timers, `Page.turn` | Recipe defaults and current cooking decisions | `feasts`, `turning` |
| School `school` | `Page.viewed`, stage rows, `Classifier.read_files` | Approved PDF sources and calendar validation | `school`, `school_read` |
| CB Buses `bus` | Page, device storage and public MCP | Timetable, trip planning and legacy links | `bus` |
| Physics Sandbox `physics` | `appBar`, site build, browser harness | Worker, physics Wasm and GPU simulation | `physics` |
| Traffic `traffic` | `appBar`, kit for small roads, public MCP | `highway` Wasm and `traffic` rules | `traffic`, `highway` |
| Blood highlights `highlights` | `kit/reading`, `txt/code`, display via `panel` | Source verification and post selection | `highlights` |
| Sayings `sayings` | Queued writes, `Page.send_photos`, bucket | Family membership, sharing and attachments | `sayings` |
| Secret Santa `santa` | Stage rows, mail and job infrastructure | Draws and once-only assignment delivery | `santa`, `santa_organize` |
| Move the Butte `dance` | `Page.send_straight`, player, `media`, calendar support | Choreography, alignment and publishing | `dance`, `dance_film` |
| DistributedDiscussion `distributeddiscussion` | `Page.send_straight`, tape, `media`, live stream | Turn ownership and episode assembly | `discuss`, `discuss_making` |
| OpenSpaces `openspaces` | Stage, live stream, `locate_now`, MCP | Event lock, participation and expiring locations | `openspaces`, `mcp_openspaces` |
| TRMNL `trmnl` | Queued writes, `ical`, `ink`, `panel` | Device settings and screen rotation | `trmnl`, `display` |
| Help `help` | `Page.viewed`, file chunks, `pdftext`, vault | Private state stays off device; revision checks | `help` |
| Hali `hali` | Stage rows, `Page.send_photos`, bucket | Album and `reel` Wasm playback | `hali` |

### Where a new feature should go

The [30 workspace members](workspace.blood) are the 16 app domains (`discuss` for DistributedDiscussion),
two additional browser modules (`highway` and `reel`), and the following 12 packages:

| Start here | Responsibility and boundary |
|---|---|
| `client`, `kit` | `client/app.blood` dispatches; client models own decisions. Extend `kit/parts`, `sections`, `stage`, `sync` and `words` for reusable controls, state and accessibility. Keep app names out of kit. |
| `txt`, `cookbook` | Pure text/date/layout helpers and shared food vocabulary. Preserve the one-way `feasts → list` dependency through `list/groceries.blood`. |
| `ical`, `pdftext`, `ink`, `panel` | Calendar rules, PDF extraction, monochrome drawing and display composition. Only `panel` needs to know which app supplies each screen here. |
| `media`, `server` | Reuse ffmpeg operations, request checks, access, storage, live updates and jobs. Keep app permissions and side effects explicit at each entry point. |
| `migrate`, `runner` | Migration logic and executable. Add new migrations; preserve applied history. |

Outside the workspace, `web/` owns browser capabilities, installation and offline delivery;
`tools/site.mjs` assembles the pages; `e2e/harness.cjs` and `e2e/copies.cjs` isolate browser tests.
For a new app, follow [Adding an app](README.md#adding-an-app), add its row here, and document any
custom renderer, persistence policy or permission boundary. Check for an existing API before adding a dependency.

## Work queue

### First pass: shared decisions

- [x] **R1 · Pending edits.** `Page.keep_pending_edits` in `kit/sync.blood` lets Feasts, Sayings and
  TRMNL load a first copy and defer replacement until all writes return. Each app still decodes and saves
  its own data. Dance uses `known` and Lists checks list identity.
- [x] **R2 · OpenSpaces participation.** `ACTIVITY_MEMBERS` in `server/openspaces_entities.blood`
  counts the creator once for the page, MCP list, snapshot and summary. Each reader retains its own
  projection. `e2e/mcp_openspaces.cjs` compares the four with explicit interest, without it and after transfer.
- [x] **R3 · Upload chunks.** `chunk_from` in `server/requests.blood` checks the offset and remaining
  capacity before storing bytes. Help and Feasts use `Shelf`; Dance uses PostgreSQL and rejects empty chunks.
  Apps own their limits and messages. See `server/requests_tests.blood` and `server/shelf_tests.blood`.
- [x] **R4 · Location errors.** `Page.located` in `kit/page.blood` decodes a fix and reports denial or
  unavailability. Lists decides when to save a store; OpenSpaces keeps sharing temporary.
  See `kit/location_tests.blood` for success, denied, unavailable and malformed answers.

### Second pass: keep the inventory accurate

- [x] **R5 · Registration check.** `tools/site.mjs` checks `out/billding apps` against `web/apps/`,
  the client dispatch and `e2e/suites.cjs` before replacing `web/dist`. `tools/apps.mjs` reads
  literal `"id" => .Variant` cases and `begin({ app: 'id', … })`; update the check if that syntax changes.
  Home and Physics have custom pages. Traffic also needs `highway`. The suite aliases are
  `list → lists` and `distributeddiscussion → discuss`. MCP exposure stays separately allowlisted
  in `server/mcp_tests.blood`.
- [x] **R6 · Retire old instructions.** README now reflects Blood's ownership of migrations,
  jobs, sign-in, live updates and app data after [M7](leaving_Scala.md#m7-production-cutover).
  Keep [DEPLOY.md](DEPLOY.md) and [JOBS.md](JOBS.md) as the operational references.
- [x] **R7 · HTML comparison.** Keep `txt/html.blood`. [Revision f4854fd](https://github.com/jamesward/blood-html/blob/f4854fdc2ccea465f59b192da355bd1fca52f0cf/package.blood)
  (2026-12-25, MIT, no declared dependencies) pins 0.0.23 but compiled as a dependency on 0.0.19.
  JSON-LD extraction worked. Paragraph breaks, spaces, table separators and semicolon-free `&amp`
  changed. Revisit when a new consumer needs selectors or a full HTML tree.
- [x] **R8 · Search comparison.** Keep `txt.folded` for now. [Version 0.3.0 at 60fc7ae](https://github.com/tedin7/blood-nfd/blob/60fc7aee242577ae9a411294793c2f2e32a95b7f/package.blood)
  (2026-12-23, MIT plus Unicode notices) added no transitive dependencies or capabilities.
  It matched our accent examples, but default folding also equated `が` and `か`, distinct Japanese
  syllables. Lists still needs stable merge keys, so a search-only switch removed no folding code.
  Revisit for a concrete search requirement with tests for the scripts concerned.

## Community survey

Reviewed [Awesome Blood at 8eb2225](https://github.com/rbobillot/awesome-blood/blob/8eb22254b55c7666fefb0da6ecae51777f4575a1/README.md)
and the project documentation linked below on 2026-12-26. Its passing status covers upstream builds/tests.
Only R7 and R8 were tested locally in isolated worktrees. Neither was added to the application.

**Already reused:** [blood-mcp](https://github.com/jamesward/blood-mcp) is pinned at `4b13fe6`
in [server/package.blood](server/package.blood); [blood-jwt](https://github.com/jamesward/blood-jwt)
is locked as `jose` at `eea937c` in [package.lock](package.lock). Check [workspace grants](workspace.blood)
on updates. First-party dependencies already include `ui`, `pg`, `http`, `tls`, `time`, `image`
and `pdf`. Local code often adds a specific behavior: `pdftext` uses font maps and positions on top of `pdf`.

| Candidate | Decision and evidence to collect |
|---|---|
| [blood-html](https://github.com/jamesward/blood-html) | **R7 · Keep local.** Trial at `b633899`: use `whatwg.text` then truncate at a UTF-8 boundary, `parse` + `select` + `inner_html` for scripts, `line` for fields and `decode` for entities. Compare with `blood test txt/html_tests.blood feasts`. |
| [blood-nfd](https://github.com/tedin7/blood-nfd) | **R8 · Keep local.** In a disposable checkout of `33ffc90`, route only `View.search` in Feasts and both sides of OpenSpaces MCP topic matching through `nfd.fold` via `txt`. Leave Lists keys and Dance display alone. Rebuild the client with `build.sh` flags and compare `gzip -9nc` output. |
| [blood-fetch](https://github.com/jamesward/blood-fetch) | **Hold.** Overlaps `server/feasts_link.blood` redirect and size control. Adds its own TLS 1.2 path with unaudited crypto. Require a separate security review. School's host restriction and no-redirect rule must survive any transport change. |
| [Type O](https://github.com/oorestisime/type-o) | **Revisit with a second provider.** Typed answers and PDF/image support overlap `server/classifier.blood`. First demonstrate equivalent timeouts, schema handling and fake-provider tests for Lists, Feasts and School. |
| [blood-testcontainers](https://github.com/jamesward/blood-testcontainers) | **Optional CI experiment.** Could supply clean PostgreSQL for `tools/test-migrate.sh` where Docker exists. Compare startup, cleanup after failure and parallel isolation against today's disposable copies. Keep the local path Docker-free. |
| [blood-math3d](https://github.com/yusakman/blood-math3d) | **Defer.** Matrix, vector and camera routines are plausible for new 3D work. Establish common coordinate conventions and a measured benefit across two renderers before adding a Wasm boundary. |
| [blood-feed](https://github.com/jamesward/blood-feed) | **Skip for calendars.** RSS/Atom items cannot supply the iCalendar recurrence and time-zone behavior used by `server/feeds.blood`. |

**Adoption rule:** record the exact upstream revision, license, recent maintenance, compiler version,
transitive dependencies and capability changes. Compare against existing fixtures on each affected target.
Record what code can be deleted, size or latency changes and a rollback path. Adopt only if the result
preserves the required behavior and reduces maintenance. Pin the revision and review the lockfile.
Repeat the survey on toolchain upgrades and before writing a new parser, protocol or adapter.

## Verification and handoff

Refresh the baseline from the repository root. These are direct call sites; inspect wrappers before
concluding that an app lacks a feature.

```sh
./out/billding apps  # after ./build.sh; no database required
node --test tools/apps.test.mjs
rg -l 'begin\(' web/apps/*/app.js
rg 'page\.(viewed|write|listen|turn|locate_now|send_photos|send_straight)\(' client
rg 'source: \.(Blood|Git)' */package.blood
rg 'url: "https://github.com/' package.lock | sort -u
```

For code changes run focused `blood test` targets, `blood check`, `blood lint`, `./build.sh` and the
affected suites, e.g. `node e2e/all.cjs feasts sayings trmnl`. Use the harness's disposable databases;
never test on `billding_blood`. Run the full browser suite for changes to the common shell.
Record failures and skipped checks explicitly. Deployment is separate.

| Date / item | Evidence and decision | Blocker or next action |
|---|---|---|
| 2026-12-26 · Baseline | Inspected registry, manifests, lockfile, browser entries, repeated client/server code and upstream docs at the revisions above. Documentation only; no runtime tests or package trials. | R1: write the three state cases in `kit/kit_tests.blood`. |
| 2026-12-26 · R1–R4 | 643 Blood tests, `blood check`, `./build.sh` and isolated `tools/test-migrate.sh --e2e feasts sayings trmnl openspaces_entities mcp_openspaces help dance_music store_locations openspaces_live` passed. `blood lint` exits 1 with the same diagnostics as `f98cf74` after removing line numbers. | R5: check app registrations. |
| 2026-12-26 · Release | Fly v188 deployed `db1f26b` (R1–R4). App and jobs started, nine health checks passed, Lists and OpenSpaces served the built `surface.wasm` byte for byte. | Later changes need a separate release. |
| 2026-12-26 · R5 | `7c77eea`: 644 Blood tests, 9 Node tests, `blood check`, `./build.sh` and all 47 browser suites on isolated PostgreSQL passed. Same lint diagnostics as `f98cf74`. | R6: remove obsolete operating instructions. |
| 2026-12-26 · R8 | Isolated Blood 0.0.19 trial: 646 tests passed including Lists fixtures and two temporary tests for composed/decomposed café in recipe and topic search and the kana difference. Client grew from 4,283,050 to 4,330,860 bytes; gzip from 1,633,953 to 1,661,436 (+27,483). | Discarded the trial. No dependency or data change. |
| 2026-12-26 · R7 | 26/28 tests passed with `whatwg`, 28/28 locally. One macOS release-build sample on 10,000 repeated recipe paragraphs (770 KB) peaked at 14.0 MB RSS for `whatwg.text` vs 8.0 MB for `txt.html_text`. Upstream materialized 609,998 bytes before truncation; local output was capped at 60,000. | Keep local. This sample compares extraction only, not end-to-end import. |
| 2026-12-26 · R6 | Reviewed README against migration history, Fly instructions, job controls and current app code. Retained historical keys, fixtures and rollback notes. | Refresh on the next app or toolchain change. |
