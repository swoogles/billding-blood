# billding-blood

Billding Software's 17 apps run on Fly as `billding-blood`, with [Blood](https://github.com/anomalyco/blood) on the server and in the browser.
Scala was [retired on 2026-12-26](leaving_Scala.md). References below to the Scala app describe compatibility with the data, keys and fixtures it left behind, or the migration period.

**[Shared components and reuse plan](FOUNDATION.md)** — the app inventory, community package survey and next task. Check it before adding a component or starting an app.

**[blood-web migration plan](BLOOD_WEB_PLAN.md)** — how each app's page became a blood-web island. Done: every app's page is its blood-web one (`apps/<app>`), built by `tools/blood_web.mjs` with the runtime in `vendor/blood-web/`, and the canvas client is gone (2026-12-31).

**[Upgrade to blood-web `dev` and Blood 0.0.28](BLOOD_WEB_UPGRADE.md)** — done (2026-12-31): every app is on blood-web `6c5bf35` with the runtime unpatched. What an app hears (its fetches' answers, address, timers and keys) is declared in its `listen`, not in `draw`, and `apps/asked` keeps each fetch under a name.

[All apps](https://billdingsoftware.com) · [Sign in](https://auth.billdingsoftware.com)

The `blood.billdingsoftware.com` aliases still work. Both domains use the canonical sign-in host.

Shared by every app:

- `tools/theme.mjs`: the colors, written only there; every page's `/theme.css` is made from them, and each stylesheet is checked against them.
  `kit/`, the canvas client's components, is gone: what the sections below say of `Page.*` and `kit.*` was the canvas client's, and is history now.
  Move the Butte's page carries the few pieces it used in `dance_ui` (its rows, its requests to the page, songs, films and the stage under a finger).
- `txt/`: text and date helpers for the server and the browser, `code.blood` (the parts of a line of Blood) and `widths.blood` (measuring, wrapping and fitting), for screens and for drawn pictures, and `html.blood` (the words on a web page, and its scripts for search engines)
- `ink/`: drawing on the server in black and white: text, boxes and photos, as a PNG
- `ical/`: reading calendar feeds, with their repeats and time zones, and writing them
- `pdftext/`: the words of a PDF, by each font's own map and where the letters are. `pkg/pdf`'s own way gives glyph numbers for most of what's made today
- `cookbook/`: units, amounts and ingredient lines, for Lists and Feasts
- `web/`: what every page shares: the bar and menu (`bar.js`, `menu.js`, `web/parts`), the colors, the outbox, and the modules the pages
  load for what Blood can't do in the browser yet (`photos.js`, `film.js`, `files.js`, `live.js`, `tape.js`, …), copied into each app's
  build. `web/blood-web/` is what every blood-web page starts with (`start.js`, its worker `sw.js`). `tools/site.mjs` makes each app's
  folder, icons and manifest, and the pages of Home, Physics and Traffic's highway with their worker (`web/sw.js`).
- `server/`: `host` and `apps` (which app a hostname is), sign-in (`auth`, `gate`, `providers`, `email_link` with `mail`), who may use what (`access`, `people`, `admin`, `policies`, `invites`, `asking`, `alerts`), `menu` (the bar and the page of apps), `requests` (checking and refusing), `live`, `db`, `vault` (sealing what's private), `log`, `passkey` (checking a
  passkey's answer), `clipping` (cutting a part of a video in the bucket on the ffmpeg worker)
- `web/passkey.js` (asking the phone for a passkey), `web/thumbs.js` (thumbnails made on the device), `web/film.js` (the video
  player, with loops and streaming), and the share target for links or files (`"share"` in an app's `app.json`)
- `e2e/harness.cjs`: browser tests

One app's own:

- `lines/`, `list/`, `sayings/`, `feasts/`, `school/`, `bus/`, `traffic/`, `highlights/`, `bloodwins/`, `santa/`, `dance/`, `discuss/`, `openspaces/`, `trmnl/`, `help/`, `hali/`, `lab/`: its rules, used by the server and the browser
- `apps/<app>/`: its page: `client/` (what it knows, its view, its tests), `public/` (`index.html`, its CSS, `adapter.js` for what
  blood-web can't do yet), `build.mjs`, and its browser suites in `tests/`. It's served at the app's `/` (`tools/main_page.mjs`);
  Traffic's is at `/next/`, beside the 3D highway.
- `server/lines.blood`, `server/list*.blood`, `server/sayings*.blood`, `server/feasts.blood`, `server/school.blood`, `server/santa*.blood`, `server/dance.blood`, `server/discuss.blood`, `server/openspaces.blood`, `server/trmnl*.blood`, `server/help.blood`, `server/hali.blood`, `server/bloodwins.blood`: its routes and tables (Hali has none: its photos and their album are in the bucket)
- `web/apps/<app>/`: its name, icons, and anything only its page does
- `panel/`: what TRMNL's display shows, drawn with `ink` from what the other apps have. `blood test panel` leaves every screen in `out/panel` to look at.
- `physics/`, `highway/` and `reel/`: specialized WebAssembly modules for Physics, Traffic and Hali.

## Picking up work in OpenCode

Run `/billd-plan <feature description>` to break work into testable tasks and publish the tracker
on `main`. Run `/billd` repeatedly, even in fresh sessions. Each invocation takes one eligible task
from [BILLD_QUEUE.txt](BILLD_QUEUE.txt) in file order, ships its progress with the change and reports
what comes next. `/billd VAULT_VIDEO_PLAN.md` stays within one plan. After fetching, preview the
sequential choices with `node .opencode/skills/resumable-plan/ready.mjs --main`.

Use `@resumable-plan` to create a task tracker or resume a delegated batch. Example:
`@resumable-plan run one batch from VAULT_VIDEO_PLAN.md using its worker models`.
For a read-only preview, run `node .opencode/skills/resumable-plan/ready.mjs VAULT_VIDEO_PLAN.md`.

Run `/billd` to find, test and ship one ready task. Run it again for the next one.
Give it a scope to keep it on one topic: `/billd VAULT_PLAN.md`, `/billd apps/list/`,
`/billd T6` or `/billd offline sync`. It skips claimed work and respects approval gates.
To flag work, add an unchecked step with the expected behavior and a way to test it to the relevant plan or app README.

Run `/ship-queue` from any session to see what's shipping, who's waiting for the lock, which branches passed
`node tools/ship.mjs check` and haven't shipped, and recent worktree commits not on main (`node tools/ship.mjs queue [--all]`).

Use `/dependency-audit HarjjotSinghh/bloodmpeg ffmpeg/ffprobe` to refresh the
[coverage tracker](bloodmpeg_tracker.md). `/blood-web-tasks` handles the whole migration queue.

## Shared first

A fix or an improvement should reach every app at once, so:

- An app's colors are `theme.css` variables (`tools/theme.mjs` checks), and its bar and menu are the shared ones (`web/parts`,
  `web/blood-web/bar.css`).
- Something a second app would want goes in `txt`, `web/`, `web/blood-web/` or a shared server file the first time it's written.
- If a component doesn't fit, give the component what's missing. Don't make a copy in the app.
- Nothing in `txt` or `web/*.js` names an app.

### Display and choices

- Set `theme: 'pop'` in an app's `begin` options to use Pop on the canvas and in browser controls. `tools/theme.mjs` owns the palette. Omit `theme` for the original styles.
- Under Account, a person's motion setting applies across apps. Device reduced motion takes precedence. For alternate layouts, declare `layouts` in `begin`, allow the app's choices in `server/preferences.blood`, and read `page.layout` in the view. The first layout is the default. An offline copy lasts until sign-out.
- An app that calls `Page.turn(scene, way)` whenever its screen changes gets moving screens: anything said on both screens (a row, a heading, the header's title) moves from where it was to where it is, the rest of the old screen fades, and the new one's rows come in from below going `Forward` and from above going `Back`. On one screen, rows that say something no other row does move to their new places, as when a search narrows. Feasts works out the way from how far in each screen is (`Model.feast_scene`), so browser Back and links turn the right way too. Minimal motion turns it off, and reduced motion keeps only the fades. `kit/turning_tests.blood` and `e2e/turning.cjs` check it.
- Each app names its own color in `begin`, as Feasts does with `accent: 'tomato'`, from those in `kit.TONES`, each dark enough for white text and readable on its own paper: `kit.tones` gives its paper and accent, for the canvas and for the page around it alike, and what's chosen falls back to the ink when the accent is too hard to read on the highlight (`kit.contrast`). For shape, `Page.display_row` is a title over as many lines as it takes, `Page.chips_row` small facts side by side, and `Page.quote_row` a card whose words are said, large (a saying, today's lunch, a topic to weigh in on), `Page.hero_row` a figure to see across a room in the app's color (a countdown, how soon a bus leaves), and `Page.measured_rows` and `Page.numbered_rows` a section in a card of its own, with amounts lined up down the side or steps numbered. A section is drawn a row at a time, a piece of the card each, so it still moves between screens row by row; with `theme: 'pop'` its edge is bold and it casts a shadow. `kit/sections.blood` has them, and `kit/sections_tests.blood` checks them.
- The bottom bar's buttons are kept from screen to screen by key: one on both slides to its new place, a new one rises in, and one that's gone fades. `Page.visit` shows the way to the other app before going (`web/crossing.js`), and the page there opens on the same card. Two pages can't share a moving picture yet, so that card is the bridge between them.
- `Page.progress(label, done, total)` displays a shared progress bar. An empty label hides it. A single `kit.Field` of kind `picker` displays its choices as buttons; choosing one submits the form. Its optional suggestion endpoint only recommends a choice.
- Pass actual counts to `Page.progress`, including on Undo. `web/progress.js` handles the fill, near-completion color, final highlight and reduced motion. For moving checklists use a persistent item ID as `Page.grouped_check`'s key and `Row.Counted` for section headings. A checked row keeps its key, so it flies to its new place; where it isn't shown (a closed `Row.Fold`, a section not on screen), put `Page.tucked` of it there, `Arriving` for `ARRIVAL_MS` (`Page.after` says when) and then `Tucked`: it flies there in view, fades once there, and comes back out from there (`e2e/cart_flight.cjs`). Picker `captions` can show counts without changing submitted values.
- `Page.grouped_check` takes a category's index in the complete set of choices. Pass `kit.accents()` to the picker field's `tones` or use `kit.choice_tones(visible, all)` for a subset. Categories keep their colors as groups appear and disappear.
- `Page.offer_undo(message)` keeps Undo above the input, independent of prompts and connection status. Handle `Key("Undo")` and `Key("DismissUndo")`, and pass an empty message when the action no longer applies. Keep the inverse in the app, tied to the affected IDs. Lists retains up to 20 consecutive check changes on the current screen. Ctrl/Cmd+Z leaves native text editing alone.
- Lists uses local rules and remembered corrections. With `ANTHROPIC_API_KEY` set, Move also offers an explicit Claude request for an existing item. It sends its name, current section and the available choices. Only a person's selection writes a change. `LLM_PROVIDER` defaults to `anthropic` (the only adapter); `LLM_MODEL_CHEAP` defaults to `claude-haiku-5-5`.
- Family Feasts reads a recipe from up to six photos or PDFs with the same key and model (`Classifier.read_files`, `feasts/reading.blood`). The page shrinks photos and sends everything in pieces to `/api/recipe-photos/{id}`; `server/shelf.blood` holds them in memory (8 MB each time) until Claude has read them, and nothing keeps them. What was read fills the form, and is saved only once someone has checked it. A form field of kind `pages` and `Page.send_to_read` do the page's part for any app. `ANTHROPIC_URL` points at a stand-in for tests.

### Answering several at once

Six workers (`WORKERS` in `server/main.blood`) answer requests, each with the database to itself for as long as one takes (`Db.One`).
One thread, the event loop, does everything else: files, live updates, and reading and writing. So a route that waits for anything, such as the
database or another server, is added with `work(mut b, ...)`, and only one that can answer at once with `b.add(...)`. Whatever a
layer remembers is behind a `Mutex`. `e2e/at_once.cjs` holds up some requests and checks that the others aren't.

### Email

`Mail.send` waits for the mail server, for when the answer depends on it, such as a sign-in link. Anything else goes through
`Post.leave` (`server/mail.blood`): it's sent in the background, and what's left still goes when the server is told to stop. One that
fails is logged and not tried again. A column in the shared database says when an email both versions could send during migration has
been sent, set in the transaction that decides to: `wishes_told_at` for a Santa whose person changed their wish list, and `nudges` for reminders. Blood keeps using those columns.

### Adding an app

1. `web/apps/<app>/`: `app.json` (its names, `accent`, and `"share"` if it takes links or files from the share sheet), `icon.svg`,
   then `node tools/icons.cjs <app>` for the PNGs.
2. `server/apps.blood`: a line in `apps()`, its hundred route ids, and a case in `answer_app`; its routes in a file of its own.
3. `apps/<app>/`, as School's: `client/` (a member of `workspace.blood`), `public/`, `build.mjs` and `tests/*.cjs` (BLOOD_WEB_PLAN.md,
   "Migrating every app", has the recipe). If it needs a schema, see The database below.
4. Add an inventory row to [FOUNDATION.md](FOUNDATION.md). Run `./build.sh`: `tools/apps.mjs` compares `./out/billding apps` with the
   folders in `web/apps` and the pages in `apps/`. Run `node --test tools/apps.test.mjs` when changing the check.
   MCP access is a separate decision; `blood test server/mcp_tests.blood` verifies the approved list.

The bar, sign-in, access, offline, installing, live updates, notices and new versions come with that.

## Getting around, and who may use what

- Every app's page has the same bar (`web/parts/bar.html`, `web/blood-web/bar.css`): its own actions, then Account.
- Account → All apps leads to the root. `web/bar.js` uses `/api/apps` for account permissions and direct links
  between apps, such as a recipe's Open Groceries action. In a tab, an app opens where it was left.
- The bare domain is the page of apps (`web/apps/home`), an app like the others but plain HTML (`web/front.html`).
  `auth.<domain>` leads there once signed in, and `lists.<domain>` leads to `list.family.<domain>`.
- `auth.<domain>/admin`, for the emails in `AUTH_ADMIN_EMAILS`, manages who may use each app through the shared `auth` tables
  (`server/admin.blood` offers every app in `apps()`):
  - Who gets into each app (`policies`): anyone signed in, or only people in some groups and people let in one by one. A new group is made by
    naming it there. Until an admin changes it, an app's own rule holds: its `group` in `apps()`, or anyone when that's "".
  - Inviting people by email before they've come (`invites`). It's the address that's let in, so there's no secret link. They're emailed when mail
    is set up, and there are buttons to text or email them yourself.
  - Who is asking to get in, and everyone who has signed in, with a switch for each app and group.
- Someone an app turns away is sent to `auth.<domain>/ask` to say how they know the owner. Admins see how many are asking on the bar in every app, and
  "Notify me of requests and breakages" in its account menu turns on notifications for that phone or computer (`alerts`). An iPhone only allows them in an
  app that has been added to the Home Screen. Pushes are empty: `web/sw.js` asks `/api/alerts` what one was about. The key they're signed with comes from `AUTH_SIGNING_KEY`,
  so changing that means turning them on again.
- Every app installs (`web/home.js`): "Install this app" in the account menu, an offer on a phone from the second visit until it's answered, and
  `auth.<domain>/install` for all of them, the page of apps included. Chrome and Edge ask with one tap; other browsers have no way to, so it shows the steps for that browser.
- The server takes reports of what broke in a page (`server/trouble.blood`; `web/trouble.js` sends them) and logs each with the app,
  screen size and browser. From someone signed in, it's also kept in `auth.breakages`, never with who, and admins are notified: once a
  day at most for each kind of thing in each app. `auth.<domain>/admin` lists them under "What broke". Every blood-web page loads
  `web/trouble.js` first (`tools/blood_web.mjs` adds it): it reports errors nothing caught, a few at most, and an island that fails to
  open, traps or hasn't drawn 20 seconds after loading has the page reload once a minute at most, then say so with a Reload button
  (offline, that it isn't kept on the device yet). `e2e/page_trouble.cjs` tests it.
  Zooming must never change the page's size: `visualViewport.height` shrinks with it, so multiply by its `scale`.
- Everyone is on the newest release within minutes of it going out, with nothing to tap. A page looks for one when opened, shown again,
  back online and every minute, and reloads onto it as soon as all of it has come. Blood-web pages (`web/blood-web/start.js`) reload
  whatever is going on; the worker (`web/blood-web/sw.js`) sends on any open page that didn't reload itself, however old its code. A page
  still not on the server's release after 3 minutes (a file that won't come, no room on the device) drops its worker and loads from the
  server, at most once in 10 minutes. The Account menu says when this device got the release it's on and last looked, with "Check for
  updates". Home, Physics and Traffic's highway (`web/install.js`) do the same, but wait while a run would be lost (`busy`).
- Emailed links go only to somebody known: an admin, someone with a grant or who has signed in before, on their way to an open Sayings invite, or in a gift exchange.
- "Ask Claude about this screen", in an admin's account menu, opens a new Claude Code session on this repository with the screen's address
  in the prompt. A page can't pass a picture along, so the screenshot is attached there.

## Agents (MCP)

Claude and other MCP clients reach the apps at `<app>.<domain>/mcp` and, with every app's tools in one place, at
`<domain>/mcp`, as with the Scala version ([MCP_PLAN.md](MCP_PLAN.md) has every tool and the porting checklist).
- James Ward's [blood-mcp](https://github.com/jamesward/blood-mcp) answers the JSON-RPC (`server/mcp.blood`). Each
  POST gets one JSON answer on a worker, with no session or stream.
- `auth.<domain>` is the OAuth server, at the Scala app's paths (`server/mcp_auth.blood`). A client registers, or is
  one of Claude's pinned ones (`server/mcp_clients.blood`); other client metadata documents are refused, not fetched. Its person signs in as for any app and must get into the app.
  On the consent page they tick each write they allow.
- Every approval is a row in Blood's own `mcp` schema (`server/mcp_store.blood`). Its code works once, every call
  checks it, and `auth.<domain>/connections` turns it off at once.
- Tokens are sealed with `AUTH_SIGNING_KEY`, so the Scala app's don't open here. A client connected to Scala's MCP
  signs in again once. Clients the Scala app registered keep their registration.
- Each app's tools are `AgentTool`s in `server/mcp_<app>.blood`. `e2e/mcp.cjs` drives the TypeScript SDK's own client
  through all of it. It needs `npm i @modelcontextprotocol/client` in `out/mcp-client`.
- OpenSpaces has a server of its own (`server/mcp_openspaces*.blood`), at its usual address and at its `APEX_APPS` one,
  each a resource of its own. It has typed tools, its schedule view, and events by poll, push (`events/stream`) and webhook,
  read from `openspaces.confirmed_actions`. Only someone with its grant gets anything there. Every write goes through the
  page's own functions, and one consent box (`openspaces_write`) allows them all. `weather_forecast` needs
  `EVENT_LATITUDE` and `EVENT_LONGITUDE`. Its view follows `/api/event/live` with a one-minute ticket from `live_ticket`,
  as the Scala view followed its WebSocket. `set_chaos`'s schedule mode (a random move, swap or unscheduling every 10 seconds,
  as "system") runs only where `OPENSPACES_CHAOS=on`, like the demo guests.
- `get_my_location` at the bare domain reads a fix shared at `<domain>/auth/location`, for a connection that ticked
  "location" (`server/mcp_location.blood`). Fixes are kept in memory only, for 10 minutes.

## Run it

    ./local-db.sh
    ./build.sh
    DATABASE_URL="postgres://$USER@127.0.0.1:5432/billding_blood?sslmode=disable" AUTH_DEV_LOGIN=true ./out/billding

Then open http://lines.localhost:8090, http://list.family.localhost:8090, http://sayings.localhost:8090,
http://feasts.family.localhost:8090 or http://school.family.localhost:8090 and sign in as any email. The `family` ones are
for people with a grant: set `AUTH_ADMIN_EMAILS` to the email you'll type. Signing in happens at auth.localhost:8090,
for every app, as in the Scala version. `blood test` runs the tests, and `node e2e/all.cjs` tries every app in a browser, eight at once, in about two and a half minutes: the canvas suites in Chromium, and each blood-web version's (`apps/<app>/tests`) in Chromium and WebKit. `node e2e/all.cjs --changed` runs only what the change since `origin/main` can break (`e2e/affected.cjs`), seconds for a change inside one app. A shared page file in `web/` runs the suites of the apps whose pages name it, following shared files to the pages that use them, and a package such as `dance_ui` counts as its app's; a file it can't place runs everything. `ship` checks this way too. A suite that fails runs once more by itself, and passing then is said as flaky rather than failed. Each has a copy of the database and a port of its own, named afresh for each run, and `node e2e/all.cjs dance lists list/` runs just those. A test run by itself, as `node e2e/lists.cjs`, makes its own copy and port too and drops the copy after, so runs by several people or agents at once never meet, and nothing a test writes lands in `billding_blood`. For trying something by hand, `node e2e/copies.cjs make <what>` makes a copy and says its `DATABASE_URL`, `node e2e/copies.cjs port` finds a free port, and `node e2e/copies.cjs drop <name>` drops the copy. Copying waits while anything is connected to `billding_blood`, such as a server running on it. A wait gets 3 seconds (6 where a server or another app has to come round), and one that runs out ends its test and says what was on the page. So does 10 seconds with nothing new, or 40 in all; `SLOW=3` allows three times as long. `e2e/release.cjs` puts out releases under open pages. Run `blood check` too: `blood test` skips drawing code that no test reaches.

`./linux.sh` builds for Linux x86_64, which Fly runs; `./linux.sh aarch64` for ARM. It needs Rust's
toolchain, and Docker with an x86_64 image to take the C library from. DEPLOY.md has the steps for Fly.

## The database

`./local-db.sh` builds the Blood runner and brings a local PostgreSQL database up to date using
`migrations/<schema>/`. It uses loopback, `PGPORT` (default 5432) and `PGUSER` (default your login).
The old script created schemas without history. For those, keep the old database and start a fresh
one with `./local-db.sh billding_fresh`; use that name in `DATABASE_URL` and set `DB_FROM=billding_fresh`
for browser tests. Never mark an existing database current just because its tables are there.

From this directory, with `DATABASE_URL` pointing at a disposable database:

    mkdir -p out
    blood build runner.main -o out/migrate
    ./out/migrate status
    ./out/migrate validate --schema list
    ./out/migrate up

All commands validate applied history. `status` and `validate` run read-only and report counts;
pending files are allowed. `up` locks and applies pending scripts and history in one transaction.
Any command accepts `--schema NAME`. Add a schema to `runner/main.blood` and create its directory.
Number files from `V1__description.sql` without gaps; never edit an applied file. Use trusted,
transactional PostgreSQL SQL only: no transaction control, `psql` commands or concurrent indexes.
Use `bash tools/test-migrate.sh` for an isolated PostgreSQL test; add `--e2e` after `./build.sh`
to run all browser tests there too. Set `PG_BIN` to the server's bin directory if needed.

Blood owns production migrations for the 12 shared schemas (`auth`, `dance`, `distributed_discussion`, `feasts`, `help`, `lines`, `list`,
`openspaces`, `sayings`, `school`, `secret_santa` and `trmnl`) and its own `jobs`, `mcp` and `bloodwins` schemas. Keep one migration owner during any emergency
rollback; [DEPLOY.md](DEPLOY.md) and [leaving_Scala.md](leaving_Scala.md) keep those steps.
The `jobs` schema for [background workers](JOBS.md) depends on `secret_santa`. Jobs start disabled on a fresh database.
**Saving a Secret Santa draw in production queues real email.** Blood owns delivery; see [JOBS.md](JOBS.md) for pause and recovery steps.
`bash tools/test-migrate.sh --jobs` tests Santa against a local mail sink
and imports a School menu into disposable PostgreSQL. Build both executables before running it.
The public OpenSpaces V15 and V19 omit a personal comment and a legacy account approval. V27
removes that column. Blood recognizes the original checksums without changing existing history.
Do not run Scala Flyway against a fresh Blood database: those two checksums differ.

Move the Butte's Google calendars (Uprising, Roller Disco, both) are kept in step with `dance.schedule` by `server/dance_google.blood`, in
Scala's rows (`dance.google_calendars`: the sealed organizer `refresh` token, and each feed's calendar id), every hour. It is **off unless
`DANCE_GOOGLE_PUBLISH=on`**, and needs the Google client the organizer connected through and the key that sealed the token. Preserve
`DANCE_GOOGLE_CLIENT_ID`, `DANCE_GOOGLE_CLIENT_SECRET` and `SCALA_SIGNING_KEY` as described in [DEPLOY.md](DEPLOY.md). Never run two publishers on one database
(two could each make an event the other hadn't seen). `e2e/dance_google.cjs` ran it against a stand-in for Google, until the canvas page's suites were retired; `server/dance_google_tests.blood` remains.

The rest of Scala's `GoogleSubscriptions` routes are here too (`server/dance_google_connect.blood`), on the same rows and in the same forms, whether or not
the hourly round is on: `/api/calendar/google/setup` (admins) connects the organizer's account (scope `calendar.app.created`, offline: the three calendars made and
brought up to date, then the refresh token sealed as Scala seals it under "refresh") and shares the calendars once all three are made (`calendar.acls`, used once and
not kept: a reader rule for everyone, then "public/<feed>" = its id). A shared feed is listed at `GET /api/calendar/google` and offered on the Follow sheet as
"Subscribe with Google" (`calendar.calendarlist`, online), which adds it to the dancer's own list; an admin reaches the setup from "Google calendars" on the home screen.
A step starts only with a POST whose `Origin` is this host, and its callback goes on only with the state made from the PKCE verifier in a host-only cookie (`__Host-dance-calendar`, ten minutes, cleared on return);
as on the Scala server, where Move the Butte is open to visitors, following needs no sign-in but someone signed in must be let in. Connecting, sharing and the hourly round
take turns on this server (`Shelf.claim`). They go through `DANCE_GOOGLE_CLIENT_ID`/`_SECRET` and come back to
`https://dance.blood.billdingsoftware.com/api/calendar/google/callback`, which must be an authorized redirect URI of that client in Google Cloud.
`dance/fixtures/google_fixtures.sc` makes the seal and state fixtures in `server/dance_google_tests.blood` with Scala's own code (`scala-cli run`).

A piece's leader shares it with its dancers from "Share with dancers" on the home screen: a link (`crew=<code>` on any of its addresses, such as `/?crew=<code>` or `/?show=videos&crew=<code>`; in `dance.crew_links`,
`server/dance_crew.blood`) that opens that piece, with nobody signed in, as a dancer in only it sees it. Each piece is danced by a group of its own,
so a link never shows another piece or the piece picker. Ticks and their own to-dos stay on the device, when to-dos are shown: they're
hidden this year (`dance_ui.TODOS`), though still kept, served and reachable through MCP. The code is kept in a cookie and looked up
on every request, so "Make a new link" or "Turn the link off" stops the old one at once. A link lasts until two weeks after the show's last date.
Someone signed in always sees what they would anyway. `apps/dance/tests/carried.cjs` tries it.

