# blood-web tasks, one at a time

Pieces of the blood-web migration (`BLOOD_WEB_PLAN.md`), each written so it can be done without knowing the rest. Do one task, then
stop. If you were given a task ID (such as `T4`), that's yours. If not, claim one as rule 1 says.

**How work ships.** A worker does a task and gets it to READY (`node tools/ship.mjs check`). A reviewer, a stronger model, reads the
diff and looks at the screenshots, and if it's right runs `node tools/ship.mjs ship`, which checks it again on the newest `main`
(the suites it can break; `ship --all` for every one), in a worktree that stays warm (`../bb-ship`), pushes, deploys and confirms production is healthy. Several approved branches ship as one with
`node tools/ship.mjs ship task-T4 task-T5 …`: one check and one deploy for all of them, falling back to one at a time if it fails. In OpenCode, `/blood-web-tasks` does all of it: the session's
model reviews and ships, and hands tasks to the `blood-web-task` agent (`.opencode/agents/`, which names the model tasks run on). Run
it again any time; it picks up READY branches and open tasks.

When these tasks were written every app had two pages: a canvas one at `/` and the blood-web one at `/next/`. The canvas client is
gone now (2026-12-31): each app's page is its blood-web one, at `/`, built from `apps/<app>/`. Mentions of the "current page" and
`web/page.js` in the tasks below are history.

## Rules for every task

1. **Claim your task by making its worktree**, from the newest `main`, and work only there. Making the branch is the claim: git
   refuses a branch that already exists, so two agents can't both have one task.
   ```sh
   cd /Users/bfrasure/Repositories/billding-blood
   git fetch origin main
   git worktree add -b task-T4 ../bb-task-T4 origin/main     # T4 here stands for your task's ID
   cd ../bb-task-T4
   ```
   With no task given: go down "The tasks" in order, skip any not marked **open**, and run that `git worktree add` for each until one
   works. "a branch named 'task-T…' already exists" means another agent has it; try the next. If none works, report "no task left"
   and stop. The branch and folder keep the ID as written (`task-T4`, `bb-task-T4`); the database has it in lowercase (`bb_task_t4`).
2. **Step 0: check the gap is real.** Open the new page and read its code. If it already does what the task asks, write that in the
   app's section of `BLOOD_WEB_PLAN.md`, mark the task **done (already)** here, commit, and go on to step 6.
3. **Change what the task needs.** The files a task lists are where to start, not a fence. If the right fix is in a shared file
   (`web/blood-web/`, `tools/`, `e2e/`), make it there, so every app gets it; `ship.mjs check` runs every suite a shared file can break,
   so a change that breaks another app is caught. Don't change `server/` unless the task says so.
4. **Never:** switch any app's `/` to its new page or remove a current page; touch the `billding_blood` database; push to `main` or
   deploy yourself (the reviewer ships); use `git stash`; put secrets, real names or family details in code, tests or commits (test
   people are `ana@example.com` and the like); reply on GitHub. Anything on "Needs the owner" at the bottom is out of bounds.
5. **Look at what you made.** Run the app's suite with `SHOTS=out/shots` and open the screenshots (the `read` tool shows images). Take
   the same view of the current page (its canvas suite in `e2e/`, with `SHOTS=`) and compare. Fix what looks wrong. If you can't see
   images, say so in your report, and say which screenshots the reviewer should look at.
6. **Get to READY.** Commit, then run `node tools/ship.mjs check` (a few minutes). It rebases you on the newest `main`, then runs
   `blood test`, `./build.sh` and, on its own database, every browser suite your change can break, in both browsers
   (`e2e/all.cjs --changed`). The reviewer's `ship` runs all of them. If it stops, read what it says
   and the log it names, fix, commit, run it again. Keep going until it says READY; after five failed rounds on the same problem,
   report what's in the way instead.
7. **Report**, as "What to report" says, and stop.

### Tools

