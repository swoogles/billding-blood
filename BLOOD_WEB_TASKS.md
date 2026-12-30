# blood-web tasks, one at a time

Small, separate pieces of the blood-web migration (`BLOOD_WEB_PLAN.md`), each written so it can be done without knowing the rest.
Do one task, then stop. If you were given a task ID (such as `T4`), that's yours. If not, claim one as rule 1 says. The lead agent
merges, runs everything and ships.

In OpenCode, `/blood-web-tasks` (`.opencode/commands/`) has the session's model lead, handing tasks to the `blood-web-task` agent
(`.opencode/agents/`, which names the cheaper model the tasks run on).

Every app has two pages: the current one at `/` (drawn on a canvas, `client/`, `web/apps/<app>/`) and the new one at `/next/`
(blood-web, `apps/<app>/`). These tasks are only about the new one. The current page is the reference for how things should behave.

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
2. **Change only the files the task lists**, plus the task's line in this file and the app's section in `BLOOD_WEB_PLAN.md`. If you
   need to change anything else (another app, `web/`, `server/`, `tools/`, `e2e/harness.cjs`), stop and say why in your report.
3. **Step 0 is always: check the gap is real.** Open the new page and read its code. If it already does what the task asks, write that
   in the app's section of `BLOOD_WEB_PLAN.md`, mark the task **done (already)** here, commit, and stop.
4. **Commit on your branch. Don't push, don't deploy, don't merge.** Don't use `git stash`.
5. **No secrets, real names or family details** in code, tests or commits. Test people are `admin@example.com`, `ana@example.com` and
   the like.
6. **Stop and report instead of guessing** when: a test fails before you've changed anything; the same compiler error comes back after
   three tries; the task needs a server change; or the task turns out bigger than it says.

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
again: `bus/preview`, `feasts/preview@webkit`, `hali/preview`, `list/preview`, `highlights/update@webkit`, `at_once`.

Before you report, also run `PREVIEWS=1 ./build.sh` and then `DB=bb_task_t4 node e2e/all.cjs --changed`. Only `dance` is allowed to
fail (it always does).

### Blood mistakes the compiler will catch, and the fix

- `{ _ => .Undo }` given to `v.on_shortcut` or `v.on_route`: the closure takes its argument by `move`, so write `{ move _k => .Undo }`.
- `e.value` inside `v.on(web.INPUT) { e => … }`: write `e.value.clone()`.
- `.enumerate()` doesn't exist on `Vec`: write `for i in 0..all.len() { … all[i] … }`.
- `catch { SomeError { .. } => … }` on an enum: write `?? fallback` instead.
- `no impl of web.Wire for State`: the island's state must be saveable; add `@derive(web.Wire)`, or write `impl web.Wire` as
  `apps/traffic/client/traffic.blood` does.

### What to report

The branch and commit; what you changed in a sentence or two; the last lines of each test run (both browsers, and `--changed`);
anything you weren't sure of. Say plainly if something failed or was skipped.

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

### T1 Hali: forms take focus and close on Escape (**open**)
- Files: `apps/hali/client/*.blood`, `apps/hali/tests/preview.cjs`.
- Every form that opens (each button that shows one) puts focus in its first field; Escape closes it, as Cancel does.
- Test: for at least one form, focus is in the field after opening, and Escape closes it.
- Afterwards, remove "A form doesn't move focus into its first field, nor close on Escape." from "### Hali" in the plan.

### T2 Santa: forms take focus (**open**)
- Files: `apps/santa/client/*.blood`, `apps/santa/tests/preview.cjs`.
- Each form that opens puts focus in its first field, and the page scrolls it into view (focusing does that by itself).
- Test: after opening the wish-list form and one other, focus is in the first field.
- Afterwards, remove "forms don't move focus or scroll into view" from "### Santa" in the plan.

### T3 School: the add form takes focus (**open**)
- Files: `apps/school/client/*.blood`, `apps/school/tests/preview.cjs`.
- Opening the add form puts focus in its field.
- Afterwards, remove "The add form doesn't move focus into its field." from the School record (search the plan for it).