Move the Butte's dates can be [published from a reviewed JSON file](dance/SCHEDULE.md).
Blood owns the date file: the pages, calendars and e-ink display read `dance.schedule`. Never run Scala's
`Butte.scala` startup writer beside it. For emergency rollback, make Scala the single writer before reverting. The pieces' ids, names and styles
are shared. `local-db.sh` puts the dates in `e2e/dance-schedule.json`, which are for tests.

`list/scala_tests.blood` holds what the Scala code answered for 402 inputs. Items merge by the same shared key;
keep those rules compatible with the stored data.

## Lab

Setting up the home lab (`lab.<domain>`, the `lab` group), and running commands on its machines. Fly never reaches into the home
network: `billding lab-runner` on the Mac asks for work with a key made on the page, runs only the commands in its own file, and says how
each went ([lab/README.md](lab/README.md)).

## Lists and Feasts

They work together without either keeping a copy of the other's facts, so there's nothing to sync and no loop:

- A recipe and what it usually needs (`onList`) belong to Feasts. What to buy now belongs to Lists, in `list.items` and `list.parts`.
- Feasts uses Lists, never the other way: `list/groceries.blood` and the groceries functions in `server/list_store.blood` are all it may ask for.
  A recipe's `trip` is read from Groceries with every answer, and never stored.