- Blood: `~/.blood/bin/blood` (0.0.28, from `workspace.blood`). Don't change which Blood the machine uses.
- Set these for every browser test:
  ```sh
  export PLAYWRIGHT=/Users/bfrasure/Repositories/bb-blood-web/out/browser-tests/node_modules/playwright
  export MCP_CLIENT=/Users/bfrasure/Repositories/blood-foundation/out/mcp-client/node_modules/@modelcontextprotocol/client
  ```
- WebKit is `BROWSER=webkit`. Never set `BROWSER` to an empty string.

### A database of your own

Never touch `billding_blood`. Make one named for your task (`t4` here stands for yours, in lowercase), use it, drop it at the end:
```sh
./local-db.sh bb_task_t4                 # once
DB_FROM=bb_task_t4 node apps/<app>/tests/preview.cjs
node e2e/copies.cjs drop bb_task_t4      # when you're done
```

### Build and test one app

```sh
mkdir -p out && PREVIEWS=0 ./build.sh > out/build.log 2>&1   # once, and again after pulling; must end with exit 0
node apps/<app>/build.mjs test                                # the app's Blood tests
node apps/<app>/build.mjs                                     # the app's page
DB_FROM=bb_task_t4 node apps/<app>/tests/preview.cjs                  # Chromium
BROWSER=webkit DB_FROM=bb_task_t4 node apps/<app>/tests/preview.cjs   # WebKit
```
`all good` at the end means it passed. `SHOTS=out/shots` saves the suite's screenshots; look at them. Known flaky suites pass when run
again: `feasts/preview@webkit`, `list/preview@webkit`, `highlights/update@webkit`.

While you work, `PREVIEWS=1 ./build.sh` then `DB=bb_task_t4 node e2e/all.cjs --changed` runs only the suites your change can
break, in a few minutes. No suite is allowed to fail. `ship.mjs check` runs the same ones at the end, on a clean build;
`ship.mjs check --all` runs every suite.

### Blood mistakes the compiler will catch, and the fix

- `{ p => .Went(p) }` given to `sub.route`: the closure takes its argument by `move`, so write `{ move p: Place => .Went(move p) }`.
- `e.value` inside `v.on(web.INPUT) { e => … }`: write `e.value.clone()`.
- `.enumerate()` doesn't exist on `Vec`: write `for i in 0..all.len() { … all[i] … }`.
- `catch { SomeError { .. } => … }` on an enum: write `?? fallback` instead.
- `no impl of web.Wire for State`: the island's state must be saveable; add `@derive(web.Wire)`, or write `impl web.Wire` as
  `apps/traffic/client/traffic.blood` does.

### What to report