### T4 Discuss: say when the live stream is reconnecting (**open**)
- Files: `apps/discuss/client/*.blood`, `apps/discuss/public/adapter.js`, `apps/discuss/public/discuss.css`, `apps/discuss/tests/preview.cjs`.
- The current page says `Reconnecting · others' changes may be missing` while its stream is down (`web/page.js`, `showStatus`, about
  line 177). `listen`'s `away` is called with `true` when the stream drops and `false` when it's back.
- `adapter.js` has `listen({ changed: …, away: () => {} })`. Make `away` tell the island whether it's away (as `changed` tells it of a
  change), and show those words in a `role: "status"` element while it is. OpenSpaces tells its island of `away`:
  `apps/openspaces/public/adapter.js`.
- Test: with the server stopped (`down()` from `e2e/harness.cjs`), the notice shows; after `up()` it goes.
- Afterwards, remove "no \"reconnecting\" notice from the live stream" from "### Discuss" in the plan.

### T5 TRMNL: check what works offline (**open**, mostly checking)
- Files: `apps/trmnl/tests/preview.cjs`, and only if a change is needed `apps/trmnl/client/*.blood`.
- The plan says showing a screen now and photo messages need a connection, but `apps/trmnl/build.mjs` queues `/api/show` and
  `/api/message`. With the server down, press Show now and send a text message; bring it back; check each reached the server.
- If they work, add those checks to the test and correct "### TRMNL". If they don't, report what happens; don't fix it.

### T6 Lists: icons on the bar (**open**)
- Files: `apps/list/client/view.blood`, `apps/list/public/list.css`.
- Each bar button gets the current page's icon (pattern above). The words stay; tests that find buttons by name must still pass.
- Afterwards, remove "The bar has words but no icons." from "### Lists (L2)".

### T7 Help: icons on the bar (**open**)
- As T6, for `apps/help/client/view.blood` and `apps/help/public/help.css`, and the line in "### Help".

### T8 Discuss: icons on the bar (**open**)
- As T6, for `apps/discuss/client/view.blood` and `apps/discuss/public/discuss.css`, and the line in "### Discuss".

### T9 Help and Lists: notifications through the new page's own worker (**open**, medium)
- Files: `apps/help/public/adapter.js`, `apps/list/public/adapter.js`, their `tests/preview.cjs`.
- Both subscribe through the current page's worker: `navigator.serviceWorker?.getRegistration('/')`. The new page's worker now
  handles pushes too (`web/parts/push.js` is at the top of every `sw.js`), and Hali already uses `getRegistration('/next/')`.
  Switch both to `/next/` as Hali does, and remove Help's "open Help at `/` once" message.
- Playwright can't grant push, so the tests can only check that the button is there and that nothing errors. Say so in the report.
- Afterwards, correct the notification lines in "### Help" and "### Lists (L2)".

### T10 Sayings: "Sending photos…" (**open**, medium)
- Files: `apps/sayings/client/*.blood`, `apps/sayings/tests/preview.cjs`.
- The current page says `Sending photos…` while photos upload (`web/page.js`, about line 345, `say('Sending photos…')`).
- Show the same words in a `role: "status"` element while photos upload, and take it away when they're done or fail.
- Afterwards, remove "No \"Sending photos…\" toast." from "### Sayings".

## For the lead only

Not for these tasks: they change shared files, need a decision, or need the owner.
- One shared link from the page's JS to an island, replacing the hidden-field bridges in Help, Bus, Discuss and Sayings.
- Shared bar and button CSS (`web/blood-web/bar.css`) taking over what each app's CSS repeats.
- Bus: a press while a ride slides lands where it's going.
- Discuss: "Loading… n%", and turns kept on the device to play offline.
- Dance: its own state apart from the canvas `client` package (935 KB today).
- Moving offline copies and queued changes between each app's two pages, and rollback: needed before any app's `/` changes,
  which needs the owner's approval for each app.
- Upstream blood-web #71 (`Env.now_ms`) and #66 (the runtime patch): tell the owner before replying to a maintainer.