- Lists shows recipe attribution as part of the check target. Choose ⋯ → Open recipe to visit Feasts. A single `kit.Field` of kind `sheet` offers actions in a shared bottom sheet.
- Deciding what to buy (`feasts/buying.blood`) changes one trip and never the recipe. What's in the cart stays whatever is decided, and
  once a trip is put away the recipe starts from its usual needs again.
- Feasts listens for recipe and Groceries changes, so an open page stays up to date. Deleting a recipe leaves its current trip on Groceries.

`Page.visit(app, path)` goes from any app to a place in another. The bar's own list of apps says where that is, and whether they may.

## Lists: Siri and the shopping heads-up

Lists uses the Scala app's own `list` tables (no migration), so a key or a subscription made before the handoff works here.

- **Siri / Shortcuts.** `POST /shortcut/add` (`server/list_siri.blood`) sits outside the sign-in gate and takes `Authorization: Bearer list_…`: "list_" and 32 random bytes in base64url, of which only the SHA-256 (base64url) is kept in `list.shortcut_keys`, one per person. Anything wrong with the key is a bare 401, the owner must still get into Lists, and each key may add 30 times a minute (`Shelf.allow`, in memory). The text is cut as Scala's `Spoken` does (`list/spoken.blood`). In the app, Lists → "Siri and heads-up" makes a key (shown once), turns it off, and says how to make the Shortcut.
- **Heads-up.** Starting a trip sends one empty push to everyone else who turned it on (`GET/PUT/DELETE /api/push`, `GET /api/push/key`), once per trip: `list.heads_ups` is claimed with `INSERT … ON CONFLICT DO NOTHING`, so a trip is announced once even across restarts or an emergency rollback. The words are fixed (`/api/alerts` says them while a heads-up is under ten minutes old).
- **The signing key.** Subscriptions are bound to the VAPID key in `list.push_key`, its private half sealed (AES-GCM, label `vapid`) under HMAC-SHA256(`AUTH_SIGNING_KEY`, "billding vault:list"), and each address is sealed the same way under `push:<owner>`. Blood uses that key, not the admins' alert key, and makes one in the same form if none exists. So Blood needs the Scala app's `AUTH_SIGNING_KEY`: production's differ, so set it as `SCALA_SIGNING_KEY` (Blood's own is the fallback). With another, Blood can't open the key, logs it and leaves the heads-up off, and never replaces it. Changing that key on Scala makes it start over (everyone turns the heads-up on again).
- An admin who turned on "Notify me of requests" on a Lists page has a subscription for the admins' alert key; the browser keeps one per page, so turning on the heads-up there replaces it (and the other way round).