The branch and commit; READY (quote `ship.mjs check`'s last lines) or what's in the way; what you changed and why, in a few sentences;
which screenshots show it, and what you saw in them; anything you weren't sure of. Say plainly if something failed or was skipped.

## The patterns the tasks use

- **Moving focus into a form when it opens.** `c.focus(id)` in the app's `on`, where `id` names the field by the `key:`s from the
  top of the island down: `web.Id.root().child("sheet").child("form").child("code")`. TRMNL does this:
  `apps/trmnl/client/trmnl.blood`, `first_of` (about line 412) and `.Open(p) => { … c.focus(first_of(s.open)) }` (about line 441).
  In the browser test: `await until('the field has focus', () => p.evaluate(() => document.activeElement?.name === 'text'))`.
- **Closing on Escape.** In the app's `listen`, only while the form is open: `if s.sheet != .Closed { sub.shortcut("Escape", .Close) }`
  (Help, `apps/help/client/help.blood`, `listen`). A shortcut is skipped while the keyboard is in a field unless it says
  `web.ShortcutOptions { ignore_inputs: false }` (Hali's). Its Blood test: `app.shortcut("Escape")` on a `web.TestApp`. In the test: `await p.keyboard.press('Escape')`, then wait until the form is gone.
- **An icon on a bar button.** A 24×24 stroked SVG string drawn with `v.html(web.Html.trusted(ICON))` inside the button, with
  `aria-hidden="true"` and `stroke="currentColor"`, and the button keeping its words. See `LIST_ICON` in `apps/hali/client/view.blood`
  (about line 75). Match the shape of the current page's icon from a screenshot of it (`SHOTS=` on the app's canvas suite in `e2e/`).
- **Telling the island something from the page's JS.** Each `adapter.js` that needs it has a `tell('…')` that fills a hidden field
  the island listens to. Copy what's already in that app's adapter; don't make a new mechanism.

## The tasks

Easy ones first. Each says which files it may change.

### T1 Hali: forms take focus and close on Escape (**done**)
- Files: `apps/hali/client/*.blood`, `apps/hali/tests/preview.cjs`.
- Every form that opens (each button that shows one) puts focus in its first field; Escape closes it, as Cancel does.
- Test: for at least one form, focus is in the field after opening, and Escape closes it.
- Afterwards, remove "A form doesn't move focus into its first field, nor close on Escape." from "### Hali" in the plan.

### T2 Santa: forms take focus (**done**)
- Files: `apps/santa/client/*.blood`, `apps/santa/tests/preview.cjs`.
- Each form that opens puts focus in its first field, and the page scrolls it into view (focusing does that by itself).
- Test: after opening the wish-list form and one other, focus is in the first field.
- Afterwards, remove "forms don't move focus or scroll into view" from "### Santa" in the plan.

### T3 School: the add form takes focus (**done**)
- Files: `apps/school/client/*.blood`, `apps/school/tests/preview.cjs`.
- Opening the add form puts focus in its field.
- Afterwards, remove "The add form doesn't move focus into its field." from the School record (search the plan for it).

### T4 Discuss: say when the live stream is reconnecting (**done**)
- Files: `apps/discuss/client/*.blood`, `apps/discuss/public/adapter.js`, `apps/discuss/public/discuss.css`, `apps/discuss/tests/preview.cjs`.
- The current page says `Reconnecting · others' changes may be missing` while its stream is down (`web/page.js`, `showStatus`, about
  line 177). `listen`'s `away` is called with `true` when the stream drops and `false` when it's back.
- `adapter.js` has `listen({ changed: …, away: () => {} })`. Make `away` tell the island whether it's away (as `changed` tells it of a
  change), and show those words in a `role: "status"` element while it is. OpenSpaces tells its island of `away`:
  `apps/openspaces/public/adapter.js`.
- Test: with the server stopped (`down()` from `e2e/harness.cjs`), the notice shows; after `up()` it goes.
- Afterwards, remove "no \"reconnecting\" notice from the live stream" from "### Discuss" in the plan.

### T5 TRMNL: check what works offline (**done**, mostly checking)
- Files: `apps/trmnl/tests/preview.cjs`, and only if a change is needed `apps/trmnl/client/*.blood`.
- The plan says showing a screen now and photo messages need a connection, but `apps/trmnl/build.mjs` queues `/api/show` and
  `/api/message`. With the server down, press Show now and send a text message; bring it back; check each reached the server.
- If they work, add those checks to the test and correct "### TRMNL". If they don't, report what happens; don't fix it.

### T6 Lists: icons on the bar (**done**)
- Files: `apps/list/client/view.blood`, `apps/list/public/list.css`.
- Each bar button gets the current page's icon (pattern above). The words stay; tests that find buttons by name must still pass.
- Afterwards, remove "The bar has words but no icons." from "### Lists (L2)".

### T7 Help: icons on the bar (**done**)
- As T6, for `apps/help/client/view.blood` and `apps/help/public/help.css`, and the line in "### Help".

### T8 Discuss: icons on the bar (**done**)
- As T6, for `apps/discuss/client/view.blood` and `apps/discuss/public/discuss.css`, and the line in "### Discuss".

