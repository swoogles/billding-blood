# Sharing code across the Blood apps

**Third pass complete.** R1–R18 are done and deployed. Open follow-ups, none started: Lists suggestions don't
fold accents (R15, needs a Scala-fixture decision); a lost reply after a song upload reports a false failure (R14);
the local Scala origin in bucket CORS (R18). No previous chat is needed.

## Resume here

1. Read [AGENTS.md](AGENTS.md) and [Shared first](README.md#shared-first). Start a worktree from current `origin/main`.
   Check `git log -5 --oneline` and `git diff --stat e2b64c7..HEAD` for changes since the third-pass review.
2. After approval, pick one unchecked item. Replace the opening status with its ID, branch, owner and first unfinished step.
   If blocked, record what would unblock it and pick an independent item.
3. Capture current behavior with a test, then change the smallest shared part and its callers together.
   A decision to keep implementations separate can close an item if the differing requirements are recorded.
4. Before stopping, update the affected inventory rows, check only verified work, append a log entry
   and point **Next** at the next concrete step. Use `date | ID | commit or branch | checks and result |
   decision or blocker | next action`. Push to `main`, deploy and verify per [AGENTS.md](AGENTS.md).

## Inventory at `1fe0e90` · 2026-12-26

> Since 2026-12-31 the canvas client (`client/`, `kit/`, `web/page.js`, `begin`, `Page.*`) is gone and every app's page is its
> blood-web island in `apps/<app>/client` (README.md, BLOOD_WEB_PLAN.md). Where this inventory names those, it's history.

[Cutover is complete](leaving_Scala.md). Blood owns migrations, jobs, OAuth, MCP and bucket configuration.
Keep compatibility with stored data, keys, bookmarks and offline devices. Historical Scala fixtures still test those promises.

There are **18 apps** in [the server registry](server/apps.blood), plus the HTML home page.
**17** browser entry points use `begin` for at least one screen. Physics uses its own renderer;
Traffic uses both paths. `home` isn't an eighteenth registered app. The table names the app directory
under `web/apps/`; the final column is the browser suite to start with.

| App | Shared code already in use | What belongs to the app | Suite |
|---|---|---|---|
| Learn your lines `lines` | Common page and account bar | Script layout, cues and rehearsal | `lines` |
| Lists `list` | `cookbook`, queued writes, live stream | Merge keys, trip state, A–Z until a trip starts, then sections | `lists`, `display`, `cart_flight` |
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
| Blood Wins `bloodwins` | Stage rows, hero row, keyed `kit.Drawing`s, admin alerts | GitHub stars, lines estimated from code search, lead changes, chart paths | `bloodwins` |
| Vault `vault` | Common page, account bar, stage rows, `sendParts`, `web/thumbs.js`, the streamed player (`kit.Film.stream`) | The `vault` group, passkeys, the unlock cookie, and the bucket under `vault/` | `vault` |
| Lab `lab` | Blood-web page, account bar, `asked`, bearer keys (`server/keys.blood`, shared with Lists' Shortcut) | The `lab` group, setup steps, and jobs a runner at home (`billding lab-runner`) pulls and runs from its own file | `apps/lab/tests/lab.cjs` |

### Where a new feature should go

The [workspace members](workspace.blood) are the app domains (`discuss` for DistributedDiscussion), each app's page
(`apps/<app>/client`), two additional browser modules (`highway` and `reel`), and the following packages:

| Start here | Responsibility and boundary |
|---|---|
| `apps/<app>/client`, `web/blood-web` | Each page is a blood-web island; its state and `on` own decisions. What every page shares goes in `web/blood-web/` and `web/` (`start.js`, `bar.css`, the worker), with no app's name in it. `dance_ui` is Move the Butte's own. |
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
  literal `"id" => .Variant` cases and checks each `begin({ … })` page (since R12 the ID comes from the folder); update the check if that syntax changes.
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

### Third pass

Goal: make a conventional app easier to add. Before R9, use [Adding an app](README.md#adding-an-app)
and School as the example. Count the shared files a new app must edit, the places its ID must be
registered, and the client code needed for loading, errors and refresh. Repeat after R12 with the
same example. Record the before/after counts here and identify what an app author can omit.

**Before R9 (School at `e2b64c7`).** A new app edits 5 shared files: `server/apps.blood` (3 places),
`client/app.blood` (10: the `App` variant, state field, message variant, `"id" => .Variant` and 6
`match` arms), `e2e/suites.cjs`, `workspace.blood` and this file. The string ID appears in 5 places:
`apps()`, `answer_app`, the client mapping, `begin({ app })` and the suite list. Loading, errors and
refresh took about 13 lines across 5 events, and the app had to order the old-look, 401 and cached-copy checks
itself. **After R9:** the same 5 files and 5 ID places; the 13 lines remain, but the order is one
`kit.CachedView` constant, `open_cached`, `view_reply` and `look_if_due`. R12 addresses registrations.

**After R12:** still 5 shared files, but the author types the string ID in **4** places; the page folder
supplies the fifth. An author can omit `app:` from `begin`. The others stay deliberate: see R12.

**Confirmed** means the named call sites repeat a decision. **Audit** means the overlap still needs
proof. For an audit, compare two callers and state the rule they share before introducing an API.
Keep a local implementation when the behaviors differ. The tests below supplement the common
[verification steps](#verification-and-handoff). Use disposable data and simulated external services.
For the isolated browser run, build `out/migrate` with `blood build runner.main -o out/migrate`
after `./build.sh`, then run `bash tools/test-migrate.sh --e2e` followed by the suite names
listed for the item. Omit names for the full run. See [database setup](README.md#the-database).

#### High priority

- [x] **R9 · Client loading and refresh.** `kit.CachedView` in `kit/stage.blood` holds a cached
  view's key, path and offline message. `open_cached` recalls it once while loading; `view_reply` drops
  any late look, including a 401, before it can sign out or replace edits, then returns the body, a handled
  outcome or the app's own write. School and TRMNL use both. They refresh after the cached read, on `Look
  { back }` (page shown again, browser back online, or a requested `soon`) and, through `look_if_due`, after the last
  pending write returns. Dance, Feasts, Hali, Help and OpenSpaces use `look_if_due` too. Menu reading,
  preview invalidation and decoding stay local. Help still keeps no private state. See `kit/kit_tests.blood`.

- [x] **R10 · Worker shutdown and scheduling.** `wait_while_running` in `server/worker.blood`
  waits in 1 s ticks, returns false on stop or a cancelled sleep, and never reports a stop as a full wait;
  OpenSpaces no longer schedules after a stop that lands on the last tick. Policies stay local:

  | Loop | First run | Interval | On failure |
  |---|---|---|---|
  | Dance videos `keep_making` | At start, after requeueing interrupted videos | Next at once; 10 s when idle | One video at a time (`SKIP LOCKED`); an unreachable database waits 10 s |
  | Dance calendars `keep_publishing` | At start | 3600 s, shared claim with a person's own sync | Logs the status only; retries next hour |
  | Help reminders `keep_reminding` | At start | 5 s | Database away: retry in 5 s. Bad `HELP_DATA_KEY`: stop until restart |
  | OpenSpaces `keep_scheduling` | Next half hour, not at start | Every half hour | Logs; waits for the next half hour |

  Discussion stays serialized in `keep_making`; Santa's claims and ambiguous-send hold are unchanged.
  `server/worker_tests.blood` covers stopping before and during a wait, a cancelled sleep and a full wait.

- [x] **R11 · HTTP and MCP permissions.** No new API: page and MCP already make each change through
  one domain function, `Goer.activity_edit`/`activity_gone`/`activity_vote` (inside `Goer.change`'s lock) and
  `add_typed`. That function owns the content checks and, for OpenSpaces, the creator check. The entry points stay separate:

  | Entry point | Identity | Access and consent | Input checks before the shared rule | Answer |
  |---|---|---|---|---|
  | OpenSpaces page `answer_openspaces` | Session email → GitHub login (`goer`) | Gets into the app, then `may_join` for any write | `sent<T>` JSON | The whole event, names via `shown_as` |
  | OpenSpaces MCP `OsTools` | Token for this audience, live connection, `gets_in` | `may_join` (403), then `openspaces_write` consent per write tool | `os_args` schema; `update_activity` fills omitted fields from the row | `OsDone`: refusal `done: false`, 400 a tool error |
  | Lists page `answer_list` | Session email | Gets into `list` (family group) | `sent<T>` JSON | The list as it now is |
  | Lists MCP `run_list` | As OpenSpaces MCP | `list_add_items` consent; archived lists can't be named | `agent_pieces`, `requestId` | `AgentAdded`; refusal `HTTP status` tool error |

  Lists have no owner: any family member may change any item, so there is no wrong-owner case. Tested refusals
  change nothing: OpenSpaces read-only, former owner and revoked grant (`mcp_openspaces`), wrong owner and
  non-member on the page (`openspaces_entities`); Lists read-only, no grant and a grant revoked under a live
  write token (`mcp_family` via `mcp`).

- [x] **R12 · Fewer app registrations.** `tools/site.mjs` writes each folder name into `web/page.html` as
  `data-app`; `begin` in `web/page.js` reads it unless its settings name an app, so the 15 `app.js` files no longer
  repeat their ID. `checkEntry` in `tools/apps.mjs` refuses a `begin` naming another app or a custom page
  without `data-app`; see `tools/apps.test.mjs`. The rest stay because each holds a decision: `apps()` is the
  registry; `answer_app` ties routes to a host; the client's `"id" => .Variant` keeps dispatch typed and leaves
  out Physics; the suite list excludes 11 runnable scripts (`both*`, Physics benches, `dance_making`) and
  includes non-app suites; the MCP allowlist is separate. Home, Physics, both Traffic paths, the `list → lists`
  and `distributeddiscussion → discuss` aliases and deep links are unchanged. Service workers cache each
  release together, so an offline device never pairs an old page with a new `app.js`.

#### Medium priority

- [x] **R13 · External reads.** Mechanics are already shared: the server's single `http.ClientFetch` refuses
  private addresses and plain http in production, per hop, and never follows a redirect itself.
  Feasts and feeds opt in through `http.execute_with_redirects`. What remains is policy, and it differs:

  | Reader | Hosts | Redirects | Timeouts connect/headers/total/idle | Most bytes | Logged |
  |---|---|---|---|---|---|
  | Feasts link `feasts_link` | Any public site | Up to 5 | 6/10/12/10 s, then Claude 4/40/42/40 s | 5,000,000 | Start and landing host, path, status, error |
  | School menu `school_read` | `https` on `finalsite.net` only (localhost on a laptop) | None: a 3xx is refused | 6/20/20/15 s, then Claude 4/38/39/38 s | 15 MiB, and must start `%PDF` | Error, the public menu link, month saved |
  | Calendar `feeds` | `https` or `webcal` only | Up to 5 | 3/7/8/5 s | 8 MiB | Host only, and the kind of failure |

  **Fixed:** a feed that redirected and then failed reported the next hop's full URL, which Hali and TRMNL logged.
  `feed_trouble` now names only the kind of failure (`server/feeds_tests.blood`). `server/school_read_tests.blood`
  shows a redirecting menu link is refused without fetching its target; that test fails if redirects are followed.
  No shared request helper: the readers differ on every policy. `blood-fetch` stays on hold.

- [x] **R14 · Upload lifecycle.** The transitions are already shared in `web/files.js`. `piece()` retries a
  request, `sendFile` sends 1 MB pieces then a completion, and `sendStraight` gets a ticket, PUTs to a signed link
  and confirms. Every kit call is a thin request. Storage stays distinct:

  | Kit call → browser | Used by | Bytes go to | Retries | A repeated completion |
  |---|---|---|---|---|
  | `send_file` → `sendFile` | Help PDF | `Shelf` | Pieces 4×; completion once, 60 s | `Shelf.take` is empty: 409, no document (`help`) |
  | `send_to_read` → `sendFile` | Feasts photos | `Shelf`, read then dropped | Pieces 4×; completion once, 90 s | `Shelf.take` is empty: 409 |
  | `send_sound` → `sendFile` | Dance song | PostgreSQL staging row | Pieces and completion 4× | Staging row deleted in the same transaction: 409, song unchanged (`dance_music`) |
  | `send_straight` → `sendStraight` | Dance film, Discussion turn | Bucket, signed for 3600 s / 600 s | Ticket and confirm 4×; upload 4× on 5xx or no answer, aborted after 60 s without progress | `ON CONFLICT DO NOTHING` |
  | `send_photos` → `sendStraight` each | Sayings, Hali | Bucket, signed for 600 s | As above; stops at the first failure | Sayings `ON CONFLICT` (`sayings`); Hali's `Album.add` skips a known ID |

  No completion can finalize twice. Pieces nobody finished expire from `Shelf` (`server/shelf_tests.blood`), and
  Dance tidies staging rows after a day. Signed links expire. There is no cancel button: leaving the page abandons
  an upload. **Known:** if a song's completion succeeds but its reply is lost, the retry says "Part of the song is
  missing" although the song was saved.

- [x] **R15 · Search and filtering.** Keep four matchers: each answers a different question. All but Lists fold
  with `txt.folded`, so composed and decomposed accents match alike. An empty query keeps everything, except in Lists.

  | Search | Query read as | A match | Order |
  |---|---|---|---|
  | Feasts `View.search` | Folded words | Every word starts a word in the title or an ingredient | Title matches first |
  | Sayings `View.search` (`txt.finds`) | One folded phrase | The phrase anywhere in the words, kid or writer | As stored |
  | OpenSpaces MCP `matches_all` | Folded words | Every word anywhere in title + facilitator, as Scala's `allWords` | As listed |
  | Lists `suggest` | Lowercased last piece, after an amount or a name | A name starts with it, or a later word does | Starts first, at most 8 |

  The shared parts are already in `txt`: `folded`, `words_of`, `starts_a_word`, `finds`. A common matcher would
  change at least two apps' results. **Candidate:** Lists suggestions don't fold accents, so "creme" doesn't
  offer "Crème", though merge keys treat them as one item. They are checked against Scala fixtures in
  `list/scala_tests.blood`; change them only with a fixture decision. R8's decision and the merge keys are unchanged.
  New tests in `feasts`, `sayings` and `server/mcp_openspaces_tests.blood` cover empty, multiword and accented queries.

- [x] **R16 · Wasm startup.** `web/wasm.js` compiles each URL once per worker, gives every caller a
  new instance, and forgets a failed fetch or compile so the next start retries. Physics and Traffic
  workers load it with `importScripts`; both service workers cache it (Physics lists it in `app.json`).
  Worker lifetimes, memory and rendering stay local. Compilation now starts on the first `allocate` or
  `start` rather than at worker load. Hali's `reel.js` stays separate: on the page thread it keeps one
  shared instance, created on first use. See `tools/wasm.test.mjs`.

- [x] **R17 · Navigation, Undo and offline behavior.** `Page.write` queues a change in the device's outbox until
  the server has it; anything else needs a connection now. `Page.offer_undo` leaves the inverse to the app.
  Only Feasts uses `Page.turn`, which keeps reduced motion and browser Back in `web/`.

  | App | Queued offline (`Page.write`) | Online only | Undo |
  |---|---|---|---|
  | Lists | Items, check-offs, trips | Store places, suggestions | Check-off, removal, aisle |
  | Feasts | Recipe edits, groceries | Deleting, reading a link or photos | **Deleting a recipe (new)** |
  | Sayings | Sayings, kids | Photos, invitations | None: deleting a saying deletes its photos from the bucket |
  | OpenSpaces | Topics, votes, activities, projects, talks | Sharing a location, demo guests | None; a vote is undone by voting again |
  | Dance | Cues, to-dos | Video and song uploads, calendars | None |
  | TRMNL | Settings | Display actions that must work now | None |
  | Santa organizer | None | Draws, never-pairs | A never-pair just removed |
  | Bus | Kept on the device only | Timetables | Trip changed or cleared |
  | Help | None, on purpose: the outbox keeps request bodies on the device, and Help keeps private state off it | Everything | None |
  | Hali, Lines, Discussion, School, Highlights | None | Everything they change | None |

  **Added:** Feasts offers Undo after a confirmed delete while the recipe list is showing; going anywhere else
  or dismissing withdraws it; signing out hides it. Undo puts the recipe back through the queued save that edits already
  use, so it also works offline. The server's `created_at` restarts. `e2e/feasts.cjs` checks the restored recipe
  matches what the app served before, apart from who and when.

#### Lower priority

- [x] **R18 · Remaining migration scaffolding.** 94 files outside the docs mention Scala. Nearly all of it stays:

  | Kind | Where | Decision |
  |---|---|---|
  | Parity notes ("as the Scala app's …") | Comments across `server/`, `bus/`, `e2e/` | Keep: they say which behavior is a compatibility promise |
  | Stored data and keys | `SCALA_SIGNING_KEY` in `server/config.blood` (Dance's Google tokens, Lists push), `HELP_DATA_KEY`, Bus stop names in settings | Keep: removing them loses sealed data or saved settings |
  | Fixtures | `bus/scala_tests.blood`, `list/scala_tests.blood`, `*/fixtures/*.sc`, `server/*_tests.blood` | Keep: they test the promises above |
  | Rollback aids | `e2e/both*.cjs` and `scalaUp` in `e2e/harness.cjs`; `APEX_APPS`; the single-scheduler flag | Keep while DEPLOY.md keeps the preserved Scala server for rollback |
  | Local Scala origin | `http://dance.localhost:8080` in `tools/bucket-cors.mjs` | Removable, but it changes production bucket CORS: do it as its own reviewed change |
  | Out-of-date words | The OpenSpaces location note and the scheduler-off refusal | **Changed**: neither mentions another version now |

  No dead path was found to delete. No production data was touched.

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
| 2026-12-26 · Third-pass scope | Reviewed client, worker and Wasm call sites at `e2b64c7`. Three confirmed repetitions and seven audits queued. | Await approval before R9. No implementation started. |
| 2026-12-26 · R9, R10, R16 | `third-pass` (`e9572ca`–`81c0be3`): 650 Blood tests, 15 Node tests, `blood check`, `./build.sh`, isolated `--jobs` and all 47 browser suites passed. Lint matches `6daadc2`. `openspaces_live` also failed on untouched `6daadc2`: the 3 s location expiry needs up to another second to reach the page, so its wait is now 6 s. This machine needed `PG_BIN=/opt/homebrew/opt/postgresql@15/bin` (libpq 16's `initdb` lacks ICU 74), `PLAYWRIGHT` set to an installed copy and a copied `out/mcp-client`. | R11: record the Lists entry-point table. |
| 2026-12-26 · R11 | `blood test server/mcp_tests.blood`; isolated `mcp` (including `mcp_family`) passed, and failed when the new revoked-grant check was deliberately inverted. Earlier full run covered `mcp_openspaces`, `openspaces_entities`, `lists`. | Keep consent and response shaping per entry point. Next R12. |
| 2026-12-26 · R12 | `da24e62`: 16 Node tests, `./build.sh` (registration check included) and 46 of 47 browser suites in the full run; `help` exceeded the 40 s default under load and passed alone with an 80 s limit, with `school trmnl lists`. | Next R13. |
| 2026-12-26 · R13 | New feed test failed on the old code (it printed the redirected private URL) and passes with `feed_trouble`; the School redirect test fails if redirects are followed. `blood check`, lint on the changed files, `blood test ical`, isolated `feasts school_read trmnl hali display` passed. | Next R14. |
| 2026-12-26 · R14 | New replayed-completion checks in `help`, `dance_music` and `sayings` passed in isolated runs; they replay the page's own completion request. | Next R15. |
| 2026-12-26 · R15 | 34 tests across `feasts`, `sayings` and `server/mcp_openspaces_tests.blood`, plus `blood test txt list/scala_tests.blood`, passed; lint clean on the changed files. Tests only. | Next R17. |
| 2026-12-26 · R17 | `blood check`, 64 client tests, `./build.sh`, isolated `feasts turning` passed; lint matches `main` for the Feasts files. | Next R18. |
| 2026-12-26 · R18 | `blood check`, `blood test bus list/scala_tests.blood`, `./build.sh`, isolated `openspaces openspaces_live lists bus alias_domain` and the `--jobs` checks passed. | Third pass complete. |