## Live updates

A page with a list open hears about changes over `/api/lists/{id}/live`. Any app can do the same with `server/live.blood`
and `web/live.js`: it needs a route, a case in `prints_of`, and `page.listen(path)`. They follow
the Scala apps' rules: a beat every 10 seconds, a silent connection replaced after 25, a notice while
reconnecting, and "Ana added eggs" during a trip. It's server-sent events, not a WebSocket: only the server talks.

Changes made here are sent at once. Changes made elsewhere in the shared tables are found by asking the database every
3 seconds while a page is listening; the Scala app found changes the same way during migration. A page stops listening a minute after it's hidden, or after 30 minutes untouched.

## With no signal

Every app opens offline once it's been opened online on that device, and installs to the home screen. In Lines, every
play works, and your own scripts that were opened there; adding and deleting scripts needs a connection. In Lists, every change is drawn at once by
`list/local.blood`, kept on the device by `web/outbox.js`, and sent in order when there's a connection, even
if the page was closed meanwhile. A strip at the top says how many are waiting. A change the server refuses is
dropped and said, and the list loads again. In Sayings, everything reads offline, and writing one down or deleting one
waits the same way; families, kids, invites and sharing need a connection. In Feasts, everything works offline, and saving a
recipe or adding one to Groceries waits the same way. School's lunches read offline, but not the PDFs, and adding a menu needs a connection. CB Buses never needs a connection: the timetable
is in the app, and trips stay on the device.

- Lists that were never opened on the device can't be shown, only their names.
- Ids are made on the page, so sending a change twice is harmless. A piece added offline may join an item someone
  else added; checking it off then checks off that item (`item_behind`).
- `web/sw.js` keeps the page's files, all from one build. New releases are
  described under "Getting around".
- In a browser tab, Safari may clear what's kept after a week
  without a visit.
- Signing out needs a connection, and clears what's kept.

## Photos