### T9 Help and Lists: notifications through the new page's own worker (**done**, medium)
- Files: `apps/help/public/adapter.js`, `apps/list/public/adapter.js`, their `tests/preview.cjs`.
- Both subscribe through the current page's worker: `navigator.serviceWorker?.getRegistration('/')`. The new page's worker now
  handles pushes too (`web/parts/push.js` is at the top of every `sw.js`), and Hali already uses `getRegistration('/next/')`.
  Switch both to `/next/` as Hali does, and remove Help's "open Help at `/` once" message.
- Playwright can't grant push, so the tests can only check that the button is there and that nothing errors. Say so in the report.
- Afterwards, correct the notification lines in "### Help" and "### Lists (L2)".

### T10 Sayings: "Sending photos…" (**done**, medium)
- Files: `apps/sayings/client/*.blood`, `apps/sayings/tests/preview.cjs`.
- The current page says `Sending photos…` while photos upload (`web/page.js`, about line 345, `say('Sending photos…')`).
- Show the same words in a `role: "status"` element while photos upload, and take it away when they're done or fail.
- Afterwards, remove "No \"Sending photos…\" toast." from "### Sayings".

### T11 One shared link from a page's JS to its island (**done**, hard)
- Help, Bus, Discuss and Sayings each wrote a hidden-field bridge in `adapter.js` (`tell('…')` filling a field the island listens
  to). Make one in `web/blood-web/start.js` (with a matching helper the islands can use), move all four onto it, and delete their
  copies. Every one of their suites must still pass; that's the test.
- Afterwards, take it off "Left" in the plan's "Resume here".

### T12 Shared bar and button CSS (**done**, medium)
- Each `apps/*/public/*.css` repeats the bar and button rules. Move what's the same into `web/blood-web/bar.css` (already loaded by
  every page), and leave in each app only what differs. Compare screenshots of every app before and after (`SHOTS=`): nothing may
  move.

### T13 Bus: a press while a ride slides (**done**, hard)
- A press while a ride is still sliding (about 0.3 s) lands where the ride is, not where it's going ("### Bus" in the plan).
  Make it land where the ride is going, and test it in `apps/bus/tests/`.

### T14 Discuss: "Loading… n%" while a turn loads (**done**, medium)
- The current page shows how much of a turn or episode has loaded (`web/files.js` reports progress). Show the same in the new page.

### T15 Dance: its own state apart from the canvas client (**done**, hard)
- `dance.wasm` is 935 KB because `apps/dance/client` carries the whole canvas `client` package ("### Dance" in the plan). Move what
  the island needs out of `client` so the island doesn't depend on it. Measure the size before and after; every Dance suite must pass.

### T16 Flaky suites (**open**, medium: `at_once`, `hali/preview` and one of `list/preview`'s and `feasts/preview@webkit`'s page error done; the rest left, below)
- Done: `at_once`. The browser kept a connection open that it had sent nothing on, and Blood 0.0.26's http drain keeps such a
  connection until `drain_ms` (5 s, the test's limit). The test closes its pages before timing the stop; it's off `ALLOWED_TO_FAIL`.
- Done: `hali/preview` ("and their phone is told"): opening the page has the calendars looked at, which raced the admin asking to
  be told. The admin asks first now.
- Done: `list/preview` "nothing kept of who was here": a kept read answered after signing out made `list-next-data` again.
  `web/blood-web/sw.js` opens the cache before asking now, for every app; the test holds a read on a lock to show it.
- `e2e/all.cjs` now prints how a flaky suite failed the first time, and a page error says after which check it came.
- Done: `feasts/preview@webkit` "Importing a module script failed" (2 in 4, then 0 in 14): it came while `web/bar.js` sent the
  stranger to `/ask`. blood-core imports `blood-net.js` when the island first asks, and nothing catches that failing on a page that
  leaves. `tools/blood_web.mjs` gives every island `data-bw-feat="net"` now, so blood-boot loads it beside the WASM, where a failure
  is caught (Bus and Lists say `net,motion`).
- Left: `feasts/preview@webkit` once in 18 stopped at "Edit the title, steps and notes" just after "queue drained": no dialog came
  (cause not found). `highlights/update@webkit` and `list/preview@webkit` passed 4 of 4 here, so nothing was found for them yet;
  `list/preview@webkit` had "told who renamed it since" once in 10, and "the recipe it is for" once in 10 more. `bus/preview` passed 20 of 20.
  (`help/preview` is on its own branch.) `tools/ship.mjs` reruns a failed suite twice by itself, so they slow shipping rather than block it.
- Take one at a time: run it 10 times (`for i in $(seq 10); do DB=… node e2e/all.cjs <suite>; done`), find why it fails, and fix
  the cause (in the test or the page), not by waiting longer. Then run it 10 more times.

## The cutover: every new page becomes its app (approved 2026-12-30; done 2026-12-31, the canvas client removed)

The owner approved making each app's `/next/` page its main app at `/`, then removing the canvas client ("### Cutover authorized" in
the plan). The lead switches each app when its checks pass; workers build what that needs. Physics stays as it is (no new page). Traffic's
3D highway stays at `/`: it's its own WebGL page, not drawn by the canvas client; only its 2D scenes have a new page.

