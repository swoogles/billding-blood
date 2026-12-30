# Moving the apps to blood-web

## Resume here

**Status: Highlights pilot authorized (H1–H6); H1 and H2 done.**

**Authorization (2026-12-29, the user):** start and complete H1–H6, side by side, keeping the
existing app operational. Limits: no production traffic switch, no removal of the existing
implementation, no School work, without further approval. Ask architectural questions one
at a time. Present the before-and-after comparison for review at H6.

**Next: H3**, the opt-in preview build. Both URL decisions under H1 are made.

**Last completed: H2.** **Active work:** H3–H4, branch `blood-web-highlights`
from `857193a`, worktree `../bb-blood-web`. **Blockers:** none.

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
- [ ] **H3 — Isolate the preview.** Add an opt-in build for `apps/highlights/` with
  `highlights.wasm`, the pinned runtime and the existing generated JSON. Serve only on a
  separate local origin with independent service worker scope and caches. Keep preview
  artifacts outside production `web/dist`. Record exact build, serve, test and cleanup
  commands here. Verify the preview never loads `client.wasm` and production output
  never references the pilot. A clean checkout must reproduce both builds.
- [ ] **H4 — Implement the reader.** Render one post and the index with semantic headings,
  links, buttons and selectable code. Preserve syntax colors, source links, navigation,
  keyboard and swipe gestures, Share and its fallback, and access to the common app menu.
  Keep `?show=<id>` and `screen=all`, browser history, wraparound and scroll behavior.
  Test missing IDs, empty or malformed data and load failure. Prefer responsive CSS to
  measuring text. Check long code, zoom, focus order, reduced motion and screen reader
  output. Document any changed behavior and any handwritten JS.
- [ ] **H5 — Prove offline use and upgrades.** Cache the shell, runtime chunks, fonts,
  WASM and content together. After an online visit, stop the server, reload a deep link,
  reopen the app and navigate all posts. Test an interrupted update and recovery after
  reconnect. Ensure the previous complete version remains usable. Confirm the original
  app, installation metadata and TRMNL preview still work independently.
- [ ] **H6 — Compare and stop for review.** Run both suites against the same content.
  Include the existing 390×760, 1180×760 and 1728×960 screenshot cases. Verify the
  accessibility tree and keyboard paths without relying on canvas-specific selectors.
  Fill in the table, list regressions, and recommend continue, revise or stop. Keep the
  old implementation intact. Do not start School or change production routing.

### Comparison record (fill at H2 and H6)

Record both SHAs, toolchains, browser, hardware, network settings and commands. Use
the same device and compression. Measure five cold and five warm runs per build; report
median time from navigation to the visible title and code. Keep measurement scripts
reproducible. Distinguish the shared client download from its incremental cost when cached.

| Measure | Current | Pilot | Evidence / tradeoff |
| --- | --- | --- | --- |
| App-specific source lines and files by language | pending | pending | exclude generated files |
| Shared code, tooling and total maintained lines | pending | pending | separate pilot overhead from demonstrably removable code |
| Handwritten JS and browser adapters | pending | pending | count framework runtime separately |
| Files touched for the same small view change | pending | pending | describe the change |
| WASM raw/gzip bytes and total network transfer | `client.wasm` (shared by all 17 apps) 4,346,800 / 1,669,229 B. Cold 1,798,221 B in 39 requests; warm 1,972 B (38 of 39 from the worker) | pending | cold and warm |
| Time to readable content | Loopback: cold 161 ms, warm 147 ms. 4G: cold 2,131 ms, warm 145 ms | pending | cold and warm |
| Screenshots, keyboard, accessibility, URLs and sharing | pending | pending | list differences |
| Offline reload, update recovery and TRMNL | pending | pending | commands and pass/fail |

Require working offline behavior, preserved public contracts and a demonstrably simpler
app. Explain any size, speed or usability regression before recommending adoption.
No percentage target has been agreed. A smaller app that moves equivalent complexity
into custom infrastructure needs another review.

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