Any app can have them: a form field of kind `photos`, `Page.send_photos` and `Page.show_photos` (`web/photos.js` makes them small
and sends them), and on the server `Bucket.link` for where each goes and `Bucket.has` once it's there. Pages send and fetch them at the
bucket itself, through links signed here for one file and a short time. The bucket accepts uploads only from browser origins in
its CORS configuration. Use the [CORS operator tool](tools/BUCKET_CORS.md) to preview and apply the managed rule; applying
requires `--confirm-bucket="$BUCKET_NAME"`. The managed rule includes the canonical Sayings and Discuss origins. Unrelated rules are preserved.
A Scala restart can overwrite the bucket's CORS rules, so recheck them after an emergency restart ([DEPLOY.md](DEPLOY.md)). The browser tests have a bucket of their own
(`e2e/harness.cjs`), which checks each link's signature as the real one does, or use the real one when its settings are in the environment.

One small photo can also go along with what's written, straight to the server and not kept in the bucket: `Page.enclose`.

## Videos

`Page.send_straight` sends one big file from a form (a field of kind `video`, say) the same way, says how far it is, keeps the screen
on, and starts over if it's cut off. The server answers a POST with a `Ticket`, and a PUT once it's there.

An app with resumable routes can set `multipart` to their base path in `begin`. Files over 8 MiB then use
`sendParts` in `web/files.js`. The page sends `<key>-state` answers for pause and resume controls; send
`upload-control` with method `pause`, `resume` or `cancel`. To resume after a reload, pass `{ "resume": "<id>" }`
as the metadata with the reselected file. The device checks the whole file in slices and sends only missing parts.

`cut_clip` (`server/clipping.blood`) cuts a part of a video in the bucket into a video of its own and a still, on the same
worker: ffmpeg reads the source through a signed link with HTTP ranges, so nothing comes down whole, and encodes again so the
cut is exact and upright (`media.clip_args`). The app decides where it goes, who may ask, and what's kept; Vault's are in
`vault.clips` (`server/vault_clips.blood`). `node e2e/vault_clips.cjs` tests it with ffmpeg.

Move the Butte's uploads enter `dance.videos` as `processing`. When `FFMPEG` is set and a bucket
is configured, `server/dance_making.blood` picks them up, aligns the song, and makes a smaller video
and poster. Run `node e2e/dance_making.cjs` with ffmpeg and ffprobe to test it.

`Page.watch` (`kit/film.blood`, `web/film.js`) plays one on top of the page. The device keeps the whole file the first time, so it opens
with no signal, and a part of it can be repeated, moved half a second at either end, slowed down, and shared as a link. Safari takes about half a second
to start again each time round. A `kit.Film` with `stream: true` is for files too big or too private to keep, such as a long original: its
`path` answers `Bucket.streamed` (a GET link and how long it lasts), the browser plays it from the bucket by HTTP ranges, nothing is kept, and
the player asks for a new link before the old one runs out or after one fails, carrying on where it was. An empty `link` leaves out sharing.
A part is chosen with "Loop from here" and "To here", and goes round at once. Its start, end and length show above it; either end moves by
half a second or a tenth, by dragging it on the bar, or with the arrow keys (Shift for half a second), and plays from there to be heard.
"Stop looping" keeps the part, "Clear" forgets it. A film's `actions` are buttons for the part chosen, answering
Key("FilmAct:<action> <from> <to>") (`kit.film_act`). `about`, `before` and `after` add a line under the title and Previous/Next.
`tools` are buttons for the film itself, answering Key("ViewerTool:<tool>"); `kit.Shown.tools` puts the same on a photo.
The player brings its own look: `film.js` loads `web/film.css` from beside itself, so every app that uses it looks the same, and
an app adds only its own extras (Dance's stage). In JS, a film's `local` (a File) plays only from that file, never the network,
and `localError` hears when it can't; `keepOnStop` keeps the part when Stop is pressed; `nudge` sets how far an end moves (Vault
uses one second); `denied` hears that a streamed link was refused for good. A renewed link keeps place, speed, loop and pause.

## Vault

The family's private photos and videos, full size, at `vault.`. Only the `vault` group gets in (a grant of `group:vault`), and even
signed in it opens only with a passkey: the fingerprint on their phone. `server/passkey.blood` checks a WebAuthn answer (P-256
only, no CBOR) and `web/passkey.js` asks the phone; Vault keeps the challenge in a short cookie and the public key in
`vault.passkeys`. Unlocking sets a signed `vault-unlock` cookie that lasts an hour after the last request; locked, every route
but the list answers 423. Agents (MCP) have no way in.

Originals go straight from the phone to the bucket at `vault/originals/<id>`, resumably over 8 MiB, and are never written
again; `web/thumbs.js` makes each one's thumbnail on the phone (`vault/thumbs/<id>.jpg`). The timeline shows thumbnails by month
through links that last ten minutes; a photo opens from its original, a video plays from a browser copy. A part of
a video can be saved as a clip of its own (`server/vault_clips.blood`, on the shared clip cutter). "Take photo or video" uses
the camera; photos and videos shared from another app arrive through the share target (`"share": "files"`).

**Add section** saves the current loop in a named cut. Each video starts with **My Cut** on the first save.
**Play all** seeks through the same original in list order, including when playing a local copy. Everyone with
video access sees its cuts. Only the creator edits, renames or deletes one. Members and named recipients can
make independent copies. Public links are read-only. **Share this cut** starts an invitation or public link at
that cut; it still includes the original and every other cut. A revision check protects against stale edits.

The sharing badge on a video opens its active invitations and public links without loading the video. **Share**
in the player shows the same list. Each can be stopped individually. The recipient sees the full video.

Opening a video checks access and verifies the saved copy. If it needs saving, **Keep in this browser** confirms
the size before any video transfer. Playback starts when the copy is ready. New videos use multipart completion
even for a single part. Finished clips qualify too. Older direct uploads lack a stable version and stay in the tab only.
Copies belong to one browser and account or public link. Signing out clears browser copies. Revocation stops future
opens; it can't recall saved bytes or stop an already open player. Video requires writable browser storage (OPFS,
IndexedDB and Web Locks). Use a regular window in a current browser, including Safari 26 or newer.

Originals can be up to 20,000,000,000 bytes (`vault_limits`: `ORIGINAL_MOST`, shared by the server, the page and the share
target; `migrations/vault/V5`). Anything over 8 MiB must go in 8 MiB parts, which resume; the server refuses a single PUT that
big. A 20 GB video is 2,385 parts, and finishing one took under 5 s on Tigris. The page asks for their links up to 64 at a
time (`POST …/uploads/{id}/parts`, each link good for 600 s, and one with under a minute left is asked for again); `POST …/parts/{number}`
still gives one. A saved copy lives in this origin's private
browser storage (OPFS) as one file per 8 MiB slice, joined when complete, so saving needs about twice the video's size free;
the panel says how much. It isn't in Downloads or Files, and the browser may evict it under storage pressure. Saving resumes
from the last whole slice after Pause, a dropped connection, a reload or an expired link, asking only for what's missing, one
tab at a time. Every slice must come back as exactly the bytes asked for (206 and a readable `Content-Range`, which the
bucket's CORS rule exposes: `tools/BUCKET_CORS.md`), or the save stops and keeps nothing.

Each upload's timing goes in `vault.upload_stats` (`migrations/vault/V8`): its size and parts, how long the phone took to check the file (`checked_ms`)
and to get tickets and send parts (`ticket_ms`, `put_ms`), how many times it was begun or resumed, and the browser's User-Agent, never a name. Its finish
logs one `vault-upload` line (`fly logs | grep vault-upload`) with the size, speed and where the time went; a check over two minutes logs `vault-upload-slow-check`.
To read the latest twenty: `SELECT bytes/1e9 AS gb, checked_ms/1000 AS check_s, extract(epoch FROM finished_at - began_at) AS total_s, sessions FROM vault.upload_stats ORDER BY began_at DESC LIMIT 20`.
A share into Vault is logged as `share-in` (kept, `big`, `room`, `carry` or `failed`), and one the worker stopped reading partway is reported as `share-in-died` (its size "size unknown" when the worker had none), which tells an admin once a day.

If something goes wrong: **"There isn't room"** means remove other saved copies or free space, then reopen the video.
**"Couldn't access browser storage"** means a Private or Incognito window, or site data blocked for Vault. **"This browser
lacks the file storage"** means a browser older than Safari 26 or a current Chrome, Edge or Firefox. **"The video changed"**
means open it again to save the new version. **"Already saving in another tab"** means finish or close that tab. A save
that stopped keeps its slices for a week: **Continue saving** picks up there.

A named recipient (`server/vault_grants.blood`) opens `/watch/<invitation>` signed in as the address it was made for; anyone
else, an admin included, gets the same empty 404. Each invitation is good for one video for a week. Links to the original last
at most five minutes and are asked for again on each open, so stopping an invitation stops new ones at once; one already
handed out runs out within five minutes. A copy someone saved stays theirs, and Share says so before the link goes out.

Vault shares one item at a time (`server/vault_shares.blood`): a link to `/s/<token>` for a week, keeping only the token's
SHA-256, that anyone can open without signing in. Photos have a Download link. Videos use the same save and play
flow with read-only cuts. `/s/<token>/file` redirects for photos and returns a media descriptor for videos.
"Shared links" lists every link still working, and anyone in the vault can stop one.
Delete puts an item in the trash (`server/vault_trash.blood`): off the timeline, its links stopped for good, restorable for 30
days. After that the next listing of the vault or its trash removes its files and row, at most once an hour (`Shelf.claim`),
with no loop of its own. A clip cut from it is an item of its own and stays. `node e2e/vault_server.cjs` tests the server's
routes and `e2e/multipart.cjs` the 20 GB uploads. The page's suites are in `apps/vault/tests/` (`save`, `replay`, `failures`,
`accounts`, `watch`, `recipients`, `limits`, `share_in`). `e2e/local_media.cjs` and `e2e/media_transfer.cjs` test the copy
store (`web/local-media.js`) and its resumable save (`web/media-transfer.js`) against the stand-in bucket.