### C1 Traffic: "New version" only where there is one (**done**, easy; since replaced: Traffic's scenes have one page, Switching)
- Files: `web/bar.js` (`otherVersion`) or `web/apps/traffic/highway.js`, `apps/traffic/tests/preview.cjs` or `e2e/highway.cjs`.
- The 3D highway at `/` shows "New version", which goes to the 2D scenes at `/next/`. Show it on Traffic only on a canvas `?scene=`
  page, never on the highway. Test both: the highway has no such link; a `?scene=` page has one, to the same scene at `/next/`.

### C2 The switch, built once for every app (**done**, hard: `tools/switched.mjs`, tested by `e2e/switch.cjs` until it was retired; see "### Switching an app (C2)" in the plan)
- Files: `tools/` (`site.mjs`, `previews.mjs`, `blood_web.mjs`), `web/blood-web/`, the server's static routing in `server/` if it needs
  it, `e2e/` (`versions.cjs` and a new suite).
- One setting per app (a list in one place) says its new page is its main app. For such an app: its new page is served at `/` (with its
  worker scoped to `/`); `/next/…` sends to the same place at `/`, keeping what's after `?`; its canvas page stays at `/old/` for rollback,
  with no "New version" link anywhere; the bar's "Current version" link goes. Taking it off the list puts everything back as it is now.
- The handover between workers: the new page's worker takes over the canvas worker's scope and deletes the canvas page's caches
  (not its `localStorage`: C3 reads that). A device that comes back after a rollback must get the canvas page again, not a stale cache.
- Tests (a new `e2e/` suite, on a copy of the database, never `billding_blood`): with one app switched, `/` is the new page and works
  offline after one visit; `/next/?x=1` lands on `/?x=1`; `/old/` is the canvas page; then switch it back on the same browser profile
  and check `/` is the canvas page again, offline too. Do it for an app with a worker of its own and push (Help) and one without (School).
- Switch no app in this task: the list stays empty. Write in the plan how to switch and how to roll back.

### C3 Offline data comes across: the shared part, and Bloodwins (**done**, medium)
- Done: `carry({ app, cache, kept, queued })` in `web/blood-web/start.js` (its comment says how to use it); Bloodwins carries its
  two races. C4–C7: call it from the adapter and open the island after it (`.then(() => import('./blood-boot.js'))`, and drop the
  page's `blood-boot.js` script), as `apps/bloodwins/public/adapter.js` does.
- Files: `web/blood-web/` (a small shared helper), `apps/bloodwins/`, its suites.
- Some new pages keep their offline copies and waiting changes apart from the canvas page's (each app's "Regressions" in the plan).
  When the new page first opens, it reads the canvas page's kept copy and its waiting changes (`web/outbox.js` keys, `<app>.kept.*`),
  puts the waiting ones into its own queue so they're sent once, and then clears the canvas keys. Never send a change twice; a change
  the server already has is safe to replay only where the plan says so (check each).
