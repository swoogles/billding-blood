# Moving the apps to blood-web

## Resume here

**Status: H1–H6 done. The user approved the recommendation (2026-12-29): make revisions R1–R4
before School, asking about each one first. R1–R4 are done. School has not started.**

**Authorization (2026-12-29, the user):** start and complete H1–H6, side by side, keeping the
existing app operational. Limits: no production traffic switch, no removal of the existing
implementation, no School work, without further approval. Ask architectural questions one
at a time. Present the before-and-after comparison for review at H6.

**Next: report R1–R4 to the user and wait.** School (Later milestones, 1) needs its own approval. Open
follow-ups: watch blood-web#66, and when it merges, drop the runtime patch
(`apps/highlights/vendor/blood-web/README.md`). School still needs its own approval. No routing change or
removal is authorized.

**Last completed: R4.** **Active work:** none. **Blockers:** none.

**Pilot commands** (from the repository root; Playwright from `out/browser-tests`):
- Build: `node apps/highlights/build.mjs` → `out/highlights-preview/site` (uses Blood 0.0.26
  by path and Rust's LLD 16; sets `BLOOD_WASM_LD` itself). Blood tests: `node apps/highlights/build.mjs test`.
- Serve: `node apps/highlights/serve.cjs [port]` (127.0.0.1:8791, its own origin and worker scope).
- Test: `PLAYWRIGHT=out/browser-tests/node_modules/playwright node apps/highlights/tests/pilot.cjs`
  (`BROWSER=webkit`, `SHOTS=<dir>`), `…/tests/update.cjs`, `…/tests/current.cjs` (the
  current app on the shared checks), `…/tests/measure.cjs current|pilot` (`NET=4g`).
- Clean up: `rm -rf out/highlights-preview`. Nothing outside `out/` is written; no database is used.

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