## The display

A TRMNL set to the custom server `https://trmnl.blood.billdingsoftware.com` asks what to show each time it wakes, and gets a 1-bit PNG
(`server/trmnl.blood`). Its settings are the Scala app's own, in `trmnl.devices` and `trmnl.settings`.
`/api/display` is also where every app's page keeps its display preferences: a request there is a display's when it has an `Access-Token`.
The letters are Liberation Sans, in `web/fonts` with its license. Nothing a screen can't get stops the picture: it's left out, and logged
as `trmnl-source-…`. The calendar's address is a secret: only its host is ever shown or logged.

## Help, and what's sealed

What Help keeps is sealed with AES-256-GCM (`server/vault.blood`) in the Scala app's own stored form, under `HELP_DATA_KEY`, so records sealed
before the handoff still open here. **Never change or lose that key: nothing sealed with it can be read again without it.** Without it Help says it's waiting, and the other apps
carry on. A record that doesn't open, or that has something this version doesn't know, is logged (never what's in it) and left as it is. A field the Scala version's
`State` carries is in `help/model.blood` too.

Nothing is kept on the device, so Help needs a connection. Each change names the copy it was made to, and one made to an old copy is refused.
PDFs are read on the server, and go nowhere else.

**The daily check-in.** Settings → Daily check-in takes a time and how: "Notify this device" or "Only while Help is open" (Help asks when it's opened after that
time either way). Notifying subscribes this browser with Help's push key (`GET /api/help-key`, Scala's `GET /api/key`) and saves its address with the time, as
Scala's `Change.Daily` does: `help.people.endpoint`, sealed with `HELP_DATA_KEY` under `push:<owner>`, beside `next_prompt`. Only while open, or Turn it off,
clears it. A device turned on before the handoff keeps its settings and gets reminders from Blood.

- **The key** is the Scala app's, in `help.push_key`: the public point, and the private key (PKCS#8) sealed with `HELP_DATA_KEY` itself under `vapid` (Help's own
  vault, not one derived from `AUTH_SIGNING_KEY` as Lists' is). Blood makes one in the same form only if there's none (Scala made it at startup before the handoff).
  A key that doesn't open is never replaced (Scala's `replaceUnreadable` was off for Help too): Blood logs it, `/api/help-key` answers 503, and no reminders go from here.
- **The sender** (`server/help_reminders.blood`) is **off unless `HELP_REMINDERS=on`**, and runs inside the web server like the other loops. Every 5 seconds, if
  anything is due, it claims as `Store.due` does: one transaction, `SELECT … WHERE next_prompt <= now FOR UPDATE SKIP LOCKED`, each row's `next_prompt` moved to
  its time on the next day there before anything is sent. Whoever claims a row sends it, once, and a restart finds it already moved. One ten minutes late or more
  (a server that was down) is moved on and not sent. Only people still let into Help are told. The push is empty, TTL 600, signed for `https://help.<domain>`;
  the page asks `/api/alerts`, which says only "Have a moment?". A device that's gone is logged and kept. A record or address that won't open
  is logged once and left alone. The shared claim prevents a reminder being sent twice during an emergency rollback.
- A browser keeps one subscription per site. An admin who turned on "Notify me of requests" on a Help page is told to turn that off first; their `/api/alerts`
  on Help gives Help's words only within ten minutes of a reminder this server sent them.

For any app: `Page.send_file` sends a file in pieces, `Page.call` calls a number, `kit.tile_rows` are big things to pick from, and forms have `time`, `phone` and `pdf` fields.

## Sound

`Page.load_sound` loads one thing to listen to, `Event.Sounded` says how it's going, and `Page.player` is its bar (`kit/sound.blood`,
`web/sound.js`). It works from the lock screen, and is kept whole on the device by `web/files.js`, for anything too big for
`Page.keep`. The server hands over a file at most a megabyte at a time (`song_piece` in `server/dance_music.blood`), since it has little
memory and a phone in a studio may have little signal. `Page.send_sound` sends one the same way: the pieces gather in a row of their own until
the last is there, so no request is ever larger than a megabyte. The page measures the tempo first (`web/tempo.js`), so nobody types it. Move the Butte's songs are for signed-in people only. Never commit one.

## Settings

- `DATABASE_URL`: required
- `PORT` (8090), `BASE_DOMAIN` (localhost), `WEB_DIR` (web/dist)
- Sayings' old address, `sayings.family.<domain>`, answers 308 to `sayings.<domain>` with the same safe path and query, whatever the method: under `BASE_DOMAIN`, under `ALIAS_DOMAIN`, and under the parent domain when `APEX_APPS` lists `sayings`. The target comes from the settings, never the request; a path with a second slash, backslash or control character goes to `/`, a query a header can't carry is dropped, and no cookie is read or set. Look-alike hosts are "No app is served".
- `APEX_APPS`: apps also served one level up, at `<app>.<parent domain>`, with commas between: `APEX_APPS=openspaces` serves
  https://openspaces.billdingsoftware.com as well as https://openspaces.blood.billdingsoftware.com. Any other name under the parent domain
  stays "No app is served". The parent is `BASE_DOMAIN` without its first label unless `APEX_DOMAIN` says (the browser tests use
  `apex.localhost`). Signing in still happens at the auth site: it hands the app's address a signed one-minute code, which only the browser
  that asked can use, once, for a session cookie of that hostname's own, as for any app. The bar's link to the app stays at that address,
  and the other apps' go to theirs. `e2e/openspaces_apex.cjs` checks it all.
- `ALIAS_DOMAIN`: every site is also served under this domain, as under `BASE_DOMAIN`: its auth site, page of apps, apps (nested ones
  too, `list.family.<alias>`) and short names. For the move, `BASE_DOMAIN=billdingsoftware.com` with
  `ALIAS_DOMAIN=blood.billdingsoftware.com` keeps every old address, link and installed app working, and swapping the two undoes it. As at an
  `APEX_APPS` address, a page there signs in and out back there with a session of that hostname's own, and its bar leads to its own app
  there and to the others under `BASE_DOMAIN`. It replaces `APEX_APPS`, so the two can't both be set. `e2e/alias_domain.cjs` checks it.
- `SIGN_IN_DOMAIN`: `BASE_DOMAIN` (the default) or `ALIAS_DOMAIN`, the one whose `auth.` site everyone signs in at. Google's and
  GitHub's callbacks are `https://auth.<SIGN_IN_DOMAIN>/callback/{google,github}`, so the `AUTH_*_CLIENT_*` pairs must be clients that
  list those. The other `auth.` site sends every page on to it, query and all, so its old links (emailed sign-in links, admin
  bookmarks) still work. MCP's authorization server answers only at this one.