- Test: make a change offline in the canvas page, open the new page still offline, see it there and waiting; go online; the server has it
  exactly once, and the canvas keys are gone.

### C4 Offline data comes across: Santa (**done**, medium) — as C3, on its shared helper, for `apps/santa/`. `santa.kept.view` is `/api/home`'s own answer, so it goes in unchanged; nothing queued.
### C5 Offline data comes across: Feasts (**done**, medium) — as C3, for `apps/feasts/` (it queues writes: check each is safe to replay).
### C6 Offline data comes across: TRMNL (**done**, medium) — as C3, for `apps/trmnl/`. Its copy and queue come across (the canvas
page queues only `PUT /api/config`, safe to replay); `carry` gained `mend`, which lays the waiting settings over the copy.
### C7 Offline data comes across: Lists (**done**, medium) — as C3, for `apps/list/` (operation ids and revisions: plan's L0).

### C8 Help: the 3D moves (**done**, hard)
- Files: `apps/help/`, and `web/apps/help/depths.js` used as it is if possible.
- The canvas page's 3D moves (`depths.js`, WebGL) aren't in the new page ("### Help", Regressions). Bring them, as Hali brought its film
  player: the island says what to show, and `depths.js` draws it, unchanged. Less motion and no WebGL fall back to what's there now.
  Screenshots of both pages at the same moments; the lab (`?lab=1`) may stay out.

### C9 Discuss: playing offline (**done**)
- Files: `apps/discuss/`.
- The new page plays turns and the episode only online; the canvas page keeps each whole on the device (`web/files.js`). Do the same,
  under the canvas page's own keys, so both pages share them. Test: play a turn and the episode, go offline, reload, both still play.

### Switching (the lead does these, when each app's pieces are in)
- **Wave 1 done:** Highlights, School, Sayings, Lines (at `/`; their canvas pages at `/old/`).
- **Wave 2 done** (v318, 2026-12-31): Bloodwins, Santa, Feasts, TRMNL, Lists, OpenSpaces, Bus, Hali. Their canvas suites are gone;
  the previews' checks of data coming across from the canvas page (C5–C7) were cut once switched, as the owner allowed.
  `e2e/next.cjs`'s `moved()` returns the page to where it was, and the previews' sign-out waits ask the server.
- **Wave 3:** Help and Discuss switched (their canvas suites `help` and `discuss` are gone). Still to do:
  - **Dance:** switched (2026-12-31; the canvas page at `/old/`). Its canvas suites (`dance*`, `stage*`) are gone, with
    `switch` and `versions`, which needed an app that wasn't switched; `apps/dance/tests/carried.cjs` keeps a short set of their
    promises, as the owner chose ("### Dance" in the plan).
- **Traffic's scenes done** (not through `SWITCHED`, as the 3D highway stays at `/`): the blood-web page at `/next/` is the only
  scenes page. The highway's link and any canvas `/?scene=…` go there with the same scene (`web/apps/traffic/app.js`); neither page
  offers another version (`ONLY` in `web/bar.js`). The canvas suite `traffic` is gone; `traffic/preview` and `highway` cover both.
- **Vault:** switched with its new page (`apps/vault`, branch `vault-next`; see "### Vault" in the plan). Its canvas suite `vault` is
  gone; `/share-in` is answered by every worker (`web/parts/share-in.js`).
- **The canvas client is gone** (2026-12-31, branch `canvas-gone`): `client/`, `surface.wasm`, `web/page.js` and the canvas pages,
  `web/vendor` (Blood's canvas host), the `/old/` pages and the bar's "New version"/"Current version". Every app's blood-web page is
  built straight to its `/` (`tools/main_page.mjs`, which replaced `tools/switched.mjs`; nothing to switch back to), Traffic's still at
  `/next/` beside the highway. `/next/?x` still lands on `/?x`. The migration is done.

## Needs the owner

Not tasks for anyone yet; ask first.
- Upstream blood-web #71 (`Env.now_ms`) and #66 (the runtime patch): no replies to maintainers without the owner.
