# blood-web tasks, one at a time

Pieces of the blood-web migration (`BLOOD_WEB_PLAN.md`), each written so it can be done without knowing the rest. Do one task, then
stop. If you were given a task ID (such as `T4`), that's yours. If not, claim one as rule 1 says.

**How work ships.** A worker does a task and gets it to READY (`node tools/ship.mjs check`). A reviewer, a stronger model, reads the
diff and looks at the screenshots, and if it's right runs `node tools/ship.mjs ship`, which checks it again on the newest `main`
with every browser suite, pushes, deploys and confirms production is healthy. Several approved branches ship as one with
`node tools/ship.mjs ship task-T4 task-T5 …`: one check and one deploy for all of them, falling back to one at a time if it fails. In OpenCode, `/blood-web-tasks` does all of it: the session's
model reviews and ships, and hands tasks to the `blood-web-task` agent (`.opencode/agents/`, which names the model tasks run on). Run
it again any time; it picks up READY branches and open tasks.

Every app has two pages: the current one at `/` (drawn on a canvas, `client/`, `web/apps/<app>/`) and the new one at `/next/`
(blood-web, `apps/<app>/`). These tasks are about the new one. The current page is the reference for how things should behave.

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

- Blood: `~/.blood/bin/blood` (0.0.26). Don't change which Blood the machine uses.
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
break, in a few minutes. Only `dance` is allowed to fail. `ship.mjs check` runs the same ones at the end, on a clean build;
`ship.mjs check --all` runs every suite.

### Blood mistakes the compiler will catch, and the fix

- `{ _ => .Undo }` given to `v.on_shortcut` or `v.on_route`: the closure takes its argument by `move`, so write `{ move _k => .Undo }`.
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
  `apps/trmnl/client/trmnl.blood`, `first_of` (about line 382) and `.Open(p) => { … c.focus(first_of(s.open)) }` (about line 411).
  In the browser test: `await until('the field has focus', () => p.evaluate(() => document.activeElement?.name === 'text'))`.
- **Closing on Escape.** In `draw`, only while the form is open: `v.on_shortcut("close", "Escape") { move _k => .Close }` (Help,
  `apps/help/client/view.blood` about line 394). In the test: `await p.keyboard.press('Escape')`, then wait until the form is gone.
- **An icon on a bar button.** A 24×24 stroked SVG string drawn with `v.html(web.Html.trusted(ICON))` inside the button, with
  `aria-hidden="true"` and `stroke="currentColor"`, and the button keeping its words. See `LIST_ICON` in `apps/hali/client/view.blood`
  (about line 86). Match the shape of the current page's icon from a screenshot of it (`SHOTS=` on the app's canvas suite in `e2e/`).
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

### T12 Shared bar and button CSS (**ready**, medium)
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

## Needs the owner

Not tasks for anyone yet; ask first.
- Switching any app's `/` to its new page, and moving offline copies and queued changes between the two pages with a tested rollback.
- Upstream blood-web #71 (`Env.now_ms`) and #66 (the runtime patch): no replies to maintainers without the owner.
