# Moving the apps to blood-web

## Resume here

**Active work:** none.

**Status: done (2026-12-31).** Every app's page is its blood-web one, at its `/` (Traffic's scenes at `/next/`, beside the 3D
highway), and the canvas client is gone: `client/`, `web/page.js`, `web/vendor`, the `/old/` pages and the bar's version links.
What follows is the record of how it got there; "canvas page" in it means the page that's gone.

**Authorization (2026-12-30, the user, second message):** "go as far as possible migrating these apps
… All of them." Also: the School comparison (S6) is approved ("good"); asking blood-web upstream is
approved (posted as anomalyco/blood-web#71); and **the L0 recommendations are all accepted**:
same-field edits go to whoever arrives last, and the other page is told; a delete beats an edit or a
check, and the edit is refused with who removed it; check against uncheck goes to whoever arrives last;
and the `list.applied` table and `rev` columns may be added.

**Cutover authorized (2026-12-30, the user):** every app's new page becomes its main app at `/`. The lead switches each app once its
checks, its offline data import and a tested rollback pass, without asking again, and rolls back if production looks wrong. Help's 3D
moves are brought over and Discuss gets offline playback before they switch. The canvas client is removed right after the last app
switches. The tasks are C1–C9 in `BLOOD_WEB_TASKS.md`.

**2026-12-30.** Built at `/next/` beside each canvas page, with "New version" / "Current
version" in the bottom bar: School, Lists, Bloodwins, Santa, Bus, Help, TRMNL, Hali, Sayings, Discuss, Highlights, Lines, OpenSpaces, Feasts, Dance, Traffic's small roads (16 of 17; Physics stays as it is, below). Bus has a
real time wheel, sliding rides and the swipe hint; Lists rows spring and fly to the cart (both on blood-web springs, the
runtime's `blood-motion.js` now in `vendor/blood-web`). Test loop: `node e2e/all.cjs --changed` while working, `node
e2e/all.cjs` (84 runs, ~150 s) before shipping; one run each, with the runner's rerun for flakes.

**Checklist, in order (each: worker in its own worktree, merge, `e2e/all.cjs`, push, deploy, verify, log):**
1. [x] **Highlights at `/next/`**. `apps/highlights/tests/preview.cjs` switches both ways with a selected post,
   changes posts, and reloads offline. The runner already discovered the suite in both browsers.
2. [x] **Feasts** (queues writes offline: use the worker's `queued`, as Sayings; check each write is safe to replay).
3. [x] **Lines, OpenSpaces, Dance** (live updates; Dance has music, a stage and a dozen canvas suites). All three done.
4. [x] **Physics, Traffic**: keep their drawing modules; only the page around them, if at all.
5. [ ] **What's left is in `BLOOD_WEB_TASKS.md`**: small tasks (T1–T10) any agent can take one at a time, and the list the lead keeps.
   Done already: new releases taken by reloading open pages (no Update button), looking again when shown or back online, one shared way for a page's JS to tell its island something (`teller` in `web/blood-web/start.js`, a hidden `v.field` on the island's side), `web/blood-web/bar.css`, push in both
   workers, the sign-out warning (`warnPending`) for Lists, Feasts, Sayings, TRMNL and OpenSpaces, links into another app (`data-app`).
   Every page with a bar now loads `web/blood-web/bar.css` (T12) and keeps only what's its own; Dance and Lines have no shared bar.
   Moving it turned up rules that never applied, because `:is(.actions, #apps)` gave the base rule the id's weight; they were
   taken out, so nothing on screen changed (checked pixel for pixel, every app's preview shots at four widths and under the
   pointer, in both browsers). Whether the canvas page has them is unchecked: OpenSpaces' current tab and main action (purple
   on `--paper`), and Feasts' main action (`--card` on purple).
6. [x] **Polish noted by workers** (all done: Discuss audio is kept whole with `web/files.js` and plays offline): Lists checked rows turn white and "Playful" motion; Bus times flying to the wheel and
   swap shadow; School's main bar button color (`:is()` specificity); Discuss offline audio.
7. [x] **Switching every app and removing the canvas client**: authorized and done (2026-12-31).
8. [x] anomalyco/blood-web#66 is in `dev`, and `vendor/blood-web/runtime.patch` is gone (Upgrade, below). #71 is still to re-check.

**Blockers:** none. Known failure: `dance` always fails (needs Scala data). `at_once`'s "stops when told to" was a browser's unused
connection waiting out the server's 5 s drain; the test closes its pages before timing the stop now (T16).

**Decisions made in this session without the user, to review** (each is reversible, and none changes
what production serves to anyone):
1. The School preview is served by the real server, beside the canvas page, at
   `school.family.<domain>/next/index.html`, so it uses the real sign-in, API and data. It's built
   into a separate `WEB_DIR` (`out/school-preview/dist`); production's `web/dist` doesn't have it.
2. The vendored runtime moved to `vendor/blood-web/` for both apps, and what every blood-web build
   does moved to `tools/blood_web.mjs`. The Highlights pilot's output is byte-identical.
3. `web/sw.js` and `web/install.js` delete only their own caches (`release-*`, `billding-*`), so a
   blood-web app on the same site keeps its own. This one ships to production.
4. `web/menu.js` takes `forget`, run before signing out: School's preview clears its kept lunches.

**School commands** (from the repository root, after `./build.sh`):
- Build: `node apps/school/build.mjs` → `out/school-preview/site` and `out/school-preview/dist`.
  Blood tests: `node apps/school/build.mjs test`.
- Test (a migrated template, as `./local-db.sh billding_blood_school_e2e_template`):
  `PLAYWRIGHT=… DB_FROM=<template> node apps/school/tests/preview.cjs` and `…/menus.cjs`
  (`BROWSER=webkit`, `SHOTS=<dir>`). Each makes and drops its own database copy and server.
- By hand: `WEB_DIR=out/school-preview/dist` with the usual `DATABASE_URL` of a copy
  (`node e2e/copies.cjs make school`), then http://school.family.localhost:8090/next/index.html.
- Clean up: `rm -rf out/school-preview`, and `node e2e/copies.cjs drop <copy>`.

**Highlights pilot commands** (Playwright from `out/browser-tests`):
- Build: `node apps/highlights/build.mjs` → `out/highlights-preview/site`. Blood tests: `node apps/highlights/build.mjs test`.
- Serve: `node apps/highlights/serve.cjs [port]` (127.0.0.1:8791, its own origin and worker scope).
- Test: `PLAYWRIGHT=out/browser-tests/node_modules/playwright node apps/highlights/tests/pilot.cjs`
  (`BROWSER=webkit`, `SHOTS=<dir>`), `…/tests/update.cjs`, `…/tests/current.cjs` (the
  current app on the shared checks), `…/tests/measure.cjs current|pilot` (`NET=4g`).
- Clean up: `rm -rf out/highlights-preview`. Nothing outside `out/` is written; no database is used.
- Runtime patch: drop it when blood-web#66 is in a locked commit (`vendor/blood-web/README.md`).

The goal is to make an ordinary app small enough to understand by reading its rules,
changes, view, server decisions and tests. Preserve offline use and our visual identity.
The first decision after the pilot is whether the savings justify continuing.

### Instructions for each session

1. Read `README.md`, `AGENTS.md`, this file, `FOUNDATION.md` and `DEPLOY.md` from current
   `origin/main`. Check `git log -5 --oneline` and changes since the last recorded baseline.
   Work in a fresh Git worktree. No earlier chat is needed.
2. Check the approval and scope above. A request to review this plan permits review only.
   Record new authorization here, including its limits. If a decision is missing, ask one
   question at a time. Never infer cutover approval from a passing test.
3. Resume the first open task within scope. Check the log, existing branches and current
   code for work already done. If another agent owns it, coordinate before editing.
   Record the task, branch and starting SHA under **Active work**.
4. Use only disposable databases. The browser harness manages its own; for manual work use
   `node e2e/copies.cjs make <purpose>` and `node e2e/copies.cjs port`, then drop the copy
   per `e2e/copies.cjs`. Never use `billding_blood`. Keep secrets and personal data out of
   the public repo, including screenshots and test fixtures.
5. Before handing off, update status, next action and active work above. Check a box only
   when its evidence is recorded. Append a log row even if blocked. Include reproducible
   commands, paths, results and a commit or branch; local scratch files alone cannot serve
   as a handoff. Commit the tracker with the work. Follow `AGENTS.md` for tests, rebase,
   push and release verification. A routine release must keep the existing app serving
   all production traffic throughout the pilot.

## Decisions to carry forward

| Area | Agreed direction |
| --- | --- |
| Browser | Native HTML controls, links, selection, scrolling and responsive CSS. Keep our typography, palette and recognizable interactions. Allow layout changes that improve usability. |
| Rendering | Client-first Blood using blood-web to render the DOM. One independently built WASM module per app. No requirement for SSR or hydration. |
| UI | Thin shared components and design tokens. Use blood-web directly. Extract higher-level patterns when real apps repeat them. Keep specialized drawing where it earns its place. |
| JavaScript | App behavior stays in Blood. Use the framework runtime and the smallest shared adapter for missing browser APIs. Document each exception and how to remove it. |
| Organization | One repository and Blood workspace. Target `apps/<id>/{domain,client,server,public,tests}` and shared packages for UI, sync, storage, auth and shared domain rules. Create only directories with a purpose. Reuse existing packages in place during the pilot. |
| Offline | Every app opens offline after initial use. Retain cached data, local edits and eventual delivery where applicable. Identify operations requiring a network and make their state clear. |
| Data | Read and write locally. A shared layer owns durable pending work, retries, synchronization and deduplication. Apps own typed operations and conflict policy. Reuse domain rules on client and server; the server enforces permissions and validation. |
| Protocol | Share typed Blood requests and responses, including failures. Version the wire format for older offline clients. Use common sync operations where appropriate. Preserve external APIs and MCP contracts. |
| Server | Keep the existing server, Postgres, migrations, sign-in, access checks and deployment. Simplify interfaces incrementally. Adopt upstream helpers only where they remove work. |
| Migration | One complete app at a time, side by side. Compare, review and decide before switching traffic, deleting existing code or starting the next app. |
| Success | Prioritize small, understandable apps. Count complexity moved into shared code, tooling and dependencies. Guard runtime performance, accessibility and behavior. |

## Evidence and constraints

- Repository baseline `63a75e4`: 17 registered apps; `FOUNDATION.md` R1–R18 complete.
  Recheck the current inventory before each milestone. That plan's remaining follow-ups are separate.
- [Upstream snapshot reviewed](https://github.com/anomalyco/blood-web/tree/84b98590412bd3a321cf437b4eb7f6838eec04ff)
  is experimental. The README describes v4 on Blood 0.0.26. The local build used Blood
  0.0.19 at planning time. The SHA is a candidate, not a tested lock. Check the upstream
  `examples/counter`, `examples/todo` and `examples/fullstack-todo` at that revision.
- `build.sh` builds `out/client.wasm`; `client/app.blood` dispatches apps. `tools/site.mjs`
  packages the pages and service workers. Keep `tools/apps.mjs` registration checks intact.
  The pilot is a second implementation of Highlights, with no new public registry entry.
- `tools/highlights.mjs` generates the data from `highlights/posts`. Keep the same ordering,
  IDs, links and JSON. `server/trmnl_gather.blood` also reads `/highlights/highlights.json`.
  Preserve this consumer even if browser delivery changes.

## Milestone H: Highlights, side by side

Scope ends at the comparison and recommendation. Defer new sync infrastructure,
server protocol changes, unrelated refactors, other apps and public routing changes.

- [x] **H1 — Prove toolchain compatibility.** Record `blood --version`, linker, package
  resolution and workspace constraints. Try the pinned upstream counter in an isolated
  checkout/store with a per-command compiler path. Compile the WASM and load it with its
  matching runtime in a browser; prove a click updates the DOM. Verify the existing
  `./build.sh` still works with its original compiler. Record exact commands, SHA, license,
  dependency lock strategy and versions here. If an isolated pilot requires a global
  compiler upgrade or an upstream fork, stop for review. Never switch the machine default.

  **H1 evidence (2026-12-29, M1 Max, macOS 27.2.1, Node 23.7.0, Playwright 1.49.1):**
  - Upstream `anomalyco/blood-web` at `84b98590412bd3a321cf437b4eb7f6838eec04ff` (MIT). Its
    `dev` head `23ab29d` only adds README text: depend on `pkg/web` by Git and copy the
    matching `js/*.min.js` files, since the dependency doesn't include them.
  - **Compilers.** The repo stays on `blood 0.0.19 (#54f5e63e)`; blood-web needs `0.0.26
    (#26b18274)`. `blood toolchain install 0.0.26` put it beside 0.0.19 in
    `~/.blood/toolchains/v0.0.26`; `~/.blood/default` still points at `v0.0.19` and
    `blood --version` still says 0.0.19. The pilot calls `~/.blood/toolchains/v0.0.26/blood`
    by path and pins `toolchain: "0.0.26"` in its own workspace.
  - **Linker.** Only LLD 16.0.5 (Rust's `gcc-ld/wasm-ld`) is installed; Homebrew LLVM 22 has
    no `wasm-ld`. Upstream's `--opt z --lto full` (and `--opt z`) fail: LLD 16 can't read
    LLVM 22 bitcode. `--dev --opt s`, the mode `build.sh` already uses, links: counter is
    144,274 B raw versus upstream's 87,069 B with LTO. `brew install lld` would close the gap.
  - **Workspaces.** A workspace can't reach outside its folder: `../../txt` members are
    refused ("not inside the checkout"), and so are symlinks. The root workspace can't hold
    a 0.0.26 member. So the pilot build copies `txt/` and `highlights/` (source of truth
    unchanged) beside `apps/highlights/client` into a generated workspace under `out/`. Both
    packages check and pass their tests under 0.0.26 without edits.
  - **Packages.** `Dep { name: "web", source: .Git { url: ".../blood-web.git", rev: "84b9859…",
    path: "pkg/web" } }` locks (commit + BLAKE3 hash, plus its `motion` dep) with `blood pkg
    lock`. Runtime JS is vendored from the same commit with SHA-256 sums recorded beside it.
  - **Browser.** `examples/counter` built with
    `BLOOD_WASM_LD=…/gcc-ld/wasm-ld ~/.blood/toolchains/v0.0.26/blood build counter.bw_call
    -o target/counter-dev.wasm --emit cdylib --target wasm32-unknown-unknown --dev --opt s`:
    zero imports, exports `bw_call`. Mounted client-only in an empty `[data-bw-island]` with
    `blood-boot.min.js`, two clicks on Increment show 2, no console errors, in Chromium and
    WebKit. Headless Firefox doesn't launch in this sandbox (a macOS sandbox error), so it
    is untested. `apps/highlights/tests/runtime_smoke.cjs` repeats this check.
  - **Existing build.** `./build.sh` with 0.0.19 passed afterwards (exit 0, 18 s warm).
  - **Open decision: URLs.** At this SHA the runtime gives a client-only island no way to
    learn the address it opened on: `web.Env.path`/`query` exist but are never filled, and
    no route event is sent on mount. Its router sends only `location.pathname`, so
    `?show=<id>` and `?screen=all` never reach Blood, and a link differing only in its query
    is swallowed. `navigator.share` has no command either; that can use a small documented
    adapter (decisions table, JavaScript row). The URL gap needs either a patched runtime
    (an upstream fork, so a stop condition), handwritten routing JS, or changed URLs.
  - **Decided (the user, 2026-12-29): patch the vendored runtime.** Keep it minimal, in
    the vendored `blood-net` only: route events carry path + query, a query-only link or
    `navigate` is a change, and the current address is sent when routing starts. Keep the
    diff against `84b9859` beside the vendored files. Offer it upstream only with approval.
  - **Decided (the user, 2026-12-29): pointer events also carry `pointerType`**, in the
    same patch, so swipe is for touch only and a mouse drag selecting code never changes
    posts. The app decodes it with its own `Wire` type; `pkg/web` itself stays unforked.
- [x] **H2 — Capture current behavior.** Read `client/highlights.blood`,
  `client/highlights_view.blood`, `web/apps/highlights/` and `e2e/highlights.cjs`.
  Run `./build.sh` and `node e2e/highlights.cjs` on the baseline. Record the tested commit,
  dataset and measurements below. Identify selectors tied to the canvas harness. Add
  reusable behavior checks before changing presentation; retain the original tests.

  **H2 evidence (2026-12-29, tested commit `fd5c3f8`, 30 posts, newest
  `2026-12-27-undo-plays-the-move-backwards`):**
  - `./build.sh` passed; `node e2e/highlights.cjs` passed unchanged (21.6 s; screenshots for
    all 30 posts at 390×760, 1180×760 and 1728×960 via `SHOTS=`, kept locally only).
  - Canvas-bound selectors in the original suite: `tree()` reads `#words`, `#trouble`,
    `#actions button` and `#access` labels; `tap()` clicks hidden `#access` buttons or
    `#actions span`; `#actions >> text=…`; swipes are pointer events on `#surface`.
  - `apps/highlights/tests/behavior.cjs` states the promises once, behind a small driver:
    newest first, Next/Back and arrow keys with wraparound, touch swipe, source link at
    its lines, Share passing `/?show=<id>`, the list (`screen=all`), choosing from it,
    browser Back, Escape, deep links, an unknown ID. `apps/highlights/tests/current.cjs`
    runs them against the current app: all 27 checks pass.
  - **Current defect found:** list buttons' accessible names are cut to fit with "…"
    (`The same code, built into the browser's anim…`), so screen readers hear partial
    titles. The current driver matches the first 30 letters, as the original suite does.
  - `apps/highlights/tests/measure.cjs current` (Chromium 131, 390×760, median of 5, the
    16th post `or-else-skip-it`): see the comparison table.
- [x] **H3 — Isolate the preview.** Add an opt-in build for `apps/highlights/` with
  `highlights.wasm`, the pinned runtime and the existing generated JSON. Serve only on a
  separate local origin with independent service worker scope and caches. Keep preview
  artifacts outside production `web/dist`. Record exact build, serve, test and cleanup
  commands here. Verify the preview never loads `client.wasm` and production output
  never references the pilot. A clean checkout must reproduce both builds.

  **H3 evidence (2026-12-29, `948f79a`):** commands under *Resume here*. The preview is
  `out/highlights-preview/site` (11 files kept offline), served by `apps/highlights/serve.cjs`
  on its own port, so its worker and caches never share an origin with the apps. `pilot.cjs`
  checks that every request stays on that origin and none is for `client.wasm` or
  `surface.wasm`. `grep` finds no pilot file in `web/dist`. The theme generator moved from
  `tools/site.mjs` into `tools/theme.mjs` for both builds; `web/dist` stayed byte-identical.
  A detached worktree of the commit rebuilt the preview byte-identical, `sw.js` included,
  since its version is a content hash. `./build.sh`, `node --test tools/apps.test.mjs` (4/4) and
  `node e2e/highlights.cjs` pass. The build copies `txt/`, `highlights/` (without posts)
  and the client into `out/highlights-preview/ws`, because a workspace can't name `../` members.
- [x] **H4 — Implement the reader.** Render one post and the index with semantic headings,
  links, buttons and selectable code. Preserve syntax colors, source links, navigation,
  keyboard and swipe gestures, Share and its fallback, and access to the common app menu.
  Keep `?show=<id>` and `screen=all`, browser history, wraparound and scroll behavior.
  Test missing IDs, empty or malformed data and load failure. Prefer responsive CSS to
  measuring text. Check long code, zoom, focus order, reduced motion and screen reader
  output. Document any changed behavior and any handwritten JS.

  **H4 evidence (`948f79a`):** `apps/highlights/client/{reader,view}.blood` (one `<main>`
  per post, so each starts at its top; `<h1>`, a `<figure>` named by its file, `<nav>`s for
  steps, actions and apps; code as `<pre>` of token spans), `public/reader.css` (code sized
  by its longest line between `--least` and `--largest`, with hanging indents capped at a third,
  words beside code at ≥1000 px unless a line exceeds 64). `pilot.cjs` passes 3/3 runs in
  Chromium and 4/4 in WebKit. It runs all 27 shared checks, then: one heading, figure and nav names
  from the accessibility tree; the Tab order; Enter on Next keeping focus; code copying
  exactly, blank lines included; a mouse drag selecting without turning the page; a short swipe
  and a swipe on the list doing nothing; `aria-current` in the list; Share's copy fallback;
  `[]`, malformed JSON, HTTP 500 and no connection, each with Try again; all 30 posts at
  390 px and at 195 px (200% zoom) with nothing wider than the screen and every post opening
  at its top; no animations. `reader_tests.blood` (6 tests): `Place.of`/`address` round
  trips, the swipe rule, `Press` with and without the patched kind, wraparound, load
  failures and the `Posts` wire.
  - **Changed behavior:** the bottom bar's app menu (`web/bar.js`, which is entangled with
    `page.js` and `/api/apps`) is static "All apps" and "Account" links. There is no Update
    button: a new release takes over on the next visit. Share without a share sheet
    copies the link and says "Link copied", falling back to `prompt`. The list shows whole
    titles and marks the current post. Safari reaches buttons and links with Option-Tab, as everywhere.
  - **Handwritten JS:** `public/adapter.js` (24 lines: worker registration and the
    `data-share` button) and `public/sw.js` (19 lines). blood-web has no command for
    either. The runtime patch is `vendor/blood-web/runtime.patch` (62 lines).
- [x] **H5 — Prove offline use and upgrades.** Cache the shell, runtime chunks, fonts,
  WASM and content together. After an online visit, stop the server, reload a deep link,
  reopen the app and navigate all posts. Test an interrupted update and recovery after
  reconnect. Ensure the previous complete version remains usable. Confirm the original
  app, installation metadata and TRMNL preview still work independently.

  **H5 evidence (`948f79a`):** `sw.js` keeps every file but the install PNGs under one
  content-hashed cache. Nothing is kept unless all of it arrives (`addAll`, and a failed
  install deletes its partial cache, which WebKit otherwise left behind). `pilot.cjs` stops the
  server, then opens a deep link, goes through all 30 posts and round, and opens the list.
  `update.cjs` (Chromium and WebKit) publishes a release whose WASM is missing: the kept
  release still opens whole and stays the only cache. When the WASM returns, the next visit
  installs the new release and the one after shows it. The original app still passes
  `node e2e/highlights.cjs`, including install metadata and the display (TRMNL) checks.
- [x] **H6 — Compare and stop for review.** Run both suites against the same content.
  Include the existing 390×760, 1180×760 and 1728×960 screenshot cases. Verify the
  accessibility tree and keyboard paths without relying on canvas-specific selectors.
  Fill in the table, list regressions, and recommend continue, revise or stop. Keep the
  old implementation intact. Do not start School or change production routing.

  **H6 evidence (`948f79a`):** both builds measured on the same machine, data and
  Chromium 131 (table below). `SHOTS=out/compare/pilot-shots node …/pilot.cjs` and the H2
  set in `out/compare/current-shots` were paired in `out/compare/index.html` (91 pairs,
  kept locally). Fixed during the comparison: a long post opening scrolled past its top
  (centering), laptop words too small, and tablet code too small.
  - **Regressions:** no shared app menu (static links instead); no Update button; a second
    compiler (0.0.26) beside the repo's 0.0.19; a vendored runtime patch; a build that
    copies packages into a generated workspace; no LTO with the installed LLD 16.
  - **Recommendation: continue, with revisions first.** On the same content the pilot is
    a tenth of the cold download, readable in about a fifth of the time on loopback and a
    seventh on 4G, and fixes the truncated accessible names, with selectable code and plain
    CSS layout. Before School: (1) decide moving the whole repository to one Blood
    version; (2) offer the runtime patch upstream, or confirm a lasting fork; (3) give
    blood-web apps the shared menu and theme as a small shared package; (4) install a
    matching `wasm-ld` for LTO builds.

### Comparison record (fill at H2 and H6)

Record both SHAs, toolchains, browser, hardware, network settings and commands. Use
the same device and compression. Measure five cold and five warm runs per build; report
median time from navigation to the visible title and code. Keep measurement scripts
reproducible. Distinguish the shared client download from its incremental cost when cached.

| Measure | Current | Pilot | Evidence / tradeoff |
| --- | --- | --- | --- |
| App-specific source lines and files by language | 189 lines, 4 files: Blood 178 (2), JS 4, JSON 7 | 519 lines, 8 files: Blood 306 (3), CSS 114, HTML 27, JS 43 (2), manifest 29 | The current app is short because layout, text fitting, code drawing, its menu and its accessibility layer are shared canvas code. The pilot writes these itself, in HTML and CSS. |
| Shared code, tooling and total maintained lines | Shared by every app: 45 client Blood files (11,011 lines) in `client.wasm` and 31 `web/*.js` (3,761 lines) | Plus: build 61, serve 29, theme split 21 (`tools/theme.mjs`), runtime patch 62. Vendored upstream runtime 1,285 lines (not maintained here) | None of the shared canvas code can be removed until every app moves. The pilot adds the 0.0.26 toolchain and a generated workspace. |
| Handwritten JS and browser adapters | `web/apps/highlights/app.js` 4 lines on top of the shared `page.js`/`touch.js`/`bar.js` | `adapter.js` 24 (worker registration and Share) and `sw.js` 19 | blood-web runtime counted separately: 3 files, 48,006 B |
| Files touched for the same small view change | Change what the counter says ("9 of 30"): `client/highlights_view.blood` (1). Code block corners: shared `kit` drawing code, used by every app | Counter: `client/view.blood` (1). Code block corners: `public/reader.css` (1) | Styling moves from Blood drawing code to CSS |
| WASM raw/gzip bytes and total network transfer | `client.wasm` (shared by all 17 apps) 4,346,800 / 1,669,229 B. Cold 1,798,221 B in 39 requests; warm 1,972 B (38 of 39 from the worker) | `highlights.wasm` 344,075 / 137,058 B. Cold 157,333 B in 9 requests; warm 0 B (all 9 from the worker) | `measure.cjs`, 390×760, median of 5, Chromium 131, M1 Max. The pilot is built without LTO (`--dev --opt s`). |
| Time to readable content | Loopback: cold 161 ms, warm 147 ms (rerun at `948f79a`: 155 / 145). 4G: cold 2,131 ms, warm 145 ms (rerun: 2,121 / 144) | Loopback: cold 30 ms, warm 33 ms. 4G: cold 296 ms (154,326 B), warm 27 ms | Readable means title and file text on screen. 4G is 9/3 Mb/s with 40 ms each way. |
| Screenshots, keyboard, accessibility, URLs and sharing | 27/27 shared checks. List names truncated with "…". Code is canvas, not selectable | 27/27 shared checks plus the H4 checks. Whole names, real headings and links, selectable code, Tab order, `aria-current` | Layout matches at 390, 1180 and 1728 px. Static menu instead of `bar.js`, and no Update button. |
| Offline reload, update recovery and TRMNL | `node e2e/highlights.cjs` passes (offline and display) | `pilot.cjs` offline: pass. `update.cjs`: pass in Chromium and WebKit | TRMNL reads the same `highlights.json`, which is unchanged |

Require working offline behavior, preserved public contracts and a demonstrably simpler
app. Explain any size, speed or usability regression before recommending adoption.
No percentage target has been agreed. A smaller app that moves equivalent complexity
into custom infrastructure needs another review.

## Revisions before School (approved 2026-12-29)

Ask about each one before starting it, one question at a time.

- [x] **R1 — One Blood version.** Decided: move the repository to 0.0.26 now. The machine
  default stays 0.0.19. `workspace.blood` pins `toolchain: "0.0.26"`, and `~/.blood/bin/blood`
  follows that pin, so `build.sh` and `linux.sh` are unchanged.
  **Evidence so far (branch `blood-0.0.26`):**
  - `blood pkg update` moved the standard packages to the `v0.0.26` tag. `blood rewrite --to 0.0.26
    --from 0.0.19 --apply` renamed `ui.motion` to `motion`. Its other 62 notes were false alarms or
    the changes below.
  - `blood-mcp` moved from `4b13fe6` to `873989a` (its 0.0.26 maintenance). Its package is now
    `mcpx`. `RpcError` and the error codes moved to `jsonrpc`, and `Implementation`,
    `Tool.Annotations` (`*_hint` fields) and `Resource.Template` moved to Blood's `mcp`.
    `mcp.connections` in SQL is a Postgres schema and was left alone.
  - **Real regression found and fixed:** the new `mcpx` refuses `initialize` without an open
    session, and our stateless 2025-11-25 endpoint passes session `""`. Each request now opens
    `""` in its own `Sessions.Memory`, so nothing is kept between requests, as before. Without
    this, every older MCP client would have failed to connect.
  - Declared dependencies that 0.0.26 requires directly: `kit` → `motion`, `client` → `ical`,
    server → `traffic`, `jsonrpc`, `mcp`. `feeds.blood` handles the new `PrivateAddress` error.
  - The canvas host (`web/vendor`) is 0.0.26's `pkg/ui/web/js` plus our `billding` lines,
    merged three ways. One conflict in `render.js` was resolved to keep `plain`. `ui.wgsl`
    is 0.0.26's `shaders.wgsl.inc`.
  - `linux.sh` drops `-ldl`, `-lpthread` and `-lrt`, which 0.0.26 adds. The image's glibc
    2.43 `libc.so.6` provides them. Both Linux binaries start in `billding-software:latest`.
  - `blood check` ok; `blood test` 673/673; `./build.sh` ok (`client.wasm` 4,346,800 →
    3,656,186 B raw). `node e2e/all.cjs` on a freshly migrated database (`./local-db.sh
    <name>`, then `DB=<name>`): only `dance` fails ("reads what the Scala app saved" needs data
    a fresh database lacks), and it fails the same way at `4a47c2c` on 0.0.19. The local
    `billding_blood` lacks the `mcp`, `bloodwins` and `distributed_discussion` schemas and has
    no migration history, so suites copied from it fail on both versions.
  - The pilot client is now a member of the root workspace (`apps/highlights/client`), so
    `build.mjs` no longer copies `txt/` and `highlights/` into `out/` or keeps its own lock.
    The root `package.lock` holds blood-web; `blood pkg lock` adds it, but `pkg update`
    trips over another cached package's `package.blood`. `blood test` now includes the pilot's tests (679).
  - Shipped `2278cc3` as release v235: `__health` ok, and production serves the 0.0.26
    `render.js` and `surface.wasm` (3,656,186 B). Highlights draws in Chromium with no console errors,
    and MCP answers an unauthenticated `initialize` with 401 as before.
- [x] **R2 — The runtime patch:** offer it upstream, or keep a lasting fork. Decided: open an upstream
  PR and keep the vendored patch until a release includes it. Opened
  [anomalyco/blood-web#66](https://github.com/anomalyco/blood-web/pull/66) from `swoogles/blood-web`
  against `dev` (`fe2e553`), commit `5a2050c`. It contains:
  - The same routing as our patch.
  - `web.PointerEv.kind` (`PointerKind`, decoding the shorter payload too).
  - The `Route` doc, and `examples/fullstack-todo`'s `Filter.parse` ignoring the query, with a test.
  - A JS test group that fails on `dev`.
  - Bundles rebuilt with Bun 1.5.0, as CI uses; Bun 1.3.5 fails `build-js.mjs` on clean `dev`.
  `blood test` 75/75 and the JS suites pass. LTO example builds weren't run (LLD 16). No CI ran yet,
  likely waiting on a maintainer for a first-time contributor. When it merges, follow
  `apps/highlights/vendor/blood-web/README.md` to drop the patch.
- [x] **R3 — A shared menu and theme for blood-web apps.** Decided: share the existing menu JS
  instead of rewriting it in Blood. The theme was already shared (`tools/theme.mjs` → `theme.css`).
  - The menu is now its own pieces:
    - `web/menu.js` starts `bar.js` with defaults for storage, install and signing in and out.
    - `web/menu.css` holds the `#account`, `#offer` and `#install` rules, moved from `bar.css` and `page.css`.
    - `web/parts/account.html` (the button) and `menu.html` (the popover and offer).
    - `tools/parts.mjs` fills parts within parts, for `site.mjs` and the pilot alike.
  - Canvas pages call `menu()` with their own `saved`, `leave` and display panel. `web/dist` changed only
    by the new link, `menu.css`, `menu.js`, the moved rules and the workers' versions.
  - The pilot includes the same parts and files. Its adapter calls `menu('highlights', 'Highlights')`,
    and `serve.cjs` answers `/api/apps` with the server's signed-out shape. `pilot.cjs` opens Account,
    finds Sign in and All apps, and closes it with Escape (Chromium and WebKit). Offline, the menu logs
    that it couldn't reach `/api/apps`, as canvas pages do.
  - `e2e/all.cjs` on a fresh database: `dance` fails as before, and `highway` fails under load
    but passes alone (it failed the same way on the 0.0.19 base). This closes H4's "static menu" difference.
- [x] **R4 — A `wasm-ld` that matches, for LTO builds.** Decided: install, measure, and switch each
  module only if every suite passes.
  - `brew install lld` installed LLD 23.1.8 (`/opt/homebrew/opt/lld/bin/wasm-ld`), and as a dependency
    upgraded Homebrew `llvm` from 22.1.2 to 23.1.8. `wasm-ld` is now on the PATH. `build.sh` and
    `build.mjs` name the Homebrew path; Rust's LLD 16 isn't used any more.
  - Sizes, raw / gzip -9, in bytes:
    | Module | Before | `--release --opt z --lto full` | `--release --opt 3 --lto full` |
    | --- | --- | --- | --- |
    | `client.wasm` (served as `surface.wasm`) | 3,654,232 / 1,425,107 (`--dev --opt s`) | 2,718,424 / 1,067,866 | |
    | `highlights.wasm` (pilot) | 344,075 / 137,841 | 221,051 / 89,768 | |
    | `physics.wasm` | 31,620 / 14,058 (`--dev --opt 3`) | 19,311 / 8,941 | 25,717 / 10,614 |
    | `reel.wasm` | 14,634 / 7,303 | 9,902 / 5,241 | 13,111 / 5,741 |
    | `highway.wasm` | 36,687 / 14,539 | 26,890 / 11,147 | 34,230 / 13,553 |
  - Switched: `client.wasm` and the pilot, to `--release --opt z --lto full`. Physics, reel and highway
    are unchanged, because no benchmark compares their loop speed (`physics_bench.cjs` checks the UI only).
  - Checks: `e2e/all.cjs` on a fresh database and the pilot suites (Chromium and WebKit) pass, except
    known failures that are the same with the old build: `dance` (Scala data), and `at_once`, which is
    flaky with either build. With `BROWSER=webkit`, `highlights` and `sayings` pass; `lists`
    ("she is on", shortcut refused) and `feasts` ("a failed delete…") fail the same way with the old build.

## Milestone S: School, side by side (approved 2026-12-30)

Scope ends at the comparison. The canvas School keeps serving everyone at `/`; nothing routes to the preview.

- [x] **S1 — Baseline.** `cba840c`, Blood 0.0.26, `./build.sh` passes. `client/school.blood` (196 lines),
  `server/school.blood` (59), `school/` (lunch 93, read 86, import 113), `web/apps/school/app.js` (4).
  On a freshly migrated template: `node e2e/school.cjs` all good (1.8 s), `node e2e/school_read.cjs`
  all good (2.9 s). What it promises: lunches from yesterday on, a week at a time, days off joined, today
  at a glance, allergens on request, the next missing month, the daily note, the school's PDFs, offline
  reading of the last lunches (`school.kept.lunch` in `localStorage`, cleared on sign-out), adding a
  menu by link or Android share (read once, address cleaned), and refusals in the server's words.
- [x] **S2 — Where it runs.** Decision 1 under *Resume here*: same host, `/next/`, from a preview
  `WEB_DIR`, so signing in, `/api/lunch`, `/api/menus` and `/menus/{month}/pdf` are the real ones with no
  server change. Its worker's scope is `/next/`; `web/sw.js` only answers for its own files, and now
  only deletes its own caches (decision 3).
- [x] **S3 — Typed reads and the view.** `apps/school/client/school.blood` (state and changes) and
  `view.blood` (semantic HTML: `<h1>`, a `<section>` and `<h2>` per week, an `<article>` per day, a
  `<form>` with a labelled field). Reads decode the server's own `school.Lunch` and `school.MenuRead`;
  the import sends `school.MenuLink`. They're kept in state as that JSON (`Menus`, `Done`), since the
  shared types don't know blood-web. Today's date comes from the page (`Opened`, schema 1, written by
  `adapter.js`), as blood-web leaves `Env.now_ms` unfilled.
- [x] **S4 — Signed in, offline, signing out, imports.** `school_tests.blood` (8 tests) states the rules.
  `apps/school/tests/preview.cjs` and `menus.cjs` pass in Chromium and WebKit (twice each):
  - Signed out: the page says so, and Sign in returns to `/next/index.html`; `/api/lunch` is 401.
  - The same lunches and words as `e2e/school.cjs`: today, the days off joined once, the missing month,
    allergens shown and hidden, each month's PDF.
  - The shared menu (Account → Sign out, All apps).
  - Offline: `sw.js` keeps the last good `/api/lunch` in `school-next-data`; `/api/lunch?kept` answers from
    it alone, so the page shows it at once. With the server stopped, a reload shows the lunches and "No
    connection"; back online, they're fresh. With no connection the worker answers 504 (a failed
    `respondWith` is a page error in Safari).
  - Isolation: someone not let in is sent to ask, as on every page (`web/bar.js`), and `/api/lunch` is
    403 for them. A 401 or 403 makes the worker forget what it kept.
  - Signing out forgets the kept lunches (`menu`'s `forget`) and the canvas page's `school.kept.*`; then,
    offline, the page has nothing to show ("No connection, and the menu isn't on this device yet").
  - Imports: reading shows a progress bar and disables Add; the result, warnings and the PDF to check;
    the server's refusal; text with no link caught before asking. A reply lost after the server saved
    (Chromium only: Playwright's WebKit can't intercept a page its worker controls) says to try again,
    and trying again saves over the month: one menu, the same days. With the server stopped it says the
    connection dropped, and nothing is sent later. A share is read once and the address cleaned; one
    without a link says so; one made before signing in rides through sign-in (`return` keeps
    `?url=`) and is read once after. The manifest takes shares at `/next/index.html`.
  - Unchanged: `e2e/all.cjs` (only `dance`, which needs Scala data), the Highlights pilot and update
    suites in both browsers, `blood test` 687/687, `node --test tools/apps.test.mjs`.
  - **Changed behavior:** a shared link made while signed out survives signing in (the canvas page
    loses it). The open page looks again every ten minutes; the canvas page also looks when it's shown
    again, which blood-web has no event for. "Today" is fixed when the page opens. Not let in shows the
    ask page, as before.
  - **Handwritten JS:** `adapter.js` (15 lines: today's date, the shared menu with `forget`, the worker)
    and `sw.js` (33 lines, of which 12 keep the lunches).
- [x] **S5 — Measure.** `apps/school/tests/measure.cjs current|preview` (`NET=4g`): both on one server
  (the preview `WEB_DIR`), the same 15 school days, signed in as an admin, Chromium 131, 390×760, M1
  Max, median of 5. Readable means today's lunch and "Today" on screen. The table below has the numbers.
- [x] **S6 — Compare and stop for review.** `node apps/school/tests/shots.cjs out/compare/school` pairs
  the canvas page's lunches at 390, 1180 and 1728 px with the preview's, plus the preview's allergens and
  form (`out/compare/school/index.html`, kept locally). Fixed during the comparison, to look like the
  canvas page: today a white card with large dishes in School's color, notes and days off as plain words,
  week headings in ink, Allergens/Hide at the right of the card's last line. Also fixed in the shared
  `web/menu.css`: `#offer[hidden]` showed an empty Install bar on blood-web pages (Highlights too);
  canvas pages hid it through `page.css`.

  | Measure | Canvas School | blood-web School | Evidence / tradeoff |
  | --- | --- | --- | --- |
  | App-specific source lines and files | 208 lines, 3 files: Blood 196, JS 4, JSON 8 | 535 lines, 7 files: Blood 349 (2), CSS 87, HTML 30, JS 48 (2), manifest 21; plus tests 123 Blood, 281 JS | As with Highlights: layout, cards, the form and the stage screens are shared canvas code (`kit`) for the canvas page, and the app's own HTML and CSS here. The rules (`school/`) are shared by both and the server. |
  | Shared code added | — | `tools/blood_web.mjs` 49 (Highlights' build fell from 51 to 23 lines); `web/menu.js` +5 (`forget`), `web/sw.js` and `install.js` +3 (own caches), `menu.css` +1 | No server change. |
  | Handwritten JS | `web/apps/school/app.js` 4 on the shared `page.js` | `adapter.js` 15, `sw.js` 33 | Today's date, the menu's `forget` and the worker; the worker keeps the lunches. |
  | WASM raw / gzip | `surface.wasm` (all 17 apps) 2,718,424 / 1,067,835 B | `school.wasm` 288,093 / 114,536 B | Both `--release --opt z --lto full`. |
  | Cold visit, loopback | 143 ms, 1,198,853 B, 43 requests | 36 ms, 147,101 B, 16 requests | |
  | Cold visit, 4G | 1,637 ms | 369 ms | 9/3 Mb/s, 40 ms each way |
  | Warm visit | 137 ms (4G 138), 5,672 B, 39 of 43 from the worker | 34 ms (4G 36), 2,967 B, 15 of 16 from the worker | The one request left is `/api/lunch`, shown after the kept copy |
  | Behavior | `e2e/school.cjs`, `e2e/school_read.cjs` | Their promises in `preview.cjs` and `menus.cjs`, plus signing out, isolation, offline, a lost reply | Chromium and WebKit |

  - **Regressions:** no Update button: a new release takes over on the next visit, as in Highlights.
    No look when the page is shown again (blood-web has no visibility event); it looks every ten
    minutes. "Today" is fixed when the page opens (blood-web leaves `Env.now_ms` unfilled). On a wide
    screen the bar spans the window, where the canvas bar is
    centered. The two Schools keep their offline lunches apart (`school-next-data` and
    `school.kept.lunch`), so the first offline visit after switching has nothing until one online visit.
  - **Better:** a quarter of the time to readable lunches, an eighth of the cold download, real
    headings, articles, buttons and a labelled field, selectable text, a link shared while signed out
    survives signing in, and the not-let-in case is handled by the same menu as every page.
  - **Recommendation: continue.** Before Lists, two revisions: (1) the worker and adapter now repeat
    across two apps (release caching, registration, the menu): give blood-web apps one shared worker
    with a hook for an app's own kept reads, and a shared adapter; (2) ask blood-web upstream for a
    visibility event and a filled `Env.now_ms` (needs approval to post).
  - **Revision 1, done (2026-12-30, under "keep going"):** `web/blood-web/sw.js` (33 lines) is the one
    worker: a release kept whole, and an app's `kept` API paths (School: `/api/lunch`). `web/blood-web/start.js`
    (17) starts the menu with `forget` and registers the worker, and writes island props. `tools/blood_web.mjs`
    copies both and fills in the worker's `NAME` and `KEPT`. Each app's own JS is now its `adapter.js`:
    School 8 lines (today's date), Highlights 26 (Share). `web/` subfolders aren't copied to `web/dist`,
    so production is unchanged. School's and Highlights' suites pass in Chromium and WebKit.

## Milestone L: Lists — L0, the sync specification (2026-12-30; no code until the user answers)

**How it syncs today** (mapped from the code at `8941faa`; references are to that commit):
- Writes are plain REST calls (`server/list.blood:29-50`, bodies in `list/api.blood`), queued by
  `web/outbox.js` in `localStorage["list.outbox"]`. The queue sends one at a time, in order, from one
  tab (`navigator.locks`). It backs off 1 s → 30 s and retries 0, 5xx, 401, 408 and 429. Any other
  answer of 300 or more is final: the write is dropped, and the page says why and loads again.
- Ids are made on the page (`${seed}-${n}`, a UUID seed per load). There's no op id on the wire.
- Replays are harmless for add, new list, trip, Done, remove, check and skip-aisle (each finds its
  row). They're applied again for rename, kind, archive, edit, aisle and check/uncheck. `uncheck-all`
  carries no ids, so a late replay unchecks other people's checks.
- There are no revisions. Every conflict is last write wins, by arrival. `X-Made-At` is sent but
  Lists never reads it. Edits to a deleted item are a final 404. Edits to a piece that joined
  another's item are redirected for check and aisle, and 404 for edit and remove.
- The page draws its own changes at once and ignores server copies until its last write is answered.
  Then that answer, the whole list, replaces the screen. Others' changes arrive by SSE, with a
  3-second print check on the server.
- Undo sends an inverse request (one Undo, or up to 20 checks). Rename, edit, note, kind and aisle
  have none.
- There's no wire version. An old page's queued writes are replayed as they are after a release, and
  a body the server no longer reads is dropped as a 400.
- Not tested today: two devices editing one field, check against uncheck across devices, edits after a
  delete elsewhere, a late `uncheck-all`, a create replayed with another name, the 401 stall, 408/429,
  a timed-out write that was applied, a full `localStorage`, pending writes across a release, an old
  body shape.

**Proposed** (for the user to accept, change or refuse):
1. **Operation ids.** Every write carries `op` (page-made, as item ids are) and `v` (wire version,
   starting at 2; today's bodies are version 1). The server records `(op, owner, answer)` in a new
   `list.applied` table, in the same transaction as the change, and answers a repeat with what it said
   the first time. That makes every write idempotent, including rename, edit and toggles. It's a
   migration, so it needs approval.
2. **Revisions.** `list.items.rev` and `list.lists.rev` (bigint, +1 on each change). An edit carries
   the `rev` it was made against. What the server does with a stale one is question 1 below.
3. **Durable storage and acknowledgement.** Keep `web/outbox.js`'s queue, with the same order, one
   sender and backoff. A write is acknowledged only by an answer naming its `op`. The rest is as
   today. Move it to IndexedDB only if `localStorage`'s limit is ever hit (it's logged today).
4. **`uncheck-all` carries the ids it saw**, as `check-all` already does, so a late one touches only those.
5. **Compatible upgrades.** The server keeps reading version 1 bodies for as long as an old page could
   hold them (proposed: 60 days after the last release that sent them). A page doesn't take a release
   while it has pending writes (already true). Versions are tested by replaying stored v1 queues
   against the new server.
6. **The blood-web Lists** goes at `list.family.<domain>/next/` from a preview `WEB_DIR`, as School
   does, sharing the server and data. Its queue is its own (`list-next.outbox`), so the two pages
   never send each other's writes.

**Questions for the user, one at a time** (each recommendation is what I'd do without an answer;
nothing is built on it until it's answered):
1. Two people change the same field of one item (name, note or section) at about the same time.
   Recommended: **last to arrive wins, as now**, but the page that lost is told ("Ana renamed this to
   …"). Alternatives: refuse the stale edit and ask; or the latest by when it was made (`X-Made-At`), which
   lets a phone that was offline for a day overwrite newer edits.
2. One person deletes an item while another edits or checks it. Recommended: **the delete wins, and
   the edit is refused with "Ana removed this"** (today it's a silent 404). Alternative: the edit brings
   it back.
3. One person checks and another unchecks the same item. Recommended: **last to arrive wins, as now**.
   Alternative: checked always wins.
4. May the server get the new `list.applied` table and `rev` columns (a migration on the shared
   database)? Recommended: **yes**. Without them, toggles and edits can't be made idempotent.

**L1, the server half (done 2026-12-30, approved as the L0 recommendations):**
- `migrations/list/V8__sync.sql`: `list.applied (owner, op, memo, at)`, kept 60 days; `rev` on items and lists,
  counted up by a trigger; `edited_by` and `deleted_by` on items.
- A write may carry `X-Op` (a page id). `once` in `server/list.blood` records it in the same transaction as the
  change; sent again, the change isn't redone and the first answer's extras (Done's trip and count, Uncheck all's
  ids) are given again. A refused change isn't recorded, so the same op can succeed later.
- `Db.One` transactions nest: an inner `all_or_nothing` joins the outer one, and if the inner part fails, the
  whole transaction rolls back (`server/db.blood`).
- A removal beats an edit or a tick: 409, "Ana removed that." (or "That was put away with the shopping.").
  The last edit to arrive is kept; rows carry `rev` and `editedBy` for a page to say who changed something.
- `uncheck-all` with `{ids}` unticks only those. A body-less one from an older page still unticks everything.
- The canvas page now benefits too: `web/outbox.js` sends each write's id as `X-Op` (only if it's a valid page
  id; its fallback id no longer has a dot), and its Uncheck all sends the ids it showed.
- Evidence: `e2e/lists_sync.cjs` (15 checks). `blood test` 687/687. `e2e/all.cjs`: all pass but `dance`
  (known); the MCP suites need `MCP_CLIENT`. `at_once`'s "stops when told to" sometimes takes ~5 s, with the
  old `db.blood` too (measured 5,058 and 5,043 ms before the change, 43 and 52 ms after): a pre-existing flake.
- Next, L2: the blood-web Lists page at `/next/`, with its own queue.

**L2's queue (done 2026-12-30; a decision made without the user, reversible):** a blood-web page can only
reach the device through fetch, so the shared worker (`web/blood-web/sw.js`) holds offline writes. It does
what `web/outbox.js` does for canvas pages:
- **Which writes:** an app's `queued` paths (`next({ queued })`). Only writes with `X-Op` are queued; others pass straight through.
- **Where they wait:** IndexedDB `<app>-next-outbox`, sent one at a time in order. Retries back off from 1 s to
  30 s, and every page request also prompts a send.
- **What the page gets back:** an answer that comes at once is passed on as it is. Otherwise it gets `202`
  with `x-queued: <n>`.
- **What's waiting:** `GET <queued path>?queued` gives `{waiting, signedOut, refused}`. Each refusal is reported once.
- **The page's own view:** `PUT <kept path>?keep` stores the view the page drew, pending changes included,
  for `?kept` to give back (as `list.kept.*` does on the canvas page).
- **Signing out:** deletes the queue along with the kept data (`start.js`).

Checked with a scratch page on the Lists host, in Chromium and WebKit: a write answered at once; three written
with the server stopped get `202`, `x-queued` 1–3; after a reload with the server back they're sent in order;
the one refused (404) is reported once; each is recorded once in `list.applied`; a kept view comes back. Note: a
`WEB_DIR` copy edited by hand needs its `.gz` remade, or the server serves the old file.

**Previews in production (approved 2026-12-30: "all of the previews should go on the live site as they are available,
and there should be easily clicked links between the current and the preview version. We don't need to hide this"):**
- `./build.sh` runs `tools/previews.mjs`, which builds every `apps/<app>` into `web/dist/<folder>/next`
  (`BLOOD_WEB_INTO`). `PREVIEWS=0 ./build.sh` leaves them out for a quicker build.
- `web/bar.js` puts a link in the bottom bar: "New version" on a canvas page whose app has one (`NEXT`, which
  `tools/site.mjs` fills in), and "Current version" on every `/next/` page. Both keep what's after the `?`.
  Tested by `e2e/versions.cjs` in Chromium and WebKit until Dance was switched and no app had both links left; it is retired.
- Highlights keeps a standalone build for its pilot and update tests. `node apps/highlights/build.mjs next`
  makes its preview for local testing; the production build uses `BLOOD_WEB_INTO` like the others.

**A faster test loop (approved 2026-12-30, options 1–3):** `e2e/all.cjs` also runs every blood-web suite
(`apps/<app>/tests`, but screenshots and measurements) in Chromium and WebKit, eight at a time; `--changed` runs only what
`e2e/affected.cjs` says a change can break; a failure runs once more alone and is "flaky" if it passes. Measured on this
M1 Max (10 cores), all 84 runs: 244 s at 5 at a time, 150 s at 8, 133 s at 10. Before, the previews ran one after another
for well over ten minutes, on top of the canvas run. A change inside one app: Bus 2 runs in 22 s; a Lists server change
12 in 44 s; documentation, none. Workers no longer need to run suites twice: once, with the rerun, is the rule.

## Migrating every app (approved 2026-12-30)

**The recipe** (School is the worked example; each app is done in its own worktree and branch,
`blood-web-<app>`, from `origin/main`):
1. Read the canvas app: `client/<app>*.blood`, `server/<app>*.blood`, its rules package (`<app>/`),
   `web/apps/<app>/` (`app.js` has its `begin` options: accent, theme, keys) and `e2e/<app>*.cjs`. List
   what it promises.
2. `apps/<app>/client/`: `package.blood` (blood-web at the locked rev, the rules package, `txt`), the
   state and changes, `view.blood`, and `<app>_tests.blood`. Add it to `workspace.blood`'s members.
   Decode the server's own JSON types; keep them in state through a JSON-carrying `web.Wire` wrapper, as
   School's `Menus` does. Links that leave the page get `data-native`.
3. `apps/<app>/public/`: `index.html` (as School's: island, menu parts, `adapter.js` before
   `blood-boot.js`, the app's `data-accent`/`data-theme`), `<app>.css` (colors only as `theme.css`
   variables), `adapter.js` (`start()` from `web/blood-web/start.js`, plus only what blood-web can't
   do), `app.webmanifest` (scope `/next/`).
4. `apps/<app>/build.mjs`: `next({ app, web, name, css, kept })`. Reads to keep offline go in `kept`
   and are read first with `?kept`, as School's `/api/lunch`.
5. `apps/<app>/tests/preview.cjs` on `e2e/harness.cjs` and `e2e/next.cjs`: the canvas suite's promises,
   plus offline, signing out and who may see it. Run it in Chromium and WebKit, on a migrated template
   (`./local-db.sh <name>`, `DB_FROM=<name>`).
6. No server change without the lead. An app that queues writes offline (Lists, Sayings, Feasts) waits
   for the shared outbox from Lists L1.
7. A section for the app below, with its evidence, changed behavior, regressions and handwritten JS.

| App | State | Branch / commit | Notes |
| --- | --- | --- | --- |
| Highlights | done | `web-highlights-next` | H1–H6 pilot and `/next/` share the reader; separate manifests, worker scopes and caches |
| School | done | `main` | S1–S6 |
| Lists | done (L2) | `main` | see "### Lists (L2)" |
| Sayings | done | `main` | see "### Sayings" |
| Feasts | done | `main` | queued saves and Groceries needs, both replay-safe; see "### Feasts" |
| Bloodwins | done | `main` | charts as SVG markup; see "### Bloodwins" |
| Santa | done | `main` | dialogs as in-page forms; see "### Santa" |
| Bus | done | `main` | trips in the canvas keys via `adapter.js` (68 lines); see "### Bus" |
| Help | done | `main` | the 3D moves through the canvas page's `depths.js`; see "### Help" |
| TRMNL | done | `main` | most changes queue offline on the shared worker; see "### TRMNL" |
| Hali | done | `main` | films through the canvas player; push via the canvas worker's handler; see "### Hali" |
| Discuss | done | `main` | see "### Discuss" |
| Lines | done | `main` | see "### Lines" |
| Dance | done, switched | `main` | the canvas client's Dance controller in blood-web state; see "### Dance" |
| OpenSpaces | done | `main` | see "### OpenSpaces" |
| Traffic | done, the only scenes page | `main` | the road as SVG, dials as sliders; the 3D highway stays the front page at `/`; see "### Traffic" |
| Vault | done, switched | `vault-next` | passkeys, uploads, viewers and share sheet through the canvas page's modules; see "### Vault" |
| Physics | stays as it is | — | never drawn by the canvas module: its page is HTML around its own WASM; see "### Traffic" |

### Switching an app (C2)

Done for every app, and then made the only way: `tools/main_page.mjs` (which replaced `tools/switched.mjs` and its `SWITCHED` list)
puts each app's page at `/` as the build's output, with its worker at `/sw.js` (the canvas worker's address, so a device that still has
that one is moved on); its files stay in `/next/`; `/next/` and `/next/index.html` land on `/` with the same query; a device with the
old `/next/` worker gets a stand-in there that sends its pages to `/` and still shows notifications. Traffic is the exception: its `/` is
the 3D highway, and its scenes page stays at `/next/`. There is no `/old/` and nothing to roll back to but an earlier release.
`moved()` in `e2e/next.cjs` checks the addresses in each app's suite. The new page's worker still deletes the canvas page's releases
(`release-*`, `billding-*`) and reads what it kept in `localStorage` (C3–C7), for devices that haven't opened the app since.

### Dance

Branch `web-next-dance` from `f66a6c0`. **Switched** (2026-12-31): the main app at `/`, the canvas page at `/old/`. No server change.

- **Its own code** (2026-12-31, branch `dance-own`). `dance_ui` holds Dance state, events and rows; `apps/dance/client` carries
  only rehearsal and page data through the island. The few pieces of `kit` it used are in `dance_ui` now: `page.blood` (the
  requests the page carries out and what it hears back), `rows.blood` (rows as plain text: the browser wraps), `sync.blood`,
  `sound.blood`, `film.blood` and `touch.blood` (picking dancers, the trackpad's travel and two-finger turns). `kit/` is gone, and
  with it the canvas `ui` package; the palette is in `tools/theme.mjs`. The stage, 3D stage, draft recovery and forms are
  `apps/dance/public` (`app.js`, `stage.js`, `stage3d.js`, `stage.css`, `drafts.js`, `form.js`, `filmstrip.js`, `trackpad.js`),
  talking to the island through `adapter.js` (`begin`/`tell`/`soundNow`); film, sound, tempo, counts, files, photos and `view3d.js`
  are still copied from `web/`, which other apps share.
- **Offline.** No worker reads are kept: the page keeps device copies, `outbox.js` and IndexedDB drafts, and a worker caching
  `/api/dance` would also catch ranged video and private stage data. Edits wait in `outbox.js`.
- **Tests.** `dance_tests.blood` (3) and `tests/preview.cjs` in Chromium and WebKit: public schedule and private rehearsals, the
  countdown, follows and local to-dos carried into signing in, ticking a leader's to-do independently of a personal one,
  admin and leader controls and live updates between devices, the
  stage opening on its first formation, a formation saved and undone on the server, cue editing for leaders only, a cue playing a
  generated silent song, the offline player, an offline edit surviving a reload and delivered on reconnect, and signing out
  clearing the private copy. `tests/carried.cjs` keeps a short set of the retired canvas suites' promises (`dance*`, `stage*`;
  the owner chose speed over all ~300 checks): the song fetched in pieces with its cues and a leader's counts, a loop in the shared
  film player (Loop from here, To here, Clear), a crew link letting someone in to one piece unsigned, the schedule with Google among
  the calendars and a public feed, and the stage opening. `e2e/positions.cjs` and `e2e/dance_making.cjs` stay.
- **Restored coverage** (2026-12-31), each a few checks from a retired suite, through the page at `/`: `music.cjs` (a cue playing
  from its lead-in, a new version fetched once and kept, playing with the server gone, signing out leaving no song), `music_lead.cjs`
  (marking a cue, the lead-in, the second song of a medley moving alone, sending a song through the adapter with its tempo measured,
  dancers refused), `film.cjs` (a leader's video sent though cut off once, a missing video said, ½× speed, a part shared and opened
  from the link, playing from the device offline where it was left), `film_medley.cjs` (where in the song a video is, the stage in
  step, counts restarting with the next song, a leader moving one song's 1), `stage_edit.cjs` (a section from the one before, undone
  and redone; a pad drag saved once; offline moves kept through a reload and sent on reconnecting; another leader's change stopping
  the draft, which is kept), `stage_dancer.cjs` (close passes, paths, which one you are remembered, printing, playing and stopping on
  the formation danced then), `stage_names.cjs` (names saved and shown, spreading into a grid and back, a names conflict), `stage_3d.cjs`
  (mirror and nudging the way it looks, the coach's call, 3D with WebGL, seats, a tap picking, staying 3D until Flat stage) and
  `google.cjs` (Subscribe with Google going to Google's consent for the dancer's feed from this site, and the admin's setup).
  Nothing the canvas suites promised was missing from the page.
- **Music, video, stage and 3D coverage** (2026-12-31, branch `dance-tests-2`), through the page at `/` in Chromium and WebKit:
  `music_cues.cjs` (a cue renamed, kept when left empty, and removed; the counts readout while moving through the song),
  `videos_edit.cjs` (a video's title saved, moved up past the one above, removing asked first; a dancer has no Edit),
  `film_counts.cjs` (count styles, a corner and none, kept on the device; hops between the song's parts; Repeat this 8 and Add
  the next 8; full screen with the counts, parts and repeating over the picture; following a dancer, flat and in 3D; opening the
  editor at the formation danced then), `stage_more.cjs` (Swap; a two-finger turn and pinch on the pad; Copy next; a formation's
  timing, the next moving with it; removing one, asked first, and Undo) and `stage_3d_more.cjs` (My view asking who you are, then
  standing there; ribbons drawn and taken away; a silent clip recorded and handed on to share). Two bugs found and fixed: with the
  counts in a bottom corner of a phone-sized picture they rose over the Full screen button (`web/film.js`), and a clip of a piece
  with no song came out empty in Safari, whose recorder writes nothing with a silent sound track (`stage.js`).
  **Still untested in a browser:** the stage's pad pivot settings and phone sizes; 3D's Director; leaders and crew links beyond
  `carried.cjs`. The Google round itself is `server/dance_google_tests.blood`.
- **Size.** `node apps/dance/build.mjs` produced `dance.wasm` of 935,168 B (369,277 `gzip -9`) before the split
  and 822,890 B (327,839) after, measured in `out/dance-preview/site`. Without `kit` (`dance-own`): 826,004 B (327,871), against
  850,480 B (336,382) for `main` built the same way that day.

### Traffic

Branch `web-next-pt` from `0da4a5c`. Served at `traffic.<domain>/next/index.html`. The living highway (`highway.js`, its own module)
stays the front page at `/`; what moved is the small roads, which the canvas page draws with the Blood module at `/?scene=…`.

- **The page.** `apps/traffic/client`: `traffic.blood` (state, the timer, the address) and `view.blood` (readings, dials, the road),
  on the shared `traffic` rules. The road is SVG drawn from the same lane paths `web/drawing.js` draws, in theme colors by class; the
  cars are a second SVG over it, redrawn every 50 ms (`v.after`), each frame placed between steps by `traffic.Sim.seen`. The dials are
  native range inputs with `aria-valuetext`. Scenes are links (`?scene=<id>`), the highway one a native link to `/`. `adapter.js` is
  one line (`start()`). Less motion: it starts paused, as the canvas page does.
- **Tests.** `traffic_tests.blood` (5) and `tests/preview.cjs` in Chromium and WebKit: opening without signing in, a car for each,
  moving, laps, Brake a car, Pause staying put, Reset, the speed limit and the number of cars, scenes in the address and kept by Back,
  Force a change on two lanes with signals, a street counting who got through, a four-way stop, opening offline, less motion, an old
  canvas address of a scene landing here, and the highway. `e2e/versions.cjs` is retired as its app with no new version.
- **The only scenes page (2026-12-31).** Traffic isn't on `SWITCHED`: that would put the scenes at `/`, where the highway stays. Instead
  `/next/` is the scenes' permanent home. The highway's "Small roads and junctions" goes there, and the canvas page's `/?scene=…`
  is sent there with the same query (`web/apps/traffic/app.js`), so nothing user-facing draws the scenes with the canvas client.
  Neither page offers another version (`ONLY` in `web/bar.js`). The canvas suite `e2e/traffic.cjs` is gone; its scenes' own cars and
  a crossing road moved into `tests/preview.cjs`. The canvas Blood code under `client/` goes with the canvas client.
- **Changed:** cars move 20 times a second rather than with every frame; the scenes are a list on the page, not a sheet.
- **Physics stays as it is.** Nothing of it is drawn by the canvas Blood module: `web/physics.html` is already a plain page around its
  own WASM, worker and WebGL. A blood-web island would put only its settings in Blood, with a new bridge in front of the 743 lines of
  simulation JS, for no change anyone sees.


### Bloodwins

Branch `blood-web-bloodwins` from `0c6c0bf`. Served at `bloodwins.<domain>/next/index.html` from the preview `WEB_DIR`, beside
the canvas page at `/`. No server change; nothing outside `apps/bloodwins/`, `workspace.blood` and this file changed.

- **Baseline.** `client/bloodwins.blood` (78), `client/bloodwins_view.blood` (210), `server/bloodwins.blood` (187), `bloodwins/`
  (stars 170, chart 172, lines 46), `web/apps/bloodwins/app.js` (4; accent holly, default theme). On a fresh template (`./local-db.sh
  billding_blood_bloodwins_next_template`) `node e2e/bloodwins.cjs` is all good (33 checks). What it promises: anyone, signed in or
  not, sees who leads and by how much, where it's going at the last day's pace, both on one chart (said to a screen reader); an admin
  is told once when Blood passes; the last counts open with no signal; lines of code as bars from the first sweep, a line over time
  once there's history or a few hours, lighter where estimated; each chart says what it's of.
- **The page.** `apps/bloodwins/client/bloodwins.blood` (state, changes and the words, reading the server's own `bloodwins.Race` kept
  as JSON in `Counts`), `view.blood` (`<h1>` who leads, a `<section>` and `<h2>` for lines, a `<figure>` and `<figcaption>` per chart,
  links to each repo). The charts use `bloodwins.chart` and `bloodwins.bars` unchanged: the paths go into an SVG stretched to the
  column, and the words are HTML laid over it by percentage, so they stay their size. The SVG goes in through `v.html`, since
  blood-web's `CREATE_EL` makes HTML elements only. `bloodwins_tests.blood` (9 tests).
- **Tests.** `node apps/bloodwins/build.mjs` then `PLAYWRIGHT=… DB_FROM=<template> node apps/bloodwins/tests/preview.cjs`: 46
  checks, all good twice in Chromium and twice in WebKit (`BROWSER=webkit`). It covers every promise of `e2e/bloodwins.cjs` against
  the same GitHub stand-in, plus: the chart's lines, dashes ahead, the pass and the lighter estimate as SVG paths; the repo links; the
  shared menu signed out; both races kept by the worker (`bloodwins-next-data`), and both shown offline with "No connection"; caches
  kept apart from the canvas page's; nothing of the canvas page (`surface.wasm`, `page.js`) fetched; signing out forgets what was
  kept. `blood test` 696/696, `./build.sh` and `node --test tools/apps.test.mjs` (4/4) pass.
- **Compared.** `node apps/bloodwins/tests/shots.cjs out/compare/bloodwins` (kept locally): 390×760 and 1180×760, signed out, same
  data. Same palette, hero, type scale and chart. Fixed while comparing: the figure wasn't centered on a wide screen, and
  `:is(.actions, #apps)` gave the id's weight to every bar rule, so the primary action lost its disc and color. The canvas page doesn't
  take Playwright's wheel, so only the preview has a scrolled shot. `e2e/bloodwins.cjs`'s own `SHOTS` has the canvas lines chart.
- **Measured** (`node apps/bloodwins/tests/measure.cjs current|preview`, `NET=4g`; Chromium 131, 390×760, M1 Max, median of 5, signed
  out; readable means "Rattle by" and the stars chart are both on screen):

  | Measure | Canvas | blood-web |
  | --- | --- | --- |
  | App-specific lines | 299: Blood 288 (2), JS 4, JSON 7 | 527: Blood 364 (3), CSS 96, HTML 30, JS 8, manifest 16, build 13; plus tests 111 Blood, 277 JS |
  | WASM raw / gzip | `surface.wasm` (all apps) 2,718,424 B | `bloodwins.wasm` 255,412 / 104,276 B |
  | Cold, loopback | 191 ms, 1,257,704 B, 44 requests | 46 ms, 199,870 B, 19 requests |
  | Cold, 4G | 1,665 ms | 423 ms |
  | Warm | 187 ms (4G 154), 64,496 B, 39 of 44 from the worker | 36 ms (4G 43), 1,972 B, 18 of 19 from the worker |

  The preview's warm bytes leave out the worker's own fetch of the fresh counts (about 60 KB for `/api/stars`): the page reads them
  through the worker, and Chromium's record of the page doesn't show the worker's request.
- **Changed behavior:** the days under the charts use the reader's UTC offset when the page opens (`Opened`, from `adapter.js`), not
  the canvas page's time-zone turns, so a day label near midnight across a daylight-saving change can be an hour off. The chart is
  laid out for the window it opened in, then stretched: on resize the lines stretch and the words stay where they are as shares of it,
  but how many day labels fit is fixed until reload. The repo links are plain links in a new tab.
- **Regressions:** none left offline. The worker keeps the stars and lines apart from the canvas page's, but the adapter brings
  `bloodwins.kept.race` and `.lines` across on opening (`carry` in `web/blood-web/start.js`, C3) and then removes them, so the first
  offline visit after switching shows what the canvas page last saw. The island opens after that (the adapter imports
  `blood-boot.js` itself). `preview.cjs` checks it offline in both browsers, and checks `carry`'s queue on the helper itself, since
  Blood Wins queues nothing.
- **Handwritten JS:** `adapter.js` 8 lines (the clock's offset and the window's size as props, then `start()`).
- **What should be shared:** an SVG element in blood-web (a namespaced `CREATE_EL`), so charts needn't be markup strings; a filled
  `Env.now_ms`, time zone and viewport size (each app writes its own props for them today); and a GitHub stand-in for tests, now
  written three times (`e2e/bloodwins.cjs`, `preview.cjs`, `shots.cjs`).

### Santa

Branch `blood-web-santa` from `0c6c0bf`. Served at `santa.<domain>/next/index.html` from `out/santa-preview/dist`, as School is;
the canvas page keeps `/`. No server change; nothing outside `apps/santa`, `workspace.blood` and this file changed.

- **Baseline** (`0c6c0bf`, on a freshly migrated template, `./local-db.sh billding_blood_santa_next_template`): `node e2e/santa.cjs`
  and `node e2e/santa_organize.cjs` all good. Both still pass on the branch. What the canvas app promises: each person sees only
  their own draw and everyone's progress, never who has whom; wish lists (their Santa emailed the first time, then at most hourly;
  clearing asks first; links to follow); a gift bought, once sure, and undone; past years kept as they were (409); the organizer's
  page only for its organizer (404 to anyone else): start (admins only), people (a slip saves nothing and keeps what was typed),
  a new email, never-pairs with Undo, letters, avoiding last year's pairs, practice draws kept nowhere, the real draw only with
  its name typed, wish lists filled in for others, reminders. Offline: the last look at their own page opens (`santa.kept.view`);
  a change with no connection says "No connection, so that wasn't saved. Try again when there is." and keeps what was typed.
  Nothing is queued. Running an exchange needs a connection and says so.
- **The preview:** `apps/santa/client/santa.blood` (state and changes, 461 lines) and `view.blood` (373): an `<h1>`, a `<section>`
  and `<h2>` per exchange, an `<article>` per draw, real links (to run an exchange, `?organize=<id>`, and each wish list link in a
  tab of its own), labelled fields, `<select>`s and a checkbox. It decodes the server's own `santa.View`, `santa.Organizer` and
  `santa.Practice`, kept in state as their JSON (`Home`, `Org`, `Trial`). Only the latest look at an exchange counts: its fetch
  key carries the change count. The worker keeps `/api/home` (`kept`), read first with `?kept`; after a save the page asks
  `/api/home` again so the device keeps the list as it now is. Nothing is sent later: the same behavior as the canvas page.
- **Tests:** `santa_tests.blood` (8): the address, kept versus fresh, no connection, 401, wish lists (the same list sends
  nothing, empty asks first, the draft kept with no connection and not sent by itself), bought, an organizer's change refused
  or not made keeping its form, never-pairs both ways and Undo, a new exchange taking its own address. `blood test` 695/695.
  `apps/santa/tests/preview.cjs` (61 checks) and `organize.cjs` (53) carry every promise of the two canvas suites, plus signed
  out (Sign in returns to the same address, `?organize` included), who sees what (a giver's page and `/api/home` show nothing of
  anyone else's draw; someone in the exchange gets "No such exchange." on its organizer's page and 404 from the API), the
  device keeping it (with the server stopped a reload shows the last look and "No connection"), a change with no connection
  (said, kept, nothing sent when the server returns), the shared menu, and signing out forgetting `santa-next-data` and
  `santa.kept.*` (then offline: "No connection, and your exchanges aren't on this device yet."). Each passed twice in Chromium
  and twice in WebKit (`PLAYWRIGHT=… DB_FROM=<template> node apps/santa/tests/{preview,organize}.cjs`, `BROWSER=webkit`). The draw's
  email went only to the harness's mail sink, in the suite's own database.
- **Look:** `node apps/santa/tests/shots.cjs out/compare/santa` pairs both pages, their own and running one, at 390×760 and
  1180×760 (kept locally). Matched during the comparison: whom they give to large in ink, cards and buttons with Pop's bold edge
  and shadow, the season as a plain title over its soft line, people as plain lines, each person in a draw a card to press, the
  back button beside the exchange's name, and the bar's main action in holly with its drawn +.
- **Changed behavior:** forms open where their button is, in place of the canvas page's dialogs, and the wish list form takes the
  list's place; each form takes the keyboard into its first field (which scrolls it into view). Being sure (bought, clear, remind)
  is asked in place. The letter is a `<select>`, and avoiding
  last year's pairs a checkbox. Undo for a never-pair is a line with Undo and Dismiss (no Ctrl+Z). A failed save keeps its form
  open with the words in it; the canvas page closes the dialog and offers Try again (Cancel here keeps the draft for "Try again",
  as there). Signing in from an exchange's page comes back to it.
- **Regressions:** none left offline. The worker keeps its copy apart from the canvas page's, but the adapter brings
  `santa.kept.view` across on opening as `/api/home`'s answer (it is that answer: the canvas page keeps `/api/home`'s body, and each
  wish list or gift saved answers with the same `santa_view`), with `carry` in `web/blood-web/start.js` (C4), then removes it, so the
  first offline visit after switching shows what the canvas page last saw; the island opens after that. Santa queues nothing.
  `preview.cjs` checks it offline in both browsers. On a wide screen the bar spans the window. In Playwright's WebKit, leaving the page while its worker installs
  left it installing for good, so `preview.cjs` waits for the worker before navigating; the shared `web/blood-web/sw.js` is
  unchanged, and whether Safari itself does this is untested.
- **Handwritten JS:** `public/adapter.js`, 7 lines (`start()`, then `carry()` and opening the island). The worker is the shared one.
- **Shared pieces it lacked** (worked around in the app): a `<select>` in blood-web (written with `v.el` and `web.CHANGE`); the
  bar, button and card CSS that School and Santa now both repeat (about 60 lines), which could be one shared blood-web stylesheet.
  Noticed there: School's `.actions .primary` loses to
  `:is(.actions, #apps) :is(a, button)` (an id inside `:is`), so its bar's main action never gets School's color; Santa's uses
  `:is(.actions, #apps) button.primary`.

  | Measure | Canvas Santa | blood-web Santa | Evidence / tradeoff |
  | --- | --- | --- | --- |
  | App-specific source lines and files | 564 lines, 5 files: Blood 553 (3), JS 4, JSON 7 | 1,047 lines, 8 files: Blood 845 (3), CSS 136, HTML 29, JS 4, manifest 16, build 13; plus tests 134 Blood, 466 JS | As with School: layout, forms, dialogs and the undo bar are shared canvas code (`kit`) for the canvas page, and the app's own HTML and CSS here. The rules (`santa/`) are shared by both and the server. |
  | Handwritten JS | `web/apps/santa/app.js` 4 on the shared `page.js` | `adapter.js` 4 | The shared `start.js` and `sw.js` do the rest. |
  | WASM raw / gzip | `surface.wasm` (all 17 apps) | `santa.wasm` 390,383 / 149,831 B | `--release --opt z --lto full` |
  | Cold visit, loopback | 154 ms, 1,197,206 B, 43 requests | 36 ms, 183,551 B, 17 requests | `apps/santa/tests/measure.cjs current\|preview`: Chromium 131, 390×760, M1 Max, median of 5, signed in, one exchange. Readable means "You're Santa for ben." and the exchange's name on screen. |
  | Cold visit, 4G | 1,627 ms | 467 ms | 9/3 Mb/s, 40 ms each way (`NET=4g`) |
  | Warm visit | 144 ms (4G 142), 4,067 B, 39 of 43 from the worker | 36 ms (4G 34), 2,965 B, 16 of 17 from the worker | The one request left is `/api/home`, shown after the kept copy |

### Bus

Branch `blood-web-bus` from `0c6c0bf`. CB Buses never asks the server: the timetable is `bus/`, and trips stay on the device. The
preview keeps that, at `bus.<domain>/next/index.html` from the preview `WEB_DIR`, with no server change.

- **Baseline (`0c6c0bf`, fresh template `./local-db.sh billding_blood_bus_next_template`):** `node e2e/bus.cjs` all good in Chromium.
  With `BROWSER=webkit` it fails on two test-side points, before and after this work: "the start is at the bottom, with Cancel beside
  it" (reads the canvas `#actions`) and `grantPermissions(['clipboard-write'])`, which WebKit doesn't know.
- **What's there:** `apps/bus/client/bus.blood` (state and changes, 554 lines), `view.blood` (303: `<main>` with an `<h1>`, a `<section>`
  and `<h2>` per town, each ride an `<li>` with an `<article>` named "From → To", the times a button "Change ride: <times>" that opens
  a time wheel, a labelled search field), `bus_tests.blood` (14 tests). `public/` (`index.html`, `bus.css` 130, `adapter.js` 97,
  manifest scoped to `/next/`), `build.mjs` (`next()`, no `kept`, `own: ['icon']` for the bar's icon masks, and `vendor/blood-motion.js`
  copied in), `tests/{preview,shots,measure}.cjs`.
- **Motion (branch `blood-web-bus-motion`):** what the canvas page's `ride-motion.js` and hint did, now in Blood and CSS.
  - **The time wheel.** Tapping the time pair (or Enter on it) opens a wheel under the stops, as the canvas page's: three rows of 44 px
    showing, a tinted band across the middle, the rows fading out above and below (a CSS mask), "Depart" and "Arrive" where the pair
    was. It's a `listbox` of `option`s with `aria-selected` and `aria-activedescendant`, and takes the focus. CSS scroll snap turns it by
    finger or mouse wheel; when scrolling stops (130 ms after the last `scroll`, and not while a finger is down) `adapter.js` tells
    the island "wheel <minute>" and that bus is taken, one Undo each. The arrow keys, Page Up/Down, Home and End step through the
    buses in Blood (`State.stepped`) and the adapter scrolls the new one to the middle (smoothly, unless the device asks for less
    motion). A tap on a time takes it and closes the wheel; so do Enter, Escape and Space, and a press anywhere else closes it (the
    wheel's own `pointerdown` says `Inside` before `main`'s says `Away`). Closed, the focus goes back to the time pair.
  - **Rides move.** Each ride has an id while the page is open (`Trip.ids`, which go over the wire with it), and the rides are a
    `View.presence` of `<li>`s keyed by it, with `fit_height`. A ride swiped away stays, inert, sliding on from where it was let go
    off the side it went to (`Prop.X` from the presence's progress) while its row closes up; Delete slides it off the side the last
    one went. Undo slides it back in from there. Two rides that trade places keep their rows and trade rides, each sliding from where
    its ride was (a `View.spring` from ±1 into a `--shift` that `bus.css` makes `translate`), the one going up in front, and the waits
    fade in; Undo slides them back. With less motion (`Part.on_mount`'s `Env.motion`) nothing slides: rows still close up.
    During a slide, `adapter.js` briefly lays out the final positions (`.landed`) to find the ride under a press. The preview
    test pauses a swap one frame in and checks which ride's wheel opens and which ride a swipe removes at the same point.
  - **The swipe shown.** When a trip first shows, and when the page is shown again ("back" from the adapter), the first ride slides
    94 px aside over "Remove" and back, as the canvas page's does (a CSS animation, `@media (prefers-reduced-motion: no-preference)`),
    unless the wheel is open or a ride is being slid. A press stops it.
- **Device storage (blood-web has none):** the canvas page's own keys and shapes, so a person's trips are the same on both pages.
  `adapter.js` reads `bus.kept.{trip,saved,starred,recent}` (and gathers the Scala CB Buses' storage as `web/apps/bus/app.js` does) into
  the island's props (`bus.client.Kept` as JSON, schema 1). The view puts what to keep on a hidden `#kept` as `data-<key>`, and a
  `MutationObserver` writes each back with `web/outbox.js`'s `kept('bus')`. To remove: when blood-web can keep a value on the device,
  read and write those keys from Blood and delete part 1 of `adapter.js`.
- **The page talking to the island:** one hidden field (`#kept input`, `Msg.Port`): "now <ISO>" when the minute turns and just before each
  press (blood-web leaves `Env.now_ms` unfilled), "here <spot>" for Nearest to me (`data-locate`), and "said Copied" after sharing
  (`data-share`, `data-share-text`, as `web/page.js` shares).
- **Tests:** `apps/bus/tests/preview.cjs` passes 3 times in Chromium and 3 in WebKit. It has every promise of `e2e/bus.cjs`:
  - Search and the nearest stop, Cancel.
  - The next bus and "In 26 min", a later time, the connection and "Leaves before you arrive", Undo and Ctrl/Cmd+Z.
  - Sharing as text and as a link, and copying without a share sheet (WebKit: copied or shown to copy).
  - No Save or Clear. The trip in the address, and a link opened by someone else at noon ("Gone", Leave now). A trip not in the timetable.
  - Swap and Undo. Swiping a ride away by mouse both ways and by finger (CDP touch, Chromium), a short slide doing nothing, and
    clearing by swiping.
  - The Scala storage brought over once, opened and forgotten. Trips the canvas page kept staying as they are. Scala `plan` links,
    `add=1` once, and a gone link leaving the trip alone.
  - Then: a trip made here opens on the canvas page at `/`, the shared menu, and caches of its own. With the server stopped after one
    visit, it reopens with the kept trip, plans a new one and changes its time. That trip survives a reload and is in `bus.kept.trip`.
  - Also unchanged: `blood test` 697/697, `./build.sh`, `node e2e/bus.cjs` (Chromium), `node --test tools/apps.test.mjs` 4/4.
  - With motion (`blood-web-bus-motion`), all good 3 times in Chromium and 3 in WebKit against `WEB_DIR=web/dist` from `./build.sh`;
    times are now changed on the wheel throughout. Added: the wheel by Enter, the arrows, Home and End (each centred), by a mouse
    wheel, by a finger (CDP scroll gesture in Chromium; scrolling it in WebKit), a tap on a time, a tap away; a swipe by finger in
    WebKit too (the pointer events a finger makes); the ride swiped away still there, inert, while its `translateX` runs from where it
    was let go to off the screen, frame by frame; Undo's from off the screen to 0; a swap's `--shift` from ±1 to 0 both ways; the hint
    running once; and with `reducedMotion: 'reduce'` no hint and no slide. `blood test` 776/776, `./build.sh` and `node e2e/bus.cjs`
    (Chromium) pass.
- **Look:** `node apps/bus/tests/shots.cjs out/compare/bus` at 390×760 and 1180×760, the stops and a two-ride trip at 8:00, and at
  390 the wheel open and the second ride half swiped, both pages (kept locally). The wheel and the swipe look as the canvas page's. It matches the canvas page in slate: town headings in the accent, stops as white cards with stars beside, the
  hero "In 26 min", one card of rides with the line and dots, the dashed wait with the swap button, the time pair with "Change ride",
  and the bar's disc for the main action. On a wide screen the bar's buttons stay under the trip, as the canvas bar's do.
- **Changed behavior:**
  - The wheel takes each time it stops on as it's turned (one Undo each), as the canvas page's does, and doesn't wait to close.
  - Delete or Backspace on a ride's times removes it, so a keyboard can do what a swipe does. There's still no Remove button.
  - Share link gives the preview's address (`/next/index.html?trip=…`).
  - A stop's landmark is inside its card. "Copied" and "Brought over…" show for 8 seconds above the bar.
  - The first visit writes `[]` and `""` for keys nothing had kept, which both pages read as nothing.
  - The canvas `Save` form had no way to reach it, so it isn't here.
- **Regressions:**
  - The times don't fly between the pair and the wheel as it opens and closes, the dashed line doesn't go on beside an open wheel,
    and two rides trading places slide past each other without the canvas page's shrink and shadow.
  - "Now" moves on by the minute, not with every event.
- **Handwritten JS:** `adapter.js` 121 lines: storage 22, the hidden field, the time and "back" 17, Nearest to me and sharing 23, a press during
  a slide 24, the wheel's scrolling 28, imports and `start()` 7. The canvas app's own JS was `app.js` 245 plus `ride-motion.js` 113. Not handwritten:
  `apps/bus/vendor/blood-motion.js` (139 lines, 1,404 B gzipped) is upstream `js/blood-motion.js` at the commit `vendor/blood-web` is
  from, unchanged (SHA-256 `d95627bb71a637465db060f39cb02813fe87d87b8f114e15dcab589c650b75a9`): `vendor/blood-web` leaves it out.
- **Should be shared:**
  - Device storage and a clock in blood-web (to ask upstream).
  - Sharing, now in both Highlights' and Bus' adapters, as one piece in `web/blood-web/`.
  - `with_saved` and `until_it` are copied from `client/bus.blood` and could move to `bus/` once the canvas page goes.
  - `web.PointerEv.kind` (#66) isn't needed here: a mouse may swipe a ride, as on the canvas page.
  - `blood-motion.js` in `vendor/blood-web/`, now that an app uses springs (Bus has its own copy in `apps/bus/vendor/`).
  - Upstream: `View.presence` takes a key that moves to an earlier place for one that went and draws it twice (Bus swaps rides between
    rows instead); `Aria.Other(name, …)` puts `aria-` before the name itself; and a way to scroll an element to a child and hear where
    a scroll stopped would replace the adapter's wheel part.

  | Measure | Canvas CB Buses | blood-web CB Buses | Evidence |
  | --- | --- | --- | --- |
  | App-specific source | 937 lines: Blood 572 (2), JS 358 (2), JSON 7 | 884 lines: Blood 654 (3, with package), CSS 113, HTML 30, JS 68, manifest 16, build 13; plus tests 143 Blood, 343 JS | The rules (`bus/`) are shared by both and the server's agent tools. |
  | WASM raw / gzip | `surface.wasm` (all 17 apps) | `bus.wasm` 356,851 / 152,689 B; with motion 384,290 / 163,431 B, plus `blood-motion.js` 1,380 B gzipped | `--release --opt z --lto full`; the visits below are from before motion and weren't measured again |
  | Cold visit, loopback | 160 ms, 1,201,025 B, 41 requests | 46 ms, 187,276 B, 18 requests | `measure.cjs current\|preview`, Chromium 131, 390×760, M1 Max, median of 5, the same two-ride trip |
  | Cold visit, 4G | 1,614 ms | 467 ms | 9/3 Mb/s, 40 ms each way |
  | Warm visit | 149 ms (4G 151), 1,972 B, 40 of 41 from the worker | 28 ms (4G 29), 1,972 B, 14 of 17 from the worker | The bytes left are the menu's `/api/apps` |
  | Readable | the trip's first ride times on screen (`#words` and the wheels) | the same in `<main>` | no fake clock: it fakes `performance.now` too |

### Help

Branch `blood-web-help` from `0c6c0bf`. The canvas Help keeps serving everyone at `/`; the preview is at `help.<domain>/next/index.html`
from `out/help-preview/dist`. No server change. Nothing is kept on the device (`kept: []`), and every change still names the copy it was
made to (`PUT /api/help/{revision}`); one made to an old copy is refused with the server's 409, and the page then shows the newer copy.

- **Baseline.** On a freshly migrated template (`./local-db.sh billding_blood_help_next_template`): `node e2e/help.cjs` all good in
  Chromium (40 s). With `BROWSER=webkit` it stops at "another time, and this device is told": Playwright's WebKit has no `PushManager`, so
  the canvas page says notifications aren't available. That's the canvas suite in WebKit before this branch, not a change.
- **What's built.** `apps/help/client/help.blood` (state and changes; `help.State` is kept as its JSON in `Mine`, as School keeps
  `Menus`), `view.blood` (a `<main>` per screen with one `<h1>`, the feelings and words as labelled button groups, an `<article>` per
  check-in, card and PDF, settings as `<section>`s with `<h2>`s, dialogs as `<dialog open aria-modal>` with labelled fields),
  `help_tests.blood` (9 tests), `public/{index.html, help.css, adapter.js, app.webmanifest}`, `build.mjs` (`next()`, `kept: []`), and
  `tests/{preview,shots,measure}.cjs`.
- **Evidence.** `node apps/help/build.mjs && PLAYWRIGHT=… DB_FROM=billding_blood_help_next_template node apps/help/tests/preview.cjs`:
  103 checks, all good twice in Chromium and twice in WebKit (11 s in Chromium). It covers every promise of `e2e/help.cjs` the page makes:
  a sealed record of their own; a group, then six words; other words; their own word under its group; a note with its question; the
  history; cards (a long one asked for again, edit, kept as Scala keeps it); a card that suits after a check-in, another card; Undo;
  calling with nobody to call goes to Settings; a friend (a bad number refused in the dialog), then a `tel:` link; their own feeling words;
  the daily check-in only while open, "Have a moment?" once the time is past and Not now, Help's key from `/api/help-key`, this device
  notified with that key, back to only while open, and off; a PDF that isn't one, one over 5 MB, one in two pieces with its passages
  (finishing it again keeps nothing), sealed as Scala does, a card from it, it back whole; an old copy refused and the newer shown; Ben
  can't read Ana's PDF or change her copy; removals asked first, and kept when cancelled. Plus: signed out (Sign in comes back to
  `/next/index.html`, `/api/help` 401), family alone sent to ask and `/api/help` 403, the shared menu, the sound setting kept on the device
  as `help.kept.sound`, nothing private in storage or caches, offline it says "Help needs a connection. Nothing private is kept on this
  device." and Try again recovers, signing out leaves nothing of who was here, and without `HELP_DATA_KEY` it says it's waiting. What the
  server alone promises (sending reminders, two servers, records it can't read) stays in `e2e/help.cjs`, which still passes. `blood test`
  696/696; `./build.sh` passes; `node --test tools/apps.test.mjs` 4/4.
- **Looks.** `node apps/help/tests/shots.cjs out/compare/help` pairs both at 390×760 and 1180×760 (check-in, words, history, cards,
  settings, and the preview's card form; kept locally). Fixed during the comparison: buttons stretched across the column, quiet buttons
  drawn with borders, settings rows shrunk to their words, and spacing, weights and tile heights brought to the canvas page's.
- **Changed behavior.** Forms are dialogs over the page (from the bottom on a phone), and what can't be kept is said in the dialog, which
  stays open; a PDF the server refuses keeps the upload dialog open with why. Call a friend is a list of `tel:` links. A PDF's Open is a
  download link. Remove, Edit and Make a card buttons are named for what they act on ("Remove Ben"). Escape or the backdrop closes a dialog,
  and a dialog takes the focus. The way from one question to the next is the canvas page's own 3D move (`depths.js`, unchanged, with WebGL2),
  with the same sounds (`chimes.js`). The island says which in a hidden `data-move`; `adapter.js` pictures the page as it's tapped and
  once the next screen is in (`pictures.js`: a copy of the page with each element's computed style, drawn as an SVG `foreignObject`
  onto the one canvas of a hidden stand-in, which is what `depths.js` pictures), and covers the page with the first picture until the
  move does. Without WebGL2 it's a short CSS movement in each feeling's own way (rise, doors, sink, through); with reduced motion, none.
  Compared mid-move at 390×760 in Chromium and WebKit: Doors, Rise and Through look as on the canvas page, starting about 0.4 s sooner.
  A form control's every property is written into the copy: WebKit otherwise draws it as a system button.
- **Regressions.** The lab (`?lab=1`) isn't there: it's for trying the 3D moves. "Now" is
  fixed when the page opens (blood-web leaves `Env.now_ms` unfilled), so the reminder and the day's questions go by that. **Notifying this device** subscribes through the page's own worker (`getRegistration('/next/')`), which shows Help's
  "Have a moment?" as the canvas page's does (`web/parts/push.js` starts every `sw.js`). Playwright can't grant push, so the suite checks
  that worker is there and has the push handler, and fakes the subscription.
- **Handwritten JS:** `adapter.js`, 106 lines, and `pictures.js`, 110: the clock and its turns for the island's props (as `web/page.js` makes them), `start()`,
  hidden fields the island reads answers from (an `input` event on a field it names), the sounds and the sound setting, focus into a
  dialog, subscribing to push (as `web/apps/help/app.js` does), sending a PDF a piece at a time, and the 3D moves. It imports
  `web/files.js` (`sendFile`), `web/apps/help/chimes.js`, `web/apps/help/depths.js` and `web/outbox.js` (`kept`), unchanged; the build
  copies the first three into the release.
- **Shared pieces that would help:** a
  blood-web channel between the island and the page for host operations (the hidden-field bridge, `teller` in `web/blood-web/start.js`, works);
  file fields and sending files; `time` fields and `<select>` in `web.View`; a dialog with focus handling; `Env.now_ms`.

| Measure | Canvas Help | blood-web Help | Evidence / tradeoff |
| --- | --- | --- | --- |
| App-specific source lines | Blood 620 (`client/help.blood` 454, `help_view.blood` 166), JS 528 (`app.js` 42, `depths.js` 352, `chimes.js` 134), JSON 7 | Blood 1,083 (`help.blood` 601, `view.blood` 482), CSS 158, HTML 30, JS 71, manifest 16, build 18; tests 160 Blood, 411 JS | The rules (`help/`) are shared by both and the server. The canvas page's layout, forms, sheets and stage screens are shared `kit` code. |
| WASM raw / gzip | `surface.wasm` (all 17 apps) 2,718,424 / 1,067,835 B | `help.wasm` 496,966 / 198,363 B | Both `--release --opt z --lto full`. Help's word lists, openings and prompts are in it. |
| Cold visit, loopback | 166 ms, 1,206,829 B, 45 requests | 53 ms, 240,832 B, 18 requests | `measure.cjs current` and `preview`, Chromium 131, 390×760, median of 5, signed in as one let in. Readable: the feelings and Call a friend on screen. |
| Cold visit, 4G | 1,659 ms | 555 ms | 9/3 Mb/s, 40 ms each way |
| Warm visit | 151 ms (4G 202), 3,818 B, 41 of 45 from the worker | 48 ms (4G 92), 3,524 B, 16 of 18 from the worker | The requests left are `/api/help` (nothing is kept) and `/api/apps` |

### TRMNL

Branch `blood-web-trmnl` from `46d03c0`. The settings page is served at `trmnl.<domain>/next/index.html` from the preview `WEB_DIR`, beside
the canvas page at `/`. What the display itself fetches (`/api/setup`, `/api/display`, `/api/image`, the PNGs) is the server's and
unchanged. No server change; nothing outside `apps/trmnl/`, `workspace.blood` and this file changed.

- **Baseline.** `client/trmnl.blood` (273), `client/trmnl_view.blood` (98), `server/trmnl*.blood` (647), `trmnl/` (lineup 175, device
  116, turns 66), `web/apps/trmnl/app.js` (4; accent graphite, default theme). On a fresh template (`./local-db.sh
  billding_blood_trmnl_next_template`) `node e2e/trmnl.cjs` is all good. What it promises: only the family gets in; every screen as the
  display draws it, each over its Show now; a display gets a key, a code and a 1-bit picture, shows its code until claimed, then the
  rotation; claiming however the code is typed, a wrong code said; leaving a screen out, moving one up, its hours and days; how often it
  wakes, and the display hears; the buses one way only; showing one until changed, and letting it go; Hali pinned and `/pair`; a quarter
  of the glance as a saying, and nothing it can't show; a message with a photo, and taking it down; the calendar's address checked and
  never logged; forgetting a display.
- **The page.** `apps/trmnl/client/trmnl.blood` (state and changes, reading the server's own `trmnl.State` kept as JSON in `Display`;
  changes check with the shared `trmnl.Lineup.tidy` first), `view.blood` (`<h1>`, a `<section>` and `<h2>` per part, an `<article>` per
  display with its chips as a list, the rotation as labelled checkboxes, each screen a `<figure>` with its picture's `alt`, and one
  `role=dialog` sheet for whatever is being changed: choices as buttons with `aria-current`, forms with native `<select>`s and a
  `<fieldset>` of days). The sheet makes the page behind `inert`, takes the keyboard to its first field or choice (`Cmds.focus` with the
  keyed path to it), and Escape shuts it. `trmnl_tests.blood` (10 tests).
- **Tests.** `node apps/trmnl/build.mjs` then `PLAYWRIGHT=… DB_FROM=<template> node apps/trmnl/tests/preview.cjs`: 82 checks, all good
  twice in Chromium and twice in WebKit (`BROWSER=webkit`). It covers every promise of `e2e/trmnl.cjs` against a pretend display, plus:
  signed out (Sign in comes back to `/next/`), someone not in the family sent to ask with `/api/state` 403, headings, `alt` text, focus
  and `inert` in the sheet, the first screen offering no Move up, Escape, the chosen setting marked, the toast said as a `status` and
  gone after four seconds, the settings kept by the worker (`trmnl-next-data`) and shown offline with "No connection", a change offline
  refused and put back, caches apart from the canvas page's, nothing of the canvas page fetched, the shared menu, signing out forgetting
  what was kept. `blood test` 706/706, `./build.sh`, `node --test tools/apps.test.mjs` (4/4) and `node e2e/trmnl.cjs` pass.
- **Compared.** `node apps/trmnl/tests/shots.cjs out/compare/trmnl` (kept locally): 390×760 and 1180×760, an admin, one claimed
  display, a message up. Same palette, cards, chips (the first dark), ✓/○ rotation rows with when under them, and bar. Fixed while
  comparing: card buttons on a row of their own, setting rows left-aligned, pictures bordered at their own width, a smaller `<h1>`.
- **Measured** (`node apps/trmnl/tests/measure.cjs current|preview`, `NET=4g`; Chromium 131, 390×760, M1 Max, median of 5, signed in
  as an admin with one claimed display; readable means the display's card and "Every 15 minutes" are on screen; both pages also fetch
  the six screen pictures, about 30 KB each, after):

  | Measure | Canvas | blood-web |
  | --- | --- | --- |
  | App-specific lines | 382: Blood 371 (2), JS 4, JSON 7 | 978: Blood 754 (3), CSS 127, HTML 30, JS 38, manifest 16, build 13; plus tests 148 Blood, 323 JS |
  | WASM raw / gzip | `surface.wasm` (all apps) 2,718,424 B | `trmnl.wasm` 433,389 / 179,005 B |
  | Cold, loopback | 160 ms, 1,239,951 B, 55 requests | 36 ms, 236,814 B, 23 requests |
  | Cold, 4G | 1,634 ms | 482 ms |
  | Warm | 150 ms (4G 145), 48,104 B, 39 of 55 from the worker | 43 ms (4G 34), 24,161 B, 16 of 23 from the worker |

  The WASM is the largest preview yet: `trmnl.Lineup.tidy` checks the buses against `bus`'s whole timetable, so it comes along.
- **Changes wait offline (follow-up, branch `blood-web-trmnl-queue` from `72cf901`).** The shared worker holds them (L2's queue,
  `next({ queued })`). Which changes may wait was read from the server, which doesn't dedupe by `X-Op`, so each must be safe to
  send twice: the settings (`PUT /api/config`, all of them each time), letting go of a screen, a message, the calendar or a display
  (the `DELETE`s), and a text message (it sets the message). These need a connection, as before, and say "No connection, so that
  wasn't changed": showing a screen now (an hour counts from when it arrives; "next wake" could show twice), claiming (a second claim
  is turned down), connecting a calendar (the secret address would wait on the device, and whether the feed answers is the point),
  and a message with a photo (too big). Each change that may wait carries `X-Op` (`seed-n`, the seed from `adapter.js`'s props);
  `X-Made-At` is stamped by the worker as it gets the request, since blood-web gives the page no clock. A change answered 202 stays on
  screen as made, the view is kept with `PUT /api/state?keep`, the server's copy doesn't replace it while anything waits, and the page
  asks `GET /api/config?queued` every 2 s under a new timer key, showing "N waiting to save" ("Offline · " before it after a 202). Once
  nothing waits it looks again, which puts right anything turned down, said in the server's words. `trmnl_tests.blood` 12 tests;
  `preview.cjs` 90 checks, twice each in Chromium and WebKit (one more WebKit run failed on the canvas page logging `fetch-look` as
  the server stopped during the closing sign-out; that log is now filtered): a change made with the server stopped (`down()`) waits,
  survives a reload, is sent once the server is back (`up()`); showing one now says it needs a connection; one still waiting at sign-out
  is dropped (signing out fails with the server down, after the worker's queue is deleted) and never sent. `blood test` 735/735 and
  `./build.sh` pass. `adapter.js` is 40 lines (the seed, 2 more).
- **Changed behavior:** a sheet's choices and forms are drawn by the page, not the shared `kit` sheet; the calendar address is checked by
  the server alone (same words; the canvas page checks first with `ical.address`, which needs `.Fs` the client can't have). When a display
  woke is said at the reader's UTC offset when the page opened (`Opened`), not the canvas page's time-zone turns. The firmware link is a
  plain link in a new tab.
- **Offline check (T5).** The worker only queues writes with `X-Op`. On `/api/show`, letting go carries it; Show now needs a
  connection. On `/api/message`, text and taking a message down carry it; sending a photo needs a connection. `preview.cjs` checks
  that after reconnecting the server has no pin from Show now and receives the text even after an offline reload. The canvas page
  sends Show now and messages directly (`tell_display` and `enclosed`).
- **Regressions:** none left offline. The worker keeps the settings apart from the canvas page's, but the adapter brings
  `trmnl.kept.state` across on opening (`carry`, C6): every TRMNL answer is all of `/api/state`, so it goes in as it is. It brings
  the canvas outbox too (`queued`): the canvas page lets only `PUT /api/config` wait (`client/trmnl.blood`, `set_lineup`; Show now,
  messages and the rest go at once), which the worker queues against the same API, and which is all the settings each time, so
  safe to send again. The newest waiting settings go over the carried copy as the server lays them (`carry`'s `mend`; the copy's
  pin and message stay), so they show as made. If this page had kept settings of its own already, its copy stays, and the carried
  change still waits and is sent. `preview.cjs` checks it in both browsers: a screen ticked in the canvas page with the server
  down shows here ticked and "1 waiting to save", the worker holds it under the canvas id, it reaches the server once (its
  `updated_at` unchanged after the canvas page and this one open again), and the canvas copy and outbox are gone, the other keys kept.
- **Handwritten JS:** `adapter.js` 50 lines: the clock's offset and the time as props (2), carrying the canvas page's copy (10), the rest the message's photo: blood-web can't
  read a file, so a picked photo is made small (1200 px JPEG, as `web/photos.js`) into a hidden field the form sends, and sending waits
  for it (re-sent outside the submit event's own turn, which a form otherwise ignores).
- **What should be shared:** a file-reading field in blood-web (the photo's 30 lines here); a sheet/dialog component, since this one is
  the third modal-ish panel written by hand across the previews; the server deduping by `X-Op` (as Lists' `list.applied`), so showing
  a screen now and claiming could wait too; a clock in blood-web for `X-Made-At`; and a pretend TRMNL for tests, now in `e2e/trmnl.cjs`, `preview.cjs`, `shots.cjs` and `measure.cjs`.

### Hali

Branch `blood-web-hali` from `46d03c0`. Served at `hali.<domain>/next/index.html` from the preview `WEB_DIR`, beside the canvas page
at `/`. No server change; nothing outside `apps/hali/`, `workspace.blood` and this file changed.

- **Baseline.** `client/hali.blood` (533), `server/hali.blood` (708), `hali/` (plans, picks, stage, frame, skies, album, picture),
  `web/apps/hali/` (`app.js` 33: theme pop, accent fuchsia, push watch; `reel.js` 274, the film player over `reel.wasm`; `card.css` 40).
  On a fresh template (`./local-db.sh billding_blood_hali_next_template`) `node e2e/hali.cjs` is all good (86 checks). What it
  promises: what's tagged #hali and ahead, each with a card Claude makes once, one at a time; the opening film on the first visit only;
  every plan's film in a scroll through that takes in new plans without moving; for an admin, the calendars (named, sealed, never
  their address), what Claude spotted (add with what it's really about and a photo, or let go), changing a card's words or what it's
  about, taking out and putting back, words always asked about, finding what Claude passed over, trying a card; being told of
  something new by a link straight to it; nobody else gets in. Offline, the canvas page shows only "Loading…" (checked with
  `shots.cjs`): it keeps nothing.
- **The page.** `apps/hali/client/hali.blood` (state and changes, the server's own `hali.Horizon`, `Calendar` and `Plan` kept as JSON
  in `Known`), `view.blood` (`<h1>`, an `<article>` per plan, suggestion and calendar, `<section>`s with `<h2>`, each question a
  `<form>` in a `role=dialog` with labelled fields, its keyboard moved to its first field (`Cmds.focus`), and Escape closing it as
  Cancel does). `hali_tests.blood` (12 tests). The films are played by the canvas page's own
  `reel.js`, `card.css` and `reel.wasm`, unchanged (specialized drawing that earns its place): Blood computes every plan's `Shown`
  (words and film numbers, as the canvas client does) into `#reel`'s `data-plans`, and one more in `data-opens` opens the player.
- **Tests.** `node apps/hali/build.mjs` then `PLAYWRIGHT=… DB_FROM=<template> node apps/hali/tests/preview.cjs`: 111 checks, all good
  twice in Chromium and twice in WebKit (about 34 s each). Every promise of `e2e/hali.cjs`, with the same calendar and Claude stand-ins
  (16 s for a tried card), plus: signed out (Sign in comes back here, `/api/hali/plans` 401); someone not let in sent to ask, the API
  403; the shared menu; the photo made small in the page and sent in the form; the `?plan=` link opening its plan with no opening film;
  offline from the worker (`hali-next-data`), with "No connection" and the films still playing; caches apart from the canvas page's;
  nothing of the canvas page fetched; signing out forgets what's kept, and offline then shows nothing. `blood test` 707/707, `./build.sh`
  and `node --test tools/apps.test.mjs` (4/4) pass.
- **Compared.** `node apps/hali/tests/shots.cjs out/compare/hali` (kept locally): 390×760 and 1180×760, signed in as an admin, same
  cards; plus the preview's calendars, a question, the scroll through, and both offline. Same palette, hero, Pop cards (first plan in
  Hali's color), buttons to the right, sunny chosen tab. Fixed while comparing: generic rules (`h2`, `.away`, `.line`, `.emoji`) leaked
  into the film player, whose names are the canvas page's; all rules are now under `main` or the bar.
- **Measured** (`node apps/hali/tests/measure.cjs current|preview`, `NET=4g`; Chromium 131, 390×760, M1 Max, median of 5, signed in as
  an admin who has seen the opening; readable means "Coming up" and the first card on screen):

  | Measure | Canvas | blood-web |
  | --- | --- | --- |
  | App-specific lines | 880: Blood 533, JS 307 (app.js 33, reel.js 274), CSS 40 | 1,110: Blood 868 (3), CSS 113, HTML 32, JS 81, manifest 16, build 21; reuses reel.js and card.css; plus tests 182 Blood, 486 JS |
  | WASM raw / gzip | `surface.wasm` (all apps) 2,720,089 B, plus `reel.wasm` 14,634 | `hali.wasm` 463,218 / 189,998 B, plus the same `reel.wasm` |
  | Cold, loopback | 164 ms, 1,238,369 B, 48 requests | 47 ms, 266,272 B, 21 requests |
  | Cold, 4G | 1,677 ms | 500 ms |
  | Warm | 169 ms (4G 221), 36,495 B, 41 of 48 from the worker | 38 ms (4G 37), 3,057 B, 19 of 21 from the worker |

  `hali.wasm` is larger than School's because it carries `hali.stage` (checking and laying out films) for the player.
- **Changed behavior:** what's coming up is kept and opens offline (the canvas page has nothing offline). "In 3 days" counts from when
  the page opened, by the reader's clock (`Opened`, from `adapter.js`). Questions are forms in a dialog on the page, not the canvas
  page's form layer. A notification's link still names the canvas page (`/?plan=`, from the server); the same query works at `/next/`.
  The preview's worker shows pushes as `web/sw.js` does (its push part is put ahead of the shared worker by `build.mjs`), and
  "Tell me about new ones" subscribes on the `/next/` worker.
- **Regressions:** The photos tab, put away on the canvas page, isn't here at all (its API is
  untouched). Pressing "Tell me about new ones" isn't tested in a
  browser (Playwright can't grant push); the API is, as in the canvas suite. The opening film's mark is the canvas page's
  (`hali.kept.future-fun`), shared on purpose so neither plays it twice.
- **Handwritten JS:** `adapter.js` 81 lines: the clock and the opening's mark as props, `start()`, handing `#reel` to `reel.js`, the
  push subscription (answering in a hidden field), looking again when the page is shown or back online (a hidden button, since
  blood-web has no event for either: this also removes that regression for Hali), and shrinking a chosen photo into the form's
  hidden `picture`.
- **What should be shared:** a push hook in `web/blood-web/sw.js` and a subscription command; a visibility/online event in blood-web;
  a way for JS to send an island a message (here a hidden field's `input` event and a hidden button's click); a file field that
  reads and shrinks a photo; and the calendar/Claude stand-ins, now in `e2e/hali.cjs`, `preview.cjs` and `shots.cjs`.

### Sayings

Branch `blood-web-sayings` from `d609e4b`. The canvas Sayings keeps serving everyone at `/`; the preview is at
`sayings.<domain>/next/index.html` from `out/sayings-preview/dist`. No server change; nothing outside `apps/sayings`, `workspace.blood` and
this file changed. The first app on L2's queue: writing a saying down and deleting one wait in the shared worker, not `web/outbox.js`.

- **Baseline** (`d609e4b`, fresh template `./local-db.sh billding_blood_sayings_next_template`): `node e2e/sayings.cjs` all good, before
  and after. What it promises: signed out asks to sign in; someone uninvited can't start a family (403); a family with a kid; a saying shown
  at once and saved with who wrote it and the kid's age; kids and settings; with the server gone it opens, a saying is shown before the server
  has it, "1 waiting", then sent with the time it was written; all of them and a search; a join link that works once (410 after); only the
  writer deletes (403), no one outside sees or changes the family (404); photos straight to the bucket, viewed, added, the family's own,
  deleted with their saying; a saying of only a photo, and nothing at all refused; sharing with another family (no photos, no delete) and
  stopping; leaving, but not as the last member (409).
- **What's built.** `client/sayings.blood` (state and changes, decoding `sayings.View`, `InviteInfo` and `Made`, kept as JSON in `Seen` and
  `Offer`), `view.blood` (a `<main>` per screen, one `<h1>`, `<h2>` sections, each saying an `<article>` with a `<blockquote>`, links for
  the screens, forms as `<dialog open aria-modal>` with labelled fields, a search field), `sayings_tests.blood` (9 tests). `public/`
  (`index.html` with the canvas page's `#photos` dialog, `sayings.css` 138, `adapter.js` 57, manifest scoped to `/next/`), `build.mjs`
  (`next()`, `kept: ['/api/view', '/api/view/']`, `queued: ['/api/families/']`, copying `web/photos.js` and `web/files.js`),
  `tests/{preview,shots,measure}.cjs`.
- **The queue.** Add (`POST …/entries`) and delete (`DELETE …/entries/{id}`) carry `X-Op` (`<seed>-<n>`, the seed a UUID from props) and
  `X-Made-At` (an ISO time a hidden `data-now` field gets as the form is sent). A saying's id is the page's own UUID: the seed's first 24
  characters and a 12-digit counter, so no randomness is needed in Blood. 202 counts as waiting; the page asks `/api/families/?queued` every
  2 s while anything waits (a fresh timer key each time), shows "No connection · N waiting to save", and ignores the server's copies until
  nothing waits, then looks again. Refusals reported by the worker are said in the server's words and the page looks again. After every
  change the page `PUT`s what it drew to `/api/view?keep`, whichever family, so a reload offline shows its own waiting changes; on opening
  it reads `/api/view?kept`, then the queue, then the server for that family. Everything else (kids, rename, invites, members, shares,
  accepting) goes straight to the server without `X-Op`, as on the canvas page, and says "No connection, so that wasn't done." offline.
- **Safe to replay?** Both queued writes are: add is `ON CONFLICT (id) DO NOTHING` on the page's id, and deleting one already gone is fine
  (`server/sayings_store.blood`). Order matters (an add replayed after its delete would bring it back), and the worker keeps it. The direct
  writes are not safe to replay (`POST …/kids`, `…/invites` and `/api/families` would make two), which is why they aren't queued.
- **Evidence.** `node apps/sayings/build.mjs && PLAYWRIGHT=… DB_FROM=<template> node apps/sayings/tests/preview.cjs`: 93 checks, all good
  three times in Chromium and three times in WebKit (`BROWSER=webkit`). It carries every promise above, plus: offline, two adds and a delete
  wait (3 waiting), survive a reload with no signal, and go in order once the server is back (the deleted one never stays); the name and the
  kid last quoted kept in the canvas page's `sayings.kept.*`; a link opened signed out comes back through sign-in (`?invite=`); signing out
  with a write waiting discards it (never sent after the server returns), forgets the kept view and `sayings.kept.*`, and offline then shows
  "No connection, and your sayings aren't on this device yet."; caches apart from the canvas page's; the shared menu. `blood test` 732/732
  (workspace); `./build.sh` passes; `node e2e/sayings.cjs` still all good.
- **Looks.** `node apps/sayings/tests/shots.cjs out/compare/sayings` (kept locally): home, all and settings at 390×760 and 1180×760, and
  the preview's form. Matched while comparing: the quiet buttons' pale fill, weights and sizes of headings and buttons, thinner shadows,
  the header's smaller title, "Another" at the column's left, the pencil disc in the bar (drawn by CSS: content text in `::before` became
  part of the button's accessible name).
- **Changed behavior.** Invite links the server makes still point at the canvas page (`/invite/<token>`); the preview opens them as
  `?invite=<token>`. The search is a field at the top of the list, not in the bar. A saying too long is said in the form, which stays open.
  Share uses the share sheet or copies the link (the link is also shown to select); there's no "Link copied". Forms are dialogs from the
  bottom on a phone. The archive's pick follows the page's seed, not `Math.random`.
- **Regressions.** (Not one: live updates. The canvas page has none either; `client/sayings.blood` never calls `listen` and the server
  has no Sayings `/live` route.) Photos can't wait offline: a saying with photos queued offline goes without them ("Add them to the
  saying later"), and one of only photos is taken back, as when the canvas page's photos fail. The two pages
  keep separate queues and views (`sayings.outbox` / `sayings-next-outbox`), so a write waiting on one isn't sent by the other.
- **Handwritten JS:** `adapter.js` 57 lines: props (seed, clock turns, what's remembered) 13, `start()` 1, writing back `[data-keep]`,
  sending `[data-send]` photos and answering through a hidden field, focus into a form 17, holding chosen photos, stamping `data-now`,
  opening photos and Share 12; the rest imports and comments. It reuses `web/photos.js` and `web/files.js` unchanged.
- **Shared pieces that would help:** a clock and randomness in blood-web (ids and times come from the adapter today); file fields that
  reach the island (photos are held in JS and named in a hidden field); response headers in `web.Reply` (`x-queued` can't be read, so the
  page polls); a share command. The hidden-field bridge is shared (`teller` in `web/blood-web/start.js`).

  | Measure | Canvas Sayings | blood-web Sayings | Evidence |
  | --- | --- | --- | --- |
  | App-specific source | Blood 625 (`sayings.blood` 416, `sayings_view.blood` 209), JS 4, JSON 7 | Blood 1,194 (3, with package), CSS 138, HTML 35, JS 57, manifest 16, build 17; tests 162 Blood, 394 JS | The rules (`sayings/`) are shared by both and the server; the canvas page's layout, forms and outbox are shared `kit` and `web/` code. |
  | WASM raw / gzip | `surface.wasm` (all 17 apps) 2,718,424 / 1,067,835 B | `sayings.wasm` 441,822 / 166,990 B | `--release --opt z --lto full` |
  | Cold visit, loopback | 174 ms, 1,197,600 B, 43 requests | 46 ms, 210,945 B, 21 requests | `measure.cjs current\|preview`, Chromium 131, 390×760, median of 5, signed in, two sayings. Readable: the title and "written by Mama". |
  | Cold visit, 4G | 1,649 ms | 484 ms | 9/3 Mb/s, 40 ms each way |
  | Warm visit | 152 ms (4G 142), 3,802 B, 39 of 43 from the worker | 38 ms (4G 45), 2,558 B, 20 of 21 from the worker | The one left is `/api/apps`; the view is the kept one, then fresh |

### Feasts

Branch `web-next-feasts` from `f66a6c0`. Served at `feasts.family.<domain>/next/index.html` beside the canvas page, with the same
sign-in, API and data. No server change.

- **The page.** `apps/feasts/client/`: `feasts.blood` (state and changes), `sync.blood` (kept view and queued writes), `forms.blood`
  (editing, reading a link or photos, deleting), `cooking.blood` (steps, timers), `view.blood`. The recipe types are the shared
  `feasts` package's. `adapter.js` brings in the canvas page's photos, files, live, timers, wake lock and bell modules.
- **Offline.** The worker keeps `/api/recipes` and queues `/api/recipes/…`. Only two writes carry `X-Op`, and both are safe to
  replay: saving a recipe is a whole-recipe `PUT` (`save_recipe` upserts every field), and putting it on Groceries posts the complete
  set of needs, which replaces the trip's needs and leaves what's already checked alone. Deleting, reading a link or photos need a
  connection.
- **Tests.** `feasts_tests.blood` (6) and `tests/preview.cjs`, in Chromium and WebKit on a fresh template: signed out, access and
  denials, search, a recipe's needs and trip, live changes from Lists, edits keeping unknown fields, cooking with step ingredients,
  timers surviving a reload, two queued saves surviving an offline reload and sent in order, servings, reading a link and photos
  through a stand-in for Claude, delete with Undo and restore, and signing out dropping the queue and kept recipes.
- **Regressions.** None left offline. The worker keeps its copy and queue apart from the canvas page's, but the adapter brings
  `feasts.kept.recipes` and the canvas outbox (`feasts.outbox`) across on opening (`carry` in `web/blood-web/start.js`, C5) and then
  removes them; `feasts.kept.cooking` and `.timers` were shared already. The canvas page queues only the two writes above, both QUEUED
  here under the same paths and safe to replay, so `queued: true`. Where this page kept recipes of its own already, those stay, and a
  carried change shows once it's sent. `preview.cjs` makes a recipe and puts it on Groceries offline in the canvas page, opens this
  page still offline (the recipe, "2 waiting"), and checks the server wrote the recipe once (a trigger counts it) and the canvas keys
  are gone, in both browsers.

### Discuss

Branch `blood-web-discuss` from `d609e4b`. The canvas DistributedDiscussion keeps serving everyone at `/`; the preview is at
`discuss.<domain>/next/index.html` from `out/discuss-preview/dist` (the web folder is `distributeddiscussion`). No server change; nothing
outside `apps/discuss`, `workspace.blood` and this file changed.

- **Baseline** (`d609e4b`, fresh template `./local-db.sh billding_blood_discuss_next_template`): `node e2e/discuss.cjs` all good in Chromium
  and WebKit; `node e2e/discuss_making.cjs` all good. What it promises: their own page (a name of their own, their discussions); starting
  takes a grant (403 otherwise); joining by an invite link that's made once and used again, by ID only for members, refused for a bad or
  closed link; nothing of a discussion for anyone not in it (403 on every route); one stick at a time, whichever version has it, running
  out by the database's clock; a recording heard before it's sent, kept on the page through a dropped signal, sent straight to the bucket
  where the Scala app looks, `waiting` until cleaned; the speaker waits after a turn, and giving it back unused costs a wait once three are
  in; the episode once a turn is cleaned; a refused microphone says what to do. The canvas page keeps home and each discussion on the
  device (`distributeddiscussion.kept.*`). Writes are not queued: nothing is sent later.
- **The page:** `apps/discuss/client/discuss.blood` (state and changes, 540 lines) and `view.blood` (232): an `<h1>`, the discussions as
  links to `?talk=<id>`, sections with `<h2>`s, each turn and the episode a button with its line under it, forms with labelled fields, the
  invite as a read-only labelled field, and a `<footer>` player with the browser's own `<audio controls>`. It decodes the server's own
  `discuss.Home` and `discuss.View`, kept in state as their JSON (`Mine`, `Talk`). The addresses are the canvas page's words under `/next/`:
  `?talk=`, `?join=`, `?id=`. The wait counts down by one-second timers, one key per tick.
- **What adapter.js does** (79 lines), since blood-web has no command for it: the island writes numbered orders (`data-orders`, the last
  eight, each done once) and hears back through one hidden field. It reuses the canvas page's own modules unchanged, copied into the
  release by `build.mjs`: `web/tape.js` (the microphone), `web/live.js` (the discussion's live stream, so others' changes arrive as on the
  canvas page), `web/files.js` `sendStraight` (the recording to the bucket). What was seen is kept and recalled under the canvas page's own
  keys, so both pages share them and signing out (`start()`'s menu) clears them. It also gives the player its source (the recording as a
  blob URL: kept whole on the device by `web/files.js` `keptFile`/`fetchWhole` under the canvas player's keys and versions,
  `discuss-<id>`, so both pages share them and either plays offline, an older copy too when the newer one can't come), tells the island how many percent of what's being fetched has come (`fetching <Fetched>`, shown as the canvas page's
  "Loading… n%" beside what was pressed, T14), plays what was pressed for, shares the invite, and passes the clock's turns as props. `kept: []`: the worker keeps nothing,
  because a prefix `/api/talks/` would also catch the live stream and the audio (ranged requests), which the worker would break.
- **Tests:** `discuss_tests.blood` (9): addresses, the device's copy first then the server's (and never the other way), the countdown,
  no connection with and without a copy, 401, microphone → stick → recording, leaving asks first, a refused microphone or stick, a send
  that fails keeps the recording, a bad invite. `apps/discuss/tests/preview.cjs` (90 checks) carries every promise of `e2e/discuss.cjs`
  against the same bucket stand-in and pretend microphone (WebKit: the same WAV stand-in), plus: signed out (Sign in returns to the same
  address, `?join=` included; `/api/talks` 401), opening a discussion's address you're not in shows nothing of it, leaving a recording
  asks (Keep it, Throw it away, the stick freed), the back button, playing a turn and the episode (Chromium), the device's copy under the
  canvas keys, caches of its own, nothing of the canvas page fetched, with the server stopped a reload shows the discussion and "No
  connection" and plays the episode and a turn from the device (an older copy too, when the newer one can't come: C9), the shared menu, and signing out leaving nothing (then offline: "No connection, and this isn't on this device yet.").
  Passed 5 times in Chromium and 5 in WebKit (`PLAYWRIGHT=… DB_FROM=<template> node apps/discuss/tests/preview.cjs`, `BROWSER=webkit`).
  `blood test` 732/732, `./build.sh`, `node --test tools/apps.test.mjs` 4/4, and `node e2e/discuss.cjs` still pass.
- **Look:** `node apps/discuss/tests/shots.cjs out/compare/discuss` pairs both at 390×760 and 1180×760, their own page and a discussion
  with its episode and turns, plus the preview's name form (kept locally). Fixed while comparing: the home cards (whole width, no
  underline, the line under the card), Change and Open by ID as bordered buttons, the section label in soft plain words.
- **Changed behavior:** the player is the browser's own audio controls (seek, pause and speed are the browser's) with what's playing
  over it, in place of the canvas player bar. The first Share invite makes the link and shows it on the page; pressing it again shares or
  copies (the canvas page shares at once, falling back to a dialog). The server's invite links still lead to the canvas page (`/join/…` →
  `/?join=`); the preview takes `?join=` too. Forms open in place, not as dialogs. Leaving a recording asks in place.
- **Regressions:** on WebKit, a turn pressed may need its play control pressed too (playing starts after the press's
  handler); turn times use the reader's clock turns worked out when the page opens.
- **Handwritten JS:** `adapter.js` 79 lines (clock 9, the bridge 6, the modules and orders 15, the player 13, sharing 16, imports and
  `start()` 8), on the canvas page's `tape.js`, `live.js` and `files.js`. The canvas app's own was `app.js`, 4 lines on the shared `page.js`.
- **Shared pieces that would help:** an order channel from the island to the page (the page's side, `teller`, is shared now; the
  orders back are this app's own); device storage in blood-web; a worker that can be told to leave event streams and ranged requests alone, so a path prefix can
  be kept; media (`<audio>`) commands; the bar's icons as a shared stylesheet.

| Measure | Canvas DistributedDiscussion | blood-web DistributedDiscussion | Evidence / tradeoff |
| --- | --- | --- | --- |
| App-specific source lines | Blood 384 (`client/discuss.blood` 289, `discuss_view.blood` 95), JS 4, JSON 7 | Blood 783 (3, with package), CSS 106, HTML 30, JS 79, manifest 16, build 18; tests 146 Blood, 395 JS | The rules (`discuss/`) are shared by both and the server. The canvas page's player, forms, sheets and stage screens are shared `kit` code. |
| WASM raw / gzip | `surface.wasm` (all 17 apps) | `discuss.wasm` 376,411 / 156,849 B | `--release --opt z --lto full` |
| Cold visit, loopback | 165 ms, 1,198,466 B, 46 requests | 61 ms, 201,377 B, 21 requests | `measure.cjs current\|preview`: Chromium 131, 390×760, M1 Max, median of 5, signed in, a discussion with two turns. Readable: the topic and "Turns" on screen. |
| Cold visit, 4G | 1,651 ms | 581 ms | 9/3 Mb/s, 40 ms each way (`NET=4g`) |
| Warm visit | 147 ms (4G 157), 4,829 B, 39 of 47 from the worker | 41 ms (4G 40), 3,546 B, 18 of 22 from the worker | The requests left include the discussion itself and its live stream. Bytes are counted to 1.5 s after load, since the stream never goes idle. |

### OpenSpaces

`web-next-os` from `f66a6c0`, 2026-12-30. `92fdd71` adds the build and `6772c53` the client. Same
sign-in, grants, event, scheduler and server as the canvas page. No server changes or cutover.

- `apps/openspaces/client/` uses the shared `openspaces` types, validation, ownership decisions and local
  topic changes. Anyone signed in can look and ask to participate. Topics and activities show one unanswered
  suggestion at a time, hiding the counts. Moving and swapping send the slots that were on screen. A responsive
  grid gives each free room its own button even on a phone. Forms and confirmations replace the main view
  until saved or cancelled. `screen` and `topic` stay in the URL under `/next/index.html`.
- `public/adapter.js` supplies the page ID and clock, detects when the preview worker takes over, bridges
  `web/live.js` and geolocation through a hidden input, scrolls to the current sitting, refreshes on visibility
  and reconnect, and sends a keepalive DELETE on pagehide. Locations are never cached or queued.
- The worker keeps `/api/event` and queues topics, activities, projects and talk sign-ups. Topics update
  immediately. The other changes appear when confirmed. Draws need a connection (retrying might draw the
  following night); demo switches and location sharing also need one. As with the canvas page, retries
  have no server operation ledger: proposals use stable IDs, but a retried move can be refused as stale.
  The two versions have separate offline data. Signing out clears the preview's cache and queue without
  a pending-change warning.
- Reproduce: `PREVIEWS=0 ./build.sh`, `node apps/openspaces/build.mjs`, `node apps/openspaces/build.mjs test`,
  `./local-db.sh <template>`, then `PLAYWRIGHT=… DB_FROM=<template> node apps/openspaces/tests/preview.cjs`
  and the same with `BROWSER=webkit`. Drop the template with `node e2e/copies.cjs drop <template>`.
- 2026-12-30 | `36f1fc4` | Blood check and lint clean, 4/4 tests pass, WASM 458,236 B (186,820 gzip).
  Chromium and WebKit both passed: signed out, ask to participate, two people seeing live proposals and votes,
  rename, move, swap, handoff, activities, talks, projects, sharing and stopping a simulated location, pagehide,
  pending vote across offline reload and reconnect, demo controls, sign-out. The lead integrates and ships.

### Lists (L2)

Branch `blood-web-list`, rebased on `37ebd13`. Served at `list.family.<domain>/next/index.html` from `out/list-preview/dist`, beside the
canvas page at `/`, on the same server, sign-in and data. No server change.

- **Baseline** (fresh template `./local-db.sh billding_blood_list_next_template`): `e2e/lists.cjs`, `display.cjs`, `cart_flight.cjs` and
  `lists_sync.cjs` all good in Chromium.
- **The page.** `apps/list/client/lists.blood` (state and changes, 812 lines) and `view.blood` (409). The `list` types are kept as their
  JSON (`Held`). Every change is drawn with `list/local.blood`'s helpers and sent with `X-Op: <seed>-<n>`; ids are made the same way, with a
  fresh `crypto.randomUUID()` seed from `adapter.js` on each visit. The view has an `<h1>`, links to each list, a labelled checkbox per item,
  `<h2>` headings ("Produce, 1 left"), a fold button, the add form, and forms as `<dialog open>` sheets.
- **Sync, on the shared worker** (`next({ kept: ['/api/lists', '/api/lists/', '/api/me'], queued: […] })`):
  - A list opens from `?kept`, then from the server.
  - The server's copy replaces the screen only when nothing of this page's is in flight or waiting. Otherwise the page keeps its own
    drawing with `?keep`.
  - A `202` counts as waiting, and the page polls `?queued` every 3 s while anything waits. When the queue is empty it looks again.
  - A refusal (at once, or reported by the worker) is shown in the server's words ("Ana removed that."), drops Undo, and looks again.
  - News comes through `web.net.events` on `/api/lists/{id}/live` (`changed`).
  - **Who renamed it:** the page remembers the words it gave an item and its `rev`. A later view whose row has a higher `rev` and an
    `editedBy` that isn't this person says "Ana renamed hand soap to dish soap." (or "changed the note on…", "moved … to …").
  - It writes `?keep` only once a `?queued` answer proves the worker is in charge. The server would take a `PUT …?keep` as a rename
    (refused, 400), and would answer `?queued` with the lists array.
- **Tests:** `list_tests.blood` (8). `blood test` 754/754. `./build.sh` passes. Each suite passed twice in Chromium and twice in WebKit:
  - `tests/preview.cjs`: signed out, then the index and opening a list. Adding with pieces and the page's own ids, sent once by name, and
    amounts adding up. Ticking, the fold and Undo. Editing name, note and section, Move with Undo, remove and restore. Ana's add and a
    change straight to the tables, both coming live. Who renamed it.
    With the server stopped: ticks and adds are drawn, "2 waiting to save" is shown, and a reload while offline shows the changes. Once
    back, everything is sent once, in order. A tick on an item removed meanwhile is told "Ana removed that." and put right. Then two tabs
    over one queue, caches kept apart, and signing out dropping a waiting change ("gone" is never sent).
  - `tests/shopping.cjs`: A to Z, then a section at a time on a trip. Change section, with the section colors. The fill with the server
    stopped, Completed sections, a double Undo back to Produce. The aisle question and "Don't ask again". Move and back. Who is shopping.
    "Ana added eggs". The trip surviving a reload. Finish trip and its Undo, on the server too. Suggestions. A new Packing list with Uncheck
    all and its Undo. Rename, kind and archive with Undo, and Archived in the index. Gifts under each person. Siri: the key made and shown
    once, how-to, turned off. The heads-up on and off through a faked push registration, asked of the page's own worker (`/next/`), which is there and
    has the push handler (Playwright can't grant push).
  - `tests/queue.cjs` (the scratch check, now on the real preview): answered at once, a plain write passing straight through, 202 and
    `x-queued` 1–3 with the server stopped, kept across a reload and sent in order, a refusal told once, each op recorded once, a repeat op
    not redone, `?keep`/`?kept`, and an `EventSource` opening through the worker.
  - The other blood-web suites after the rebase (School preview and menus, Santa preview and organize, Bus, Help, Bloodwins, TRMNL, Hali,
    Highlights pilot and update) pass in both browsers. Two flakes passed on rerun: Highlights' Tab order (Chromium), and `update.cjs` in
    WebKit, which fails 1 in 4 on an untouched `origin/main` too.
- **Shared change:** `web/blood-web/sw.js` +2 lines. A GET with `Accept: text/event-stream` is never answered by the worker. Before this,
  `/api/lists/{id}/live` fell under the kept prefix `/api/lists/`, and `fresh()` awaited `cache.put` on a stream that never ends, so the
  page got no live updates. `start.js` is unchanged.
- **Look:** `node apps/list/tests/shots.cjs out/compare/list` (index, a shop A to Z, on a trip, a to-do list, and the preview's edit form, at
  390×760 and 1180×760; kept locally). Matched: the sun progress strip with its bar, section-colored cards with round ticks, notes under the
  card, ⋯ or Edit beside it, headings with "2 left" at the right, the fold with its line, the add box over the bar.
- **Changed behavior:**
  - The ⋯ sheet's choices (Move, Edit, Set aisle, Remove) are one edit form: name, note, section, aisle, Remove. A recipe is named in the
    form.
  - The aisle question is an "Aisle" button in the Undo bar, which opens a form with "Don't ask again".
  - Ticking is a native checkbox, and the Undo bar has Dismiss.
  - Other people's renames are told. The canvas page kept those silent.
  - Before the worker takes charge on a first visit, a write with no connection is not kept. It says "No connection, so that wasn't saved."
  - Signing out with the server unreachable forgets what waited, but the sign-out itself fails. The canvas page refuses offline and asks
    first when changes are pending ("1 change hasn't been saved…").
- **Motion** (branch `blood-web-list-motion`), the promises of `cart_flight.cjs` and `display.cjs`, all in Blood:
  - Checked off, the tick springs at once (`v.spring` on the box, `motion.POP`), then the card goes to its place in the open cart, or
    down to the fold's line and fades there when the cart is put away, at the canvas page's pace (0.75 s, kit's `Page.fly`). The rows,
    headings and fold around it close up (`motion.GLIDE`). Unticked, or undone, it goes back the same way, out of the fold fading in.
    On a trip, one unticked into a section not shown goes up to the heading on screen and fades.
  - Added, a row fades in where it goes; removed, it fades where it was, then what's below closes up; Undo brings it back fading in.
    Finish trip and Clear checked fade what was in the open cart together.
  - How: a shared-element move without measuring by hand. `view.blood`'s `followed` gives each row two `v.follow`s of its top within
    the `.flow` wrapper (so scrolling isn't moving): one keyed by the row, which springs to each new place, and one keyed anew each
    time the page is drawn, which is there at once. The card is drawn in its new place moved by their difference, so it starts where
    it was. A follow keyed by the row survives the row going from one list to the other, and a row not drawn (in a closed fold, or a
    section not shown) is followed at the fold or the heading, so it comes back out from there.
  - What went where is worked out in `State.moved` after every change, from `spots` before and after (`arrange` is the one layout both
    drawing and this use), so others' changes move too. Ghosts (`Moving`, never sent or kept) are drawn `inert` and `aria-hidden`: going
    to the fold or the top in a `ul.tucked` that takes no room, or gone from the list in their last place, until a timer drops them.
    Nothing waits on motion: the change is drawn and sent in the same message as before; the queue and refusals are untouched.
  - Less motion (`Env.motion`, read once on mount): no ghosts and nothing fades in; blood-web snaps the follows (`Lane.Geometry`),
    so everything is in its place at once.
  - `blood-motion.js` (blood-web's lazy motion chunk at the locked commit, SHA-256 `d95627bb…`, unchanged) is in `apps/list/public`:
    `vendor/blood-web` left it out and `tools/blood_web.mjs` doesn't copy it, and both are shared. It belongs in `vendor/blood-web`
    when another app moves. No handwritten JS was added, and `adapter.js` is unchanged: blood-web measures layout itself.
  - Tests: `blood test` 775/775, `./build.sh` passes; every suite here passed twice in Chromium and twice in WebKit. `list_tests.blood` (11, 3 of them motion: a tick sent at once while its ghost flies, removed and back, nothing moving with
    less motion). `tests/motion.cjs` (28 checks) reads each card's place and opacity every frame: into the fold, Undo out of it, into
    and out of the open cart, adding, removing (the ghost there while it fades, then gone) and Undo, a section not shown, Finish trip
    together, and with `reducedMotion: 'reduce'` each move in one frame with no ghost. `tests/frames.cjs <dir>` records both pages every
    ~50 ms checking off (into the fold, into the cart) for looking at side by side.
  - Not matched: a card keeps its section's color when ticked (the canvas page draws it white at once), a static difference from L2.
    The canvas page's Playful setting (a little bounce) isn't read. The cart fill is still the CSS transition. `list.wasm` grew to
    587,728 B raw, 233,470 B gzip (+34 KB, +14 KB); the motion chunk is 1,380 B gzip.
- **Regressions:**
  - Closed since: the warning before signing out, the Update button, looking when shown again (`start.js`), Ctrl/Cmd+Z for Undo
    (`v.on_shortcut`), and "Open <recipe>" in an item's form, a link to Feasts through the bar's address for it (`data-app`, in
    `start.js`; it says so when the person isn't let into Feasts).
  - The bar now uses the canvas page's icons alongside the labels. `tests/shopping.cjs` and `tests/preview.cjs` check all seven actions by accessible name.
  - None left offline (C7). The worker keeps its copy and queue apart (`list-next-*`), but the adapter brings the canvas page's across on
    opening (`carry` in `web/blood-web/start.js`) and then removes them: `list.kept.lists` as the kept `/api/lists`, each `list.kept.view
    <id>` as `/api/lists/<id>` (both drawn with that page's own changes in), and `list.outbox` into the worker's queue under each change's
    canvas id as `x-op`. That's safe: every path the canvas page queues (`/api/lists…`, `/api/items/…`, `/api/trips/…`) is QUEUED here,
    with the same bodies, and the canvas outbox already sent that id as `X-Op`, so the server does a change once even if the canvas page's
    try had reached it (L1). `list.kept.known <id>` (suggestions) stays: this page asks the server for those, never `?kept`. Where this
    page kept a list of its own already, that stays, and a carried change shows once it's sent. `preview.cjs` ticks flour and adds pears
    in the canvas page offline, opens this page still offline (pears, "2 waiting to save"), and checks a trigger saw exactly one update
    and one insert once the server is back, and that the canvas keys are gone, in Chromium and WebKit.
- **Handwritten JS:** `adapter.js` 59 lines: the seed (3), `start()` (1), bringing the canvas page's copies and queue across (`carry`, 8), and the heads-up through its own worker, `/next/` (subscribe and
  unsubscribe, answered through the hidden `heard` field, 30). The canvas app's own was `app.js` 34 lines.

  | Measure | Canvas Lists | blood-web Lists |
  | --- | --- | --- |
  | App-specific lines | Blood 957 (`lists.blood` 678, `lists_view.blood` 227, `list_siri.blood` 52), JS 34, JSON 7 | Blood 1,232 (3 files, with package), CSS 151, HTML 30, JS 41, manifest 16, build 15; tests 109 Blood, 543 JS |
  | WASM raw / gzip | `surface.wasm` (all apps) | `list.wasm` 553,828 / 219,269 B (`--release --opt z --lto full`) |
  | Cold, loopback | 174 ms, 1,203,784 B, 47 requests | 51 ms, 256,071 B, 27 requests |
  | Cold, 4G | 1,661 ms | 534 ms |
  | Warm | 147 ms (4G 151), 9,272 B, 39 of 47 from the worker | 43 ms (4G 41), 2,967 B, 25 of 27 from the worker |

  `apps/list/tests/measure.cjs current|preview` (`NET=4g`): Chromium 131, 390×760, M1 Max, median of 5, signed in, a shop of twelve items.
  Readable means Apples and Eggs are on screen. Both pages keep a stream open, so bytes are counted to 1.5 s after readable.
- **Left:** cutover (not authorized). A shared sign-out hook for pending changes. Recipe links. `blood-motion.js` into `vendor/blood-web`. A highlight post (needs a pushed
  commit).

### Lines

Branch `web-next-lines` from `f66a6c0`. `node apps/lines/build.mjs` builds `out/lines-preview/dist` for
`lines.<domain>/next/index.html`, beside the canvas page at `/`. No server changes.

- The library offers all eleven plays to anyone. Signed-in readers can paste a private script, correct a
  refused draft, open it and confirm deletion. The preview worker keeps the plays with the release and
  the library and opened scripts separately under `lines-next-data`. Saving and deleting need a connection.
- The preview reuses `lines/` for parsing, parts, scene ranges, hints and cues. It keeps the existing
  `play`, `mine`, `as`, `view`, `from` and `to` parameters. Arrow keys, Home and End move among speeches;
  the cue scrolls into view. A tap reveals a word. Read cues skips directions and waits for the reader.
- Differences: the form and confirmation appear in the page, the settings scroll horizontally on a phone,
  and manually stepping stops speech. Hint buttons size to the hint, so revealing a word can rewrap a line.
  The whole selected range is in the DOM; maximum-size private scripts haven't been profiled.
- `adapter.js` (56 lines) starts the shared menu and worker, reports connectivity and visibility, scrolls
  to the requested block, runs speech synthesis and removes a deleted script from the worker's cache.
- Evidence: 4 Blood tests, `blood check` and `blood lint` on `apps/lines/client`; `apps/lines/tests/preview.cjs`
  passed in Chromium and WebKit on disposable copies of a migrated template. These include another account
  denied access, server-down reload, an unopened play offline, deletion and sign-out cleanup. Tests drive
  speech callbacks with a stand-in; device voices and sound output remain unverified. The existing
  `e2e/lines.cjs` passed in Chromium.

### Vault

Branch `vault-next`. `node apps/vault/build.mjs` builds `out/vault-preview/dist`. Vault is in `tools/switched.mjs` from the start
(the owner's call, 2026-12-31): the new page is the app at `/`, the canvas page at `/old/`. No server changes.

- Everything the canvas page did: signed out, not let in, setting up a fingerprint, unlocking and locking (any 423 locks the page and
  closes a viewer); the timeline by month in Mountain time, square lazy thumbnails, More, and looking again every 240 s (5 s while a clip
  is cut, and when the page is shown again); Add and Camera through the resumable upload, with pause, resume and cancel, and unfinished
  uploads resumed with the same file; a photo from its signed original, a video streamed in `web/film.js`, Previous/Next and the arrow
  keys; a looped part saved as a clip, with rows while it's cut or failed; Share (share sheet, clipboard, else shown to copy), Shared
  links and Stop sharing; Delete, Trash and Restore; files from the Android share sheet, offered once unlocked and then forgotten.
- Bridged: the island (`apps/vault/client`) holds every state and screen. `adapter.js` runs what it orders in `#bridge` (an `Order`
  per job, whose `data-n` goes up each time) with the canvas page's modules unchanged: `passkey.js`, `thumbs.js`, `files.js`,
  `photos.js` (`hold`, `showPhotos`, `sharedIn`), `film.js`, and hears back through a hidden `heard` field.
- Shared changes: `web/sending.js` is page.js's "send these files" loop, now used by both pages. `web/parts/share-in.js` answers
  `/share-in` in every worker (the canvas one and each blood-web one), so the share target works whichever page is the app.
- Privacy: the worker keeps the page's own files only (`kept: []`), so no `/api/vault` answer or bucket link is cached; videos are
  streamed with `stream: true`; the page blurs while hidden; locking or signing out forgets what was shown. The suite checks the caches.
- Differs: forms are dialogs over everything, so they can be answered over a viewer; the wording and layout are simpler; the bar says
  "Camera" (its name for a screen reader is "Take photo or video").
- Retired: `e2e/vault.cjs` (the canvas page's UI, with API checks mixed through it). The server's own parts stay checked by
  `e2e/multipart.cjs` and `e2e/vault_clips.cjs`; the passkey origin and challenge checks, share-link rate limits and `/s/` pages that
  suite also covered are now only in the server's Blood tests, where they have any.
- Evidence: 10 Blood tests; `apps/vault/tests/preview.cjs` passes in Chromium (56 checks) and WebKit (53). In WebKit the passkey
  is a stand-in phone in Node, and the share sheet's files are checked as far as the worker keeping them: Playwright's WebKit can't
  put a file in IndexedDB from the page, and registers no worker on a page with the stand-in.

## Later milestones (each requires separate approval)

1. **School:** baseline `client/school.blood` and `server/school.blood`. Prove authenticated
   typed reads, persisted menus, account isolation and sign-out cleanup. Exercise Android
   share links, menu import progress, failure and reconnect without duplicate imports.
   Decide how to handle offline import requests. Repeat the comparison and pause.
2. **Lists:** start with `kit/sync.blood` and existing Lists tests. Specify operation IDs,
   revisions, durable storage, acknowledgements and compatible upgrades before implementing.
   Resolve concurrent edits to the same field and delete-versus-edit with the user.
   Test two devices, offline restarts, Undo, retries after lost replies, stale reads,
   rejected writes, revoked access and old clients with pending changes. Repeat and pause.
3. **Remaining apps:** refresh `server/apps.blood` and `FOUNDATION.md`. Prioritize from
   measured results. Add a checklist and explicit approval for each app. Keep native media,
   drawing and device integrations where replacing them would lose functionality.

Before any approved cutover, document old and new cache/storage compatibility, rollback,
monitoring and a way to preserve pending offline edits. Test rollback on disposable data.
Keep the old build available until rollback is verified and removal explicitly approved.

## Upgrade: blood-web `dev` and Blood 0.0.28 (shipped 2026-12-31)

From blood-web `84b9859` with our `runtime.patch`, on Blood 0.0.26, to blood-web `dev` at `6c5bf35`, on Blood 0.0.28, unpatched.
The checklist, task by task, is `BLOOD_WEB_UPGRADE.md`.

- **What an app hears is in `listen`.** `draw` only draws. Fetch answers, the address, timers, shortcuts and streams are `Subs`
  declared in `App.listen(s, mut sub)`, each under the same condition it had in `draw`. Apps are `web.App.from(name, init, draw, on)`
  with `.on_mount` and `.listen`, and the page calls `web.host.dispatch_prod(app(), …)`.
- **Fetches keep their names.** blood-web now answers a fetch by its `RequestId`. `apps/asked` keeps each one under a key and turns
  every answer into one `.Asked` message, which `on` sends on as the old one (`heard_as` where a key names state).
- **The opening address** isn't sent as a route; each app reads `env.path` and `env.query` in `mount`.
- **Names:** `Part`→`App`, `Reply`/`FetchErr`→`Response`/`NetError`, `FetchOptions`→`Request`, `PointerEv`→`PointerEvent` (with
  `kind`), `main_el`→`main`, `web.Empty`→`()`. Tests use `web.TestApp` and `s.asked.sent()`, since `Cmds` is private now.
- **Blood 0.0.28:** each `Grant` names its `source`; blood-mcp `2044feb` and blood-jwt `d39b8dd`. TLS and crypto are services the
  server and runner provide: `tls.Unaudited` and `crypto.Unaudited`, the same Blood TLS as before. The owner chose these over AWS-LC
  for now.
- **Decided by the owner:** a Blood test that can only count a focus (it can't read which command went out) is enough; the browser
  suites check where the keyboard lands.

## Handoff log

Append `date | task | commit or branch | checks and evidence | decision or blocker | next`.

| Date | Task | Reference | Checks and evidence | Decision or blocker | Next |
| --- | --- | --- | --- | --- | --- |
| 2026-12-29 | P0 | `plan-blood-web` from `63a75e4` | Reviewed app inventory, upstream README, build and Highlights suite; `blood --version` 0.0.19 | Plan only; compatibility untested | Await authorization for H1 |
| 2026-12-29 | H1 | `blood-web-highlights` from `857193a` | 0.0.26 beside 0.0.19, default unchanged; counter in Chromium and WebKit (`runtime_smoke.cjs`); `./build.sh` passes; Git dep locks | Pilot authorized (H1–H6). Runtime can't read `?show=`/`?screen=` | Ask the user how to handle URLs, then H2 |
| 2026-12-29 | H1 decisions, H2 | `blood-web-highlights` | the user chose a patched vendored runtime for URLs and `pointerType`; `apps/highlights/tests/current.cjs` 27/27, `e2e/highlights.cjs` passes, `measure.cjs current` recorded | Current list buttons have truncated accessible names | H3 preview build |
| 2026-12-29 | H3–H6 | `948f79a` | `pilot.cjs` passes in Chromium and WebKit, `update.cjs` passes, `reader_tests.blood` 6/6, `e2e/highlights.cjs` and `./build.sh` pass, clean rebuild byte-identical, measurements in the table | Recommend continuing after four revisions (H6) | The user's review |
| 2026-12-29 | R1 | `59f7fb8`, `2278cc3` (v235) | `blood test` 679/679, `./build.sh`, `linux.sh` binaries start in the image, `e2e/all.cjs` on a fresh database matches 0.0.19 (only `dance`, which needs Scala data), pilot suites pass in Chromium and WebKit | Repository on 0.0.26; machine default unchanged. Fixed a stateless MCP `initialize` regression | Ask about R2 |
| 2026-12-29 | R2 | anomalyco/blood-web#66 | Upstream `blood test` 75/75, JS suites pass, new routing test fails on `dev` | The user chose an upstream PR, keeping our patch until it's released | Ask about R3 |
| 2026-12-29 | R3 | `main` | `pilot.cjs` (Chromium and WebKit) and `update.cjs` pass, `e2e/all.cjs` unchanged, `web/dist` diff checked | The user chose to share the existing menu JS | Ask about R4 |
| 2026-12-29 | R4 | `main` | LTO sizes measured; `e2e/all.cjs`, pilot suites and WebKit spot checks match the old build | The user chose to install LLD 23 and switch what passes: `client.wasm` and the pilot | Report; School needs approval |
| 2026-12-30 | S1–S4 | `blood-web-school` from `cba840c` | `preview.cjs` and `menus.cjs` pass in Chromium and WebKit; `school_tests.blood` 8/8; `blood test` 687/687; `e2e/all.cjs` only `dance`; Highlights pilot output byte-identical after the shared build | The user approved School and asked to continue into other apps if able; offline imports match today's app. Four decisions made without the user, listed under *Resume here* | S5 measure, S6 compare |
| 2026-12-30 | S5–S6 | `main` | `measure.cjs` both builds (loopback and 4G), `shots.cjs` pairs at 390/1180/1728; `preview.cjs` 3/3 in Chromium and WebKit, `menus.cjs` both; Highlights suites, `e2e/school*.cjs`, `highlights`, `install` pass | Recommend continue; revisions: a shared worker and adapter, and upstream asks for visibility and `now_ms` | The user's review of S6; meanwhile (a) and (b) under *Next* |
| 2026-12-30 | S6 revision 1 | `main` | School `preview.cjs`, `menus.cjs`, Highlights `pilot.cjs`, `update.cjs` pass in Chromium and WebKit | One shared worker and start script for blood-web pages | Lists L0: the sync specification and its questions |
| 2026-12-30 | L0 | `main` | Mapped Lists sync from the code (outbox, ids, replays, conflicts, Undo, versions, untested cases) | Proposed op ids, revisions, `uncheck-all` with ids, versioned bodies, a `/next/` preview; four questions for the user | The user answers L0 and reviews S6 |
| 2026-12-30 | L1 (server) | `main` | `e2e/lists_sync.cjs` 15/15, `blood test` 687/687, `e2e/all.cjs` all but `dance` | Named writes done once, revisions, removal wins and says who, Uncheck all by ids; canvas outbox sends `X-Op` | L2, the page |
| 2026-12-30 | Bloodwins | `main` | preview 46 checks in Chromium and WebKit; `blood test` 696/696; canvas `bloodwins.cjs` | Blood Wins side by side at /next/ | Santa, Help, Bus from their workers; then TRMNL, Hali |
| 2026-12-30 | L2 queue, Santa, Bus, Help | `main` | scratch queue check in both browsers; School and Highlights suites in both; Santa, Bus, Help previews in both; `blood test` 723/723 | The shared worker queues named writes; three more apps side by side | Lists page; TRMNL and Hali from workers; Discuss, Lines |
| 2026-12-30 | TRMNL | `main` | preview 82 checks in Chromium and WebKit; canvas `trmnl.cjs`; `blood test` 733/733 | TRMNL settings side by side at /next/ | its offline queue on the shared worker |
| 2026-12-30 | Hali, TRMNL queue | `main` | Hali preview 109 checks, TRMNL 90, both in Chromium and WebKit; canvas suites; `blood test` 744/744 | Hali side by side; TRMNL changes wait offline | Lists page, Sayings, Discuss |

| 2026-12-30 | Sayings | `blood-web-sayings` | preview 93 checks 3× in Chromium and WebKit; 9 client tests; `blood test`, `./build.sh`, `e2e/sayings.cjs` | Adds and deletes queue in the shared worker; photos need a connection; not pushed | Review, then merge with the other branches |
| 2026-12-30 | Previews live; Sayings, Discuss, Lists | `main` | all ten preview suites (and Lists shopping/queue, Santa organize, School menus, Highlights pilot) in Chromium and WebKit; `blood test` 772/772; `e2e/all.cjs` all but `dance` (known) and `highway` (passes alone) | Every finished preview served at /next/ with links both ways | Paused for the user |
| 2026-12-30 | Bus wheel and motion, Lists motion | `main` | every preview suite in Chromium and WebKit (32 runs, 6 at a time, 86 s); `blood test` 779/779; `e2e/all.cjs` all but `dance` | A real time wheel, sliding rides and the swipe hint in Bus; rows that spring and fly to the cart in Lists; the motion runtime shared | Paused; then the faster test loop |
| 2026-12-30 | Faster test loop | `main` | `e2e/all.cjs` all 84 runs at 8 at a time: only `dance` (known); `--changed` picks checked by hand on 13 kinds of change; `tools/apps.test.mjs` 4/4 | Previews in the runner in both browsers, `--changed`, rerun-once flakes; 150 s for everything, seconds for one app | Paused for the user |
| 2026-12-30 | Checklist | `main` | — | Resume point rewritten as an ordered checklist; Highlights at /next/ designed | A new session picks up at item 1 |
| 2026-12-30 | Highlights at /next/, step 1 | `main` | Highlights Blood tests 7/7; `pilot.cjs` both browsers; `update.cjs` (WebKit flake passes on rerun) | Addresses keep the page they are on; posts fetched beside the page | The build at /next/ |
| 2026-12-30 | Highlights at /next/, step 2 | `web-highlights-next` from `f66a6c0` | `blood test` 780/780, `blood check`, `./build.sh`, `node e2e/all.cjs --changed` 85/86 (known `dance`; `list/preview` passed on rerun), all six Highlights runs good | Both directions, address and offline reload; pilot retained. #66 open; #71 awaiting API decision | Feasts |
| 2026-12-30 | Lines, OpenSpaces, Feasts; shared regressions and polish | `web-next-integration` | `blood test` 794/794, `blood check`, `./build.sh`, `node e2e/all.cjs` 91/92 (known `dance`; `feasts/preview@webkit` and `bus/preview` passed on rerun) | 14 apps at /next/; Update button, push in both workers, shared bar CSS, Lists sign-out warning and Playful motion, Discuss offline audio, Bus time flight and swap shadow | Dance |
| 2026-12-30 | Dance at /next/ | `web-next-dance` | `blood test` 797/797, `./build.sh`, `node e2e/all.cjs` 93/94 (known `dance`; `hali/preview`, `feasts/preview`, `bus/preview` passed on rerun) | 15 apps at /next/; Dance reuses the canvas controller and stage modules | Physics, Traffic (page only, if at all); warnPending for the queuing apps |
| 2026-12-30 | Sign-out warning for every queuing preview | `main` | Feasts, Sayings, TRMNL and OpenSpaces previews in Chromium and WebKit (8 runs, all good); the warning checked directly | `warnPending` in four more adapters; a highlight post on Feasts' trip | Physics, Traffic, if at all; #71 |
| 2026-12-30 | Traffic's small roads; looking again when shown | `web-next-pt` from `0da4a5c` | `blood test` 802/802, `./build.sh`, `node e2e/all.cjs` 94/96 (known `dance`; `at_once` "stops when told to" failed twice, passed alone) | 16 apps at /next/; Physics stays; every preview looks again when shown or back online | Per-app regressions: Sayings live updates, form focus |
| 2026-12-30 | Lists: Open recipe in Feasts, Ctrl/Cmd+Z | `web-next-pt` | `list/preview` in Chromium and WebKit, `node e2e/all.cjs --changed` | links into another app go through the bar (`data-app`) | Sayings live updates, form focus |