- `AUTH_SIGNING_KEY`: signs sessions; at least 32 random bytes in base64. Changing it signs everyone out.
- `SCALA_SIGNING_KEY`: the Scala app's `AUTH_SIGNING_KEY`, for what it sealed that Blood reads (Lists' push key and subscriptions, the Dance organizer's Google credential). Defaults to `AUTH_SIGNING_KEY`. `DANCE_GOOGLE_CLIENT_ID` and `_SECRET`: the Google client the Dance organizer connects through (the Scala app's), for `DANCE_GOOGLE_PUBLISH=on` and the calendar routes; default the sign-in pair. Its redirect URIs must include this server's Dance callback (`https://dance.<BASE_DOMAIN>/api/calendar/google/callback`).
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `BUCKET_NAME`: the shared private bucket
  the apps keep files in; all five or none. Without it there are no photos. Locally, files go under `local/` in it.
- `AUTH_GOOGLE_CLIENT_ID` and `_SECRET`, `AUTH_GITHUB_CLIENT_ID` and `_SECRET`: at least one pair
- `AUTH_ADMIN_EMAILS`: people who may use every app, with commas between. Everyone else needs a row in
  `auth.grants`, which `auth.<domain>/admin` manages.
- `AUTH_SMTP_USER` and `AUTH_SMTP_PASSWORD`: the account sign-in links are sent from, such as Gmail with an app password. Without them there are no links.
  Optional with them: `AUTH_SMTP_HOST` (smtp.gmail.com), `AUTH_EMAIL_FROM`, `AUTH_EMAIL_FROM_NAME`. The same names the Scala apps used.
- `ANTHROPIC_API_KEY`, `LLM_MODEL_CHEAP`: also let School read a menu from its link or a share; without them operators can [import a reviewed menu](school/IMPORT.md).
- `SCHOOL_MENU_PAGE`: the school's own page of menus, for School to link to when the next one is missing. Optional.
- `HELP_DATA_KEY`: what Help's records are sealed with, 32 bytes in base64, the same as the Scala app's. It seals Help's push key and devices too.
- `HELP_REMINDERS=on`: send Help's daily check-ins from here. Never run another Help reminder sender on the same database; Scala's was stopped before the handoff ([leaving_Scala.md](leaving_Scala.md)).
- `GITHUB_TOKEN`: for Blood Wins' lines of code, as code search needs someone signed in, and to ask for stars under a token's limit. It needs no access to anything.
- `AUTH_DEV_LOGIN=true`: sign in by typing an email. It works only on localhost, needs no key or
  provider, and makes the server answer only this machine.

## Recording

`Page.start_timer` counts down in a strip over the bar, in any app (`kit/timers.blood`, `web/timers.js`). Timers are kept on the device and survive a reload, but only ring while the page is open. `web/bell.js` makes the sound, and dings when one starts, which is how a browser lets it ring later.
`cookbook/times.blood` finds the waits in a recipe's steps. Of "8 to 10 minutes" it takes the 8.

`Page.open_tape` asks for the microphone, `Page.start_tape(most)` records, and `Event.Taped` says how it's going (`kit/tape.blood`,
`web/tape.js`). The page holds the recording: a `kit.Track` with its `file` plays it, `Page.send_straight` sends it to the bucket, and
`Page.drop_tape` throws it away. It's WebM, or MP4 on an iPhone that can't make that. A `Track` that's `whole` is fetched in one go from a link
to the bucket. `Page.count_down` says how many seconds are left of something.

DistributedDiscussion's turns go in the Scala app's `distributed_discussion.segments` as `waiting`. With `DISCUSS_MAKING=on`, `FFMPEG` set and a bucket configured,
`server/discuss_making.blood` (in the Dance worker's loop, so ffmpeg runs once at a time) cleans them up as the Scala app's `EpisodeService` did, looking every
10 seconds: the same filters and MP3 settings, `discuss/<talk>/processed/<turn>.mp3`, and the joined `discuss/<talk>/episode_draft.mp3`, ending `ready`, or `raw`
when a turn can't be read or is silent. A turn it has taken is `making` (allowed by `jobs/V2`), which the Scala app's queries ignore; one
stopped midway goes back to `waiting`, and so does one the bucket wouldn't take, with an `error` line in the log (never a link). Until cleaned a turn plays as recorded.
Run `node e2e/discuss_making.cjs` with ffmpeg and ffprobe to test it. Who has the talking stick is a row
that runs out by the database's clock, so an emergency Scala rollback can't also give it out.

## OpenSpaces

- Every change to the event goes through `Goer.change`: one transaction that first takes the lock the Scala app took, then checks the tables, then writes.
  So two people can't get one room at one time, including during an emergency Scala rollback. Triggers on the tables note each part's change in
  `openspaces.changes`; those counts tell this version's pages and live updates to load the event again.
- It writes both of the Scala app's logs, `discussion_events` and `confirmed_actions`, in the shapes its classes have.
- Someone is known by their GitHub login if they've ever signed in with GitHub, else by their email. Pages are sent names, never either of those.
- Anyone signed in may look. Proposing and voting take a grant, and "Ask to take part" leads to the same page as asking for any app.
- Activities, hackathon projects and lightning talks (`server/openspaces_entities.blood`, `openspaces/entities.blood`) follow the Scala services' rules on the same
  tables, through the same `Goer.change` lock: an activity is within three days of the first and last slot, only its owner edits or deletes it, interest is yes or no
  (a no is kept in `activity_dismissal`), and an owner who says no hands it to whoever was interested longest, or ends it. Nobody is in two projects: joining or
  starting another leaves the first, and the last owner leaving ends it. A lightning talk is one sign-up each, and only an admin draws seats (Tuesday and Thursday nights, 10 seats,
  nights not yet over in Denver). Each change adds the `confirmed_actions` row the Scala app would (nothing for what it turns down, no actor for edits, deletes and
  draws, as it has none). Nothing writes a Slack column. Activities are rows of the schedule among the sittings, in no room.
- Live locations (`openspaces/where.blood`, `server/openspaces_where.blood`, `client/openspaces_where.blood`; bottom of the Activities screen). Someone taps
  "Share where I am", and only then does the page ask the device, once, for a fresh fix (no background tracking). The place goes to the server in that request and is
  kept only in `Live`'s memory: never in a table, the log, the page's storage, the address or the event the pages keep. It lasts two hours (`OPENSPACES_LOCATION_SECONDS`
  may only shorten that, for tests), moves with "Update my place" without extending the time, and goes when they stop, when the page goes away (the `farewell` op in
  `web/page.js` sends a DELETE as it hides), when the server expires it (checked each second), or when the server restarts. Anyone signed in may look; sharing and
  updating take the same grant as proposing. Pages hear of a change on the stream they already have (`Live`), then ask who is sharing. **Locations live only
  in this server's process memory; a restart or an emergency Scala rollback does not see them.** Showing a place on a map opens OpenStreetMap on the tap.
- Demo guests (`openspaces/chaos.blood`, `server/openspaces_where.blood`; admin-only, bottom of the Activities screen). They are **off by default** and can't start
  at all unless the server is run with `OPENSPACES_CHAOS=on` (production holds a real event's data) and the one switching them on is in `AUTH_ADMIN_EMAILS`;
  anyone else is refused first and isn't told what the server is set to. With it, `keep_demo` makes made-up guests `demo-guest-1` to `demo-guest-12`
  (addresses `@demo.invalid`) try one random thing a second (topics, votes, activities, lightning talks) and one every 3 seconds (hackathon projects), as the Scala
  chaos does. Each thing is `chaos_step` choosing, then the same `Goer.propose`, `vote`, `activity_*`, `project_*` and `talk_take` a person's tap runs, so it takes the same
  lock, turns down what the rules turn down, and writes the Scala app's log shapes. "Remove everything the demo guests made" stops them and deletes their log lines and
  users (which cascades their rows), as Scala's `deleteAllRandomUserRecords`; log lines with no actor (edits and deletes) stay. The schedule-moving chaos mode is here too,
  as Scala's: an admin turns it on through the `set_chaos` MCP tool (`mode: schedule`), only with `OPENSPACES_CHAOS=on`, and `schedule_chaos_now` makes a random move, swap
  or unscheduling every 10 seconds.
- `Page.table_row` and `.TableHead` (`kit/parts.blood`) make a timetable of any width, for a wide screen; a phone gets the same thing as a list.
- Anyone who may take part may move a topic to another room or time, off the schedule, or trade places with another, as in the Scala app
  (`SetRoomSlot`, `SwapTopics`); a topic's page offers it to admins, as the Scala app's "Arrange by hand" does. A move from where the topic no
  longer is, or into a room that's taken, is turned down.
- The scheduler (`openspaces/scheduling.blood`) is the Scala app's `SchedulingService`: every half hour, as "system", under the same lock, each
  move checked as anyone's is. It runs with `OPENSPACES_SCHEDULER=on`, which production sets, and an admin can run it at once (`POST /api/event/schedule`).
  Blood owns the scheduler; Scala's loop was stopped before the handoff ([leaving_Scala.md](leaving_Scala.md)). `openspaces/scala_scheduling_tests.blood` holds what the
  Scala code decided for 30 made-up events, down to the order its maps go in, as compatibility fixtures.

## Highlights

Pieces of this repository that show what Blood does well, one to a screen. Every agent adds to it: AGENTS.md says when and how.
Each is a file in `highlights/posts`. `tools/highlights.mjs`, which `./build.sh` runs, checks that its code is in the file it names at the commit it
names, and stops the build if not. It puts them in `highlights.json`, one of the page's files, so there's no table and they read offline.
`txt/code.blood` colors the code and `kit/reading.blood` fits it to the screen. TRMNL's Fun screen picks a random Saying, Recipe or Blood highlight,
the highlight read from the same `highlights.json` in the page's files.

A highlight can also show in the app it's from, as it happens: the page draws `<i data-shine="its-id" data-n="…">`, its count one
higher each time, and a drop of Blood comes up in the bar for a while, opening that highlight (`web/shine.js`, which the bar runs on
every page). The first time on a device its title comes up above it. Lists' Undo and Vault's Share do it. When it took more than one
thing Blood does well, name them all, apart by spaces (`data-shine="you-can-see-what-changes undo-moves-by-itself"`, as Lists' Undo):
the drop then opens a peek at each, its title and what it's about, with the way to its highlight and to its code on GitHub. The build
stops at an id with no post (`tools/highlights.mjs`).

## Blood Wins

- Blood's and Rattle's GitHub stars on one chart, for anyone, and who leads. `bloodwins/` has the rules: who leads, when the lead changes hands,
  each one's pace over the last day, where they'd meet, and the chart's paths. `server/bloodwins.blood` asks GitHub every ten minutes
  (`stars_every`) and keeps both counts and any change of lead in one transaction, so a pass is told once. Admins who turned on
  notifications are pushed "Blood passed Rattle" (or the other way); `/api/alerts` says it for ten minutes.
- GitHub no longer lists who starred what when, so `migrations/bloodwins/V2` has each one's hourly history up to 2026-12-29 from GH Archive's
  star events (ClickHouse's public copy), scaled to end at GitHub's count.
- Lines of code: every hour (`LINES_EVERY_SECONDS`) code search is asked how many public `.blood` files, and `.rt` files with
  `fn` in them (Rattle's; other tools use `.rt` too), there are in each of 20 bands of size, 7 seconds apart (`LINES_PAUSE_SECONDS`), as
  it allows 10 a minute. `bloodwins/lines.blood` turns each band's bytes into lines at that band's measured bytes to a line, so it's an
  estimate, shown with ≈. It covers default branches, without forks or files over 384 KB, and the language repos themselves (code search
  ignores `-repo:`). The lead in lines is told like the lead in stars. Code search needs `GITHUB_TOKEN`; without it there are no lines.
- `Page.show_drawing` takes a `key`, so a screen can have several drawings; boxes and frames go to the one that's "".
- On a laptop it asks no one unless `GITHUB_URL` names a stand-in, as `e2e/bloodwins.cjs` does.

## Traffic

- The front page is the living highway: up to a million cars in 3D. `HIGHWAY_PLAN.md` says how it works and what's next. The rest of this is the small roads.
- `traffic/` is the Scala version's `TrackLane`, `TrackRoad` and `MOBIL` in plain metres and seconds, with its specs' behaviors as tests. After 30 seconds its
  rings have the same laps as Scala's `traffic_compare_ring_traffic`: 7, 10 and 7 for 8, 16 and 22 cars, as `traffic/traffic_tests.blood` checks.
- A street is a road whose lanes are `open`, with the same drivers, folded into an S to fit a phone (`shape.blood`). Unlike Scala's, its cars never
  overlap: queues start as close as cars would stop, one arriving waits for room, and the speed limit is for everyone on it.
- Roads that cross (`junctions.blood`, `giving_way.blood`) are open lanes too, each along its own path. In Scala they're a graph of sections, with
  routes, merges and lane changes between them; none of its scenes uses those, so they aren't here. Who goes first is also this version's own:
  a car waits for a gap in time, is let in after 12 seconds, or takes its turn at a four-way stop.
- Pinching and dragging are in `web/drawing.js`, so any drawing has them.
- It moves in steps of 0.1 s however often the screen is drawn; a car is drawn as far past its last step as the frame is.
- A frame only redraws the cars. The rest of the screen is drawn again when `Model.road_news` changes.

## App-specific behavior and remaining limitations

- In OpenSpaces: Slack threads (retired; nothing writes a Slack column), locking a topic's time on the page (an admin's MCP `lock_topic_time` does), manual
  lightning-talk assignment (`SetAssignment`) and the Scala schedule's "8 PM Lightning Talks" block. Drawing for the next night is here, from the page's
  "Draw for the next night" and the admin MCP tool `draw_lightning_talks`.
- In Feasts: choosing which ingredients a step uses. A recipe is read from a link only over https, since
  this server's client won't follow plain http.
- In School: a reviewed menu JSON is imported from the command line ([school/IMPORT.md](school/IMPORT.md)); the page adds a menu from a link or a share, read by Claude, as above.
- In CB Buses: telling Claude where you are. Rides can be moved up or down: the ones after take the buses that follow, and the trip stays as it
  is if a ride would have none left (the Scala version keeps that ride's old time instead). Links from the Scala version open: `?plan=` (its
  base64 plan) and `&add=1`, which puts the link's rides after the trip kept here, leaving out any it has. The address is `?trip=` from then on, so
  a reload doesn't add them again. What the Scala version kept on the device (`savedplans:index`, `savedplan:<id>`, `draft:v1`,
  `current:savedplanid`) is brought over once on the first visit (`web/apps/bus/app.js` gathers it, `bus.read_scala_kept` reads it): its saved
  trips go after the ones here (under another name if that's taken by a different trip, `Ski day 2`), its trip in the making shows only if
  there's none here, and the Scala keys are left as they were. Browser storage belongs to an origin, so this finds something only once this app
  is served from where the Scala one was (bus.billdingsoftware.com); on bus.blood.billdingsoftware.com there's nothing there, and it does
  nothing. Trips whose buses are no longer in the timetable are skipped, and so is a link to one. `bus/fixtures/scala_fixtures.sc` makes the
  fixtures in `bus/scala_tests.blood` with the Scala version's own codecs (`scala-cli run`).
  `bus/timetable.blood` holds the timetable in Blood, shaped like the Scala version's `models.scala`; update it for a new season.
- In Move the Butte: a video lined up with its song (`song_offset`, found by the
  Blood video worker) shows where it is in the whole song, the part it's in with buttons to the parts either side, and everyone's spots in step on a
  3D stage; Open formations goes to the editor at that moment. When the song's beat was measured, counts in eights go over the picture
  (`web/counts.js`), drawn whichever way the device last chose, an eight repeats with one tap, and full screen keeps the counts and those buttons.
  Leaders make a piece's formations from groups of dancers or the upload, move, swap, turn and pinch dancers, add and time formations, name dancers,
  spread a grid, and start over; anyone can play the formations on the song's clock, drag along the song, see paths and close passes, and print them.
  The device saves drafts and Undo history before sending changes. See [CHOREOGRAPHY.md](CHOREOGRAPHY.md) for progress and verification.
- In Help: an old PDF whose fonts keep their alphabet only inside themselves may have a few wrong letters in its passages.
- In Sayings: photos aren't kept on the device, and ones chosen with no signal are sent only if the page stays open.
- Signing out covers that app and the sign-in site, not other apps already signed in to. A copied cookie works until it expires, 30 days on.
- Blood calls its own TLS and cryptography pre-alpha and unaudited, and sign-in depends on both.
