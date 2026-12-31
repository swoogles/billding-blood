# Moving to blood-web `dev` and Blood 0.0.28, one task at a time

**Approved (2026-12-31, the owner):** move every app off blood-web `84b9859` (and its `runtime.patch`) to blood-web `dev`, which has
no releases or tags, so we pin a commit. Pin `6c5bf35a295272aa863b7b6f11ff21ebdbd56eaa` unless a task says to move it.
That `dev` needs Blood **0.0.28**, so the whole repository moves from 0.0.26 too. This file is the checklist; it's written so each
task can be done by an agent that knows nothing else. Tasks are marked **open**, **ready** (done, waiting for review), **landed**
(on `bw-upgrade`) or **shipped**.

**Resume here:** read "Where it stands" at the bottom, then the first task that isn't **shipped**.

## Why it's a port and not a bump

blood-web renamed its API and moved everything that isn't drawing out of `draw`:

- Fetches, routes, timers and shortcuts were declared in `draw` (`v.on_fetch`, `v.on_route`, `v.after`, `v.on_shortcut`). Now they
  are `Subs` in an `App.listen(s, mut sub)` function, and a fetch returns a `web.RequestId` that `sub.response(id) { r => … }` matches.
- Names: `Part`→`App`, `Reply`/`FetchErr`→`Response`/`NetError`, `FetchOptions`→`Request`, `Bundle` and `abi.serve`→`host.dispatch*`.
- The JS runtime gained `blood-host.js` and the readable files changed. Everything our `runtime.patch` did is upstream now: routes
  carry `location.search` (`blood-net.js`), `Env.path`/`query`/`now_ms` are filled on open, and pointer events carry `kind`.
- Blood 0.0.28: a fetched package's caps need a `Grant` with `source:`, and TLS and crypto are services a caller must provide
  (`needs { tls.Tls }`, `needs { crypto.Crypto }`). James Ward's `blood-mcp` and `blood-jwt` have 0.0.28 commits.

What it cost to find out (2026-12-31, worktree since removed): with the toolchain and pin moved and the grants fixed, `blood pkg lock`
passed. `blood check` then failed in every `apps/*/client` (names, above) and, with the apps left out of the workspace, in
`server/db.blood` (8), `runner/main.blood` (7), `server/mail.blood` (4), `server/dance_publish.blood`, `server/main.blood`,
`server/multipart_tests.blood`, and in `blood-mcp`/`blood-jwt` at their old pins (all TLS/crypto service wiring).

## How the work flows

Everything lands on one branch, **`bw-upgrade`** on `origin`, never on `main`, until the last task ships it. While apps are being
ported, the ones not yet done are left out of `workspace.blood`'s `members` and out of the build (U3 sets that up), so the workspace
always compiles and every landed app stays tested.

1. **Claim** a task by making its worktree from the newest `bw-upgrade`. Making the branch is the claim: git refuses one that exists.
   ```sh
   cd /Users/bfrasure/Repositories/billding-blood
   git fetch origin bw-upgrade
   git worktree add -b task-U7 ../bb-task-U7 origin/bw-upgrade     # U7 stands for your task
   cd ../bb-task-U7
   ```
   No task named: go down "The tasks" in order and take the first **open** one whose "after" tasks are all **landed**. "A branch named
   'task-U…' already exists" means someone has it; try the next. None: report "no task left".
   (U0 has no `bw-upgrade` to start from: it starts from `origin/main` and makes the branch.)
2. **Do the task.** Follow the recipe it points to. Change only what it needs; a fix that belongs in a shared file goes there.
3. **Check** (all must pass; see "Checks"). Look at the screenshots of every app you touched, in both browsers.
4. **Land** it yourself, if you're the reviewer, or mark it **ready** in this file and report, if you're a worker:
   ```sh
   git fetch origin bw-upgrade && git rebase origin/bw-upgrade     # then the checks again if anything came in
   git push origin HEAD:bw-upgrade                                  # refused if bw-upgrade moved: fetch, rebase, check, push
   ```
   Then mark the task **landed** here (in the same push or the next), and remove the worktree and branch.
5. **Never:** push to `main` or deploy (only U21 does); touch the `billding_blood` database; use `git stash`; reply on GitHub; put
   secrets or real people in code, tests or commits (test people are `ana@example.com` and the like).

### Tools

- Blood: `~/.blood/bin/blood`. It follows `workspace.blood`'s `toolchain`; 0.0.28 is installed. Don't change the machine's default.
- Browser tests need:
  ```sh
  export PLAYWRIGHT=/Users/bfrasure/Repositories/bb-blood-web/out/browser-tests/node_modules/playwright
  export MCP_CLIENT=/Users/bfrasure/Repositories/blood-foundation/out/mcp-client/node_modules/@modelcontextprotocol/client
  ```
- The upstream source: `git clone https://github.com/anomalyco/blood-web.git` into
  `/private/var/folders/zt/njscslss17s3d40tknrjc1640000gn/T/opencode/blood-web` (once) and `git checkout 6c5bf35`. Read
  `pkg/web/app.blood`, `subs.blood`, `cmd.blood`, `types.blood`, `view.blood`, `host.blood`, and `examples/` there. When the
  compiler names something unknown, grep for it there before guessing.

### Checks

```sh
mkdir -p out
./local-db.sh bb_task_u7 > out/db.log 2>&1                     # once; your task's id in lowercase
~/.blood/bin/blood test > out/test.log 2>&1; tail -1 out/test.log          # failed=0 refused=0
./build.sh > out/build.log 2>&1; echo $?                                     # 0
DB=bb_task_u7 SHOTS=out/shots node e2e/all.cjs <app>/                       # every suite of your app, both browsers: "all good"
node e2e/copies.cjs drop bb_task_u7                              # at the end
```
U2 and U3 run `DB=… node e2e/all.cjs` (everything built). A suite that fails once and passes when run again by itself is flaky
(`BLOOD_WEB_TASKS.md`, T16); say which in your report. Never weaken a test to make it pass.

### Report

Branch and last commit; the checks' last lines, quoted; what you changed, in a few sentences; anything in the recipe that was wrong
or missing (fix it in this file in the same commit, so the next task has it); what you weren't sure of. Say plainly what failed.

## The recipe for one app

Do these in order in `apps/<app>/client/`. School (U4) is done first by a stronger model and is the worked example: read its diff
(`git log --oneline origin/bw-upgrade -- apps/school`) before starting yours.

1. **Into the build.** Add `"apps/<app>/client"` to `workspace.blood`'s `members`. That is the whole "into the build" step: `tools/members.cjs`
   reads `members` (one place) and feeds the build (`tools/main_page.mjs`, `tools/previews.mjs`, `tools/apps.mjs`) and the browser
   runner (`e2e/affected.cjs`), so the app is built and tested as soon as its client is a member — there is no separate list to edit.
   In `apps/<app>/client/package.blood`, the `web` dep's `rev` becomes `6c5bf35a295272aa863b7b6f11ff21ebdbd56eaa`, and add
   `Dep { name: "asked" }` (step 3) if the app fetches; then `blood pkg lock`. The whole workspace loads together, so until the app
   compiles `blood test` refuses everything: use `blood check apps/<app>/client` while porting. Runtime files load lazily by the island's `data-bw-feat` (`net`, `motion`, `host`): if the suite shows a
   page error about importing `blood-host.js` (as `blood-net.js` once did in WebKit), the app's `index.html` names `host` too. `blood check apps/<app>/client` now shows what to change.
2. **The island.** `pub fn part() -> web.Part<State, Msg, P>` becomes `pub fn app() -> web.App<State, Msg, P>`, built with
   `web.App.from(name, init, draw, on)`, then `.on_mount(mount)` and `.listen(listen)`. `islands`/`web.Bundle` go. The export:
   `pub fn bw_call(op: u32, h: u64, arg: u32, input: [u8], mut out: [u8]) -> u64 { web.host.dispatch_prod(app(), op, h, arg, input, mut out) }`,
   with `true` added last for an app that springs (`v.spring`, `v.bind`: Lists, Bus): `…, mut out, true) }`. Named arguments are
   refused (`motion: true` fails the build with `inferred struct literal .{ ... } (or labeled call argument): expected bool`). Write it as one chain, as School does:
   `web.App.from("school", init, draw, on).on_mount(mount).listen(listen)`. `web.Empty` is gone: the props type is `()`, and a page
   that writes no `data-bw-props` gets `()` (blood-web decodes empty props as the default). So `init(move _p: web.Empty)` becomes
   `init(move _p: ())`, and a test's `init(web.Empty {})` becomes `init(())`. (Or drop `init` and use `web.App.new(name, draw, on)`,
   which needs `State: Default`.) An app that declares nothing (no `mount`, no `listen`: Dance) is `web.App.from(name, init, draw, on)` alone.
3. **Fetches.** Every `c.fetch("key", url, web.FetchOptions { … })` becomes a fetch through the shared `asked` helper (U1), which keeps
   the key: `s.asked.fetch(mut c, "key", web.Request.get(url))` or `web.Request.post_json(url, value)`, `.put_json`, `.delete`,
   `web.Request.post(url, .Form(f))`. A function that fetched with only `c` in hand now needs `mut s` (or `mut s.asked`) too. A method chosen at run time (Discuss's
   `change`, from a `web.Method` value) builds the request as a struct, `web.Request { method, url: path.clone(), body: if body.is_empty() { .None } else { .Json(body.clone()) } }`,
   then `s.asked.fetch(mut c, key, move req)`; `web.Request.post(url, .Json(s))` takes a body already encoded. Keep `.Json` even for an empty body when the old `FetchOptions` sent one (Santa's `change`). A request that sent headers too (OpenSpaces' `X-Op`) sets its `headers` field in that struct.
   `c.abort("key")` becomes `s.asked.abort(mut c, "key")` (U10 added it to `asked`): it cancels each fetch under that key still in flight.
   The aborted fetch still answers (`.Err(.Aborted)`), so its arm ignores that as it did before, and its flight stays until then. A
   `State` rebuilt from scratch (`s = State { … }`, as Help's sign-out does) takes `asked` out first with `std.mem.take(mut s.asked)` and
   puts it back in: otherwise the answers still in flight come back with no key and are dropped.
   A `FetchOptions` with headers is `web.Request.with_header(web.Request { method, url, body: .Json(body) }, "X-Op", op)` (Feasts'
   `send`). Two headers chain, the second wrapping the first: `web.Request.with_header(move write, "X-Made-At", made)` (Sayings' `send`).
   `put_json` and `post_json` take their value by value, so a body that's a field of `s` is written as the literal,
   `web.Request { method: .Put, url, body: .Json(std.json.encode(s.held.book.view)) }`, which sends the same bytes (Feasts' `keep`).
4. **Out of `draw`, into `listen`.** Write `pub fn listen(s: State, mut sub: web.Subs<Msg>)`. Every `v.on_fetch("key") { … }` becomes
   one `asked.Reply` arm of `s.asked.listen(mut sub) { … }`, handled in `on` by `s.asked.handle`; `v.on_route { … }` → `sub.route { … }`;
   `v.after(key, wait, msg)` → `sub.after(key, wait, msg)`; `v.on_shortcut(id, key) { … }` → `sub.shortcut(key, msg, …)` (read its
   signature: it takes the message, not a closure); `web.net.events(mut v, key, url, o) { … }` → `sub.events(key, url, o) { … }`.
   A test can't read `Subs` for shortcuts or routes (its declarations are private): it fires them on a `TestApp` (`app.shortcut(key)`,
   `app.emit_route(path)`) and checks the state and `app.navigations()`. Highlights' `listen` keeps the screen's own `if`s:
   `if s.load == .Ready { if s.place.all { sub.shortcut("Escape", .Close) } else if s.post() is .Some(_) { … } }`.
   A declaration that was inside an `if` in `draw` keeps the same `if` in `listen`: it's declared only while the condition holds
   (School: `if s.load == .Ready { sub.after("again-${s.looks}", …) }`). Element events (`v.on(web.POINTER_DOWN)`, `v.on_click`, a
   drag's `v.on(web.POINTER_MOVE)` while it's on) are the view's and stay in `draw`: only what the page hears (routes, fetches,
   streams, timers, shortcuts) moves. A `draw` helper that declared a timer, as Bus's `trip` did, is reached by the same conditions
   in `listen` (`if s.screen == .Trip && s.peek { sub.after("peek", …) }`).
   **The address the page opened on is no longer sent as a route.** The old `runtime.patch` sent it; upstream fills `web.Env` instead
   (`env.path` is `location.pathname`, `env.query` is `location.search` *with* its `?`). So an app with `v.on_route` also reads it in
   `mount`, which needs `env` (not `_env`), `mut s` and `mut c`: `on(mut s, .Went(Place.of("${env.path}${env.query}")), mut c)`, or
   `web.Route.parse<Place>("${env.path}${env.query}")` for a `Route` with no helper. A route type that has its own `parse` (OpenSpaces' `Place`) reads it as `on(mut s, .Went(Place.parse("${env.path}${env.query}") ?? Place {}), mut c)`. Without this, School's share-in test failed
   ("the share is read false"). Put a test on it (School's "a share in the address the page opened on waits to be read").
   A `State` that derives `web.Wire` keeps deriving it with `asked` in it: `Asked` derives Wire too (Santa's and Trmnl's do).
   A fetch with headers is the struct form, `web.Request { method, url, body, headers }` (Trmnl's `tell`, whose `x-op` header says
   which change may wait); `headers` is a `Vec<(str, str)>` the struct form takes as it is.
   The `asked` shape, to copy into the app (`apps/asked` is the helper; `Asked.handle` forgets the answered id and returns `(key, result)`):

   ```blood
   // listen — every on_fetch key funnels into one arm; the key travels inside the `Reply`.
   pub fn listen(s: State, mut sub: web.Subs<Msg>) {
       s.asked.listen(mut sub) { move reply => .Asked(move reply) }
   }

   // on — drop the id, then send the reply on as the message its old on_fetch made, so the old arms (and tests) stay.
   .Asked(reply) => {
       let (key, result) = s.asked.handle(move reply)
       match key {
           "posts" => on(mut s, .Loaded(move result), mut c),
           "lunch" => on(mut s, .Got(move result), mut c),
           _ => {},        // an id the app didn't ask — unreachable, but keep the match total
       }
   },
   ```

   Every reply now arrives, even for a key whose `on_fetch` sat inside an `if` in `draw` that no longer held: if an old arm relied on
   that to ignore a late answer, it checks the state itself now. Vault's `on_fetch("original-$id")`, declared only while that photo was open, became a
   `heard_as(key, showing, result) -> Option<Msg>` that turns a key into its message and answers `.None` for a photo no longer open:
   one function for every key is also the easy way to write a key made of parts (`"original-$id"`, Vault's `Did.key()`s).
   A key that names the state it was asked in (Santa's look, `"exchange-${s.run.changes}"`, which a later change overtakes) gets that
   state passed to the same function: `heard_as(key, s.run.changes, move result)`, whose last arm is
   `_ => if key == "exchange-$changes" { .Some(.Looked(move r)) } else { .None }`. When the key's condition is more than one field (OpenSpaces' `where-N` only while `!s.locating`, `demo-N` only while `!s.changing_demo`), pass the whole state instead, `heard_as(s, key, move result)`, and check each field in its arms.
   An app whose `on` does work around every message (Lists animates what each one moved) handles `.Asked` first, before that
   work, and sends a key nothing waits on (Lists' `keep-list`, which had no `on_fetch`) nowhere: `c.skip_draw(); return`.
   `web.net.events(mut v, key, url, web.net.StreamOptions { … })` → `sub.events(key, url, web.StreamOptions { events: [...] })`,
   whose events are `web.StreamEvent` (`.Open`, `.Event { id, name, data }`, `.Retrying(n)`, `.Stopped(code)`), was `web.net.EventEv`.
   Something declared deep in `draw`, under several helpers (Lists' live stream, timers and Undo keys under `one_list`), goes in
   `listen` under the same conditions those helpers were reached by: write them out (`if s.load != .Ready || … { return }`).
   Tests that called `on` with a fresh `Cmds` to see only the new fetches now read what's past a point in `s.asked.sent()` (Vault's
   `requests(s, from)`), since a reply sent straight to `on` never takes its fetch off.
    A stream that an adapter.js opens (Discuss's `web/live.js`, which adapter.js listens with) isn't blood-web's and stays in the
    adapter; only a `web.net.events` moves to `sub.events`. OpenSpaces is the same case: its view sets `data-live` on the hidden field, `adapter.js` opens the stream, and `listen` has no `sub.events`. Discuss's `draw` declared three timers (`again-`, `tick-`, `said-`); all
    three moved into `listen` under the `if`s they had in `draw`.
    A key made at run time that `draw` declared per fetch (Feasts' `for key in s.flying { v.on_fetch(key) … }`, a write under its operation
    id) isn't a `listen` arm of its own: the `.Asked` arm's catch-all takes it, `_ => { if s.flying.contains(key.clone()) { on(mut s,
    .Wrote(key, move result), mut c) } }`, and an answer nothing waits on (a `keep` whose reply is ignored) falls through to it too.
    A `heard_as` for keys that name no state (Trmnl's five, each always declared) needs no state passed: `heard_as(key, move r)`, with
    `_ => .None` for a key the app didn't ask. Only a key made of state (Santa's `exchange-N`) takes the state too.
    A `for d in dids() { v.on_fetch(d.key()) { … } }` in `draw` (always declared, Hali's eight `Did`s) is not a loop in `heard_as`: write
    one arm per key, `"add" => .Some(.Done(.Add, move r))`, as Hali does. Each key the app asks is then named once where it's heard.
5. **Types.** `Result<web.Reply, web.FetchErr>` → `Result<web.Response, web.NetError>`. `r.text()` and `r.status` stay.
   `FetchErr.NotJson(_)`/`.BadJson(_)` → `NetError.Decode(_)`; `Timeout`, `Aborted`, `Offline`, `Status(code, why)`, `TooLarge`,
   `NoContent` keep their names. `web.PointerEv` → `web.PointerEvent` (it has `kind: web.PointerKind` now). `v.main_el` → `v.main`.
    A helper that moves a parameter into a struct or a `.Json(…)` takes it as `move body: str`; without it `blood check` says
    `cannot move out of read parameter`. A hand-written `web.Wire` (`schema`, `put`, `take … fails { web.WireError }`) compiles unchanged (Dance's `State`). A struct in `State` that kept a pointer's kind byte (Highlights' `Press`, whose hand-written `web.Wire` added it) is `@derive(Copy, Eq, Show, web.Wire)` with no kind: the view fills it from the event, `Press.of(p)` with `finger: p.kind == .Touch`, so only a finger turns the page (the test that says so stays).
6. **Tests.** `*_tests.blood` that build replies or call the old names get the same renames: a reply is
   `web.Response { status, headers: [], body: std.bytes.of_str(body) }`. **`Cmds`' commands are private now** (`c.host` is refused),
   so a test can't read what was sent off `c`:
   - what was fetched: `s.asked.sent() == ["POST /api/menus"]` (every fetch still waiting, oldest first) and `s.asked.body("read")`
     (the newest body under that key, as text). `asked` keeps each request until its answer, for this.
   - how many commands of any kind: `c.host_count()`. "Nothing more was sent" is `c.host_count() == 0`.
   - what a request carried: `s.asked.inflight[i].req.headers` (each `Asked.Flight` keeps its request until its answer), e.g. OpenSpaces' `X-Op`.
   - which kind (a focus, a navigate): not readable. For a navigate, drive the app with `web.TestApp` (`app.navigations()`). For a
     focus, count it and say so in a comment, as School's "opening the add form moves the keyboard into its field" does; the
     browser suite checks where the keyboard is.
   - what `listen` declares: `let sub = web.Subs.new<Msg>(); listen(s, mut sub)`, then `sub.has_timer("again-0")` or
     `sub.timer_ms(key) == .Some(600_000u32)` (timers only: shortcuts and routes are fired on a `TestApp`, step 4).
   - a reply that's already on its way can't be passed straight in: `app.reply_text(app.fetches()[0u64].0, …)` is refused (the borrow
     of `app` is still live), so bind it first: `let posts = app.fetches()[0u64].0`.
    - a setup that runs `on` (Sayings' `ready()`) leaves its own fetches in flight, so a test takes its `before` count
      (`let before = s.asked.sent().len()`) after the setup, not before it.
    - a request's headers (`X-Op`) are on its flight: `s.asked.inflight[i].req.headers.contains(("X-Op", op))`, and a `TestApp`'s
      `app.fetches()[i].1` is the request. To hand a test a reply as `listen` would, build the message:
      `on(mut s, .Asked(asked.Asked.Reply { key, id: s.asked.inflight[i].id, result }), mut c)` (Feasts' `heard`).
   - the whole app: `web.TestApp.new(app(), props, web.Env { path: "/", query: "?…" })?` (the env is positional: `env: web.Env {…}` is
     refused with `extra_struct_field: env`), then `app.state()`, `app.fetches()`, `app.reply_text(id, 200u16, body)`.
     A route change after open is `app.emit_route("/path?query")` (the `?` goes in the string; it reaches `sub.route`), as
     Traffic's "the address the page opened on…" test does. An app with no fetches leaves `asked` out. A timer `listen` declared
     fires with `app.tick("again-0")` (by its key, as written), then the test reads the state (Bloodwins' "each answer comes back
     under its own key…"). When the address doesn't matter, leave `env` out: `web.TestApp.new(app(), props)?`.
   A shortcut matches its options too: `listen` declaring `sub.shortcut("Escape", msg, web.ShortcutOptions { ignore_inputs: false })`
   is fired by `app.shortcut("Escape", web.ShortcutOptions { ignore_inputs: false })`, since the id is the key and its flags on both sides
   (`pkg/web/subs.blood`, `test_app.blood`). Hali's Escape test passes the same options. Plain `app.shortcut("Escape")` is for a plain one.
   Help's TestApp tests also use `app.send(msg)` (a message, as a press sends it), `app.shortcut("Escape")` (a keyboard shortcut declared
   in `listen`), `app.aborted()` (the ids `Cmds.abort` cancelled), and `app.fetches()[i].0` for the id of the i-th fetch. A test that
   reads what a call asked reads `s.asked.sent()` before and after it (`let from = s.asked.sent().len()`, then the entries from `from`).
   A shortcut with keys held is `app.shortcut("z", web.ShortcutOptions { ctrl: true })`: Bus's Undo test checks Ctrl+Z
   restores a trip, and that Ctrl+Z does nothing once there's nothing to take back. A navigate is
   `app.navigations() == [(url, replace)]` (School's test), not `c.host` (refused).
   A shortcut that isn't declared shows only as nothing happening, so its "not heard" check needs a state the key would change: Lines' Escape on the lines is checked against `jump` (its step moves the page), not `adding`. An app whose `listen` declares no timers (Lines) has no timer test to write: its shortcuts' TestApp tests are its `listen` tests.
   Write at least one `listen` test and one `TestApp` test, as School does. Never drop an assertion that still can be made. Dance's tests only call `on` with `web.Cmds.new<Msg>()`, and need no change. Two traps Discuss hit: `let` is mutable until it's borrowed
   (`let mut s` is refused; write `let s = …` then `s.left = 5`), and a test that binds its TestApp to `app` can't call `app()` again
   in that test (name the first `page`). `app.fetches()` lists every fetch since the app opened, answered or not: an id that's still waiting is `app.pending_fetches()[i].0`. And a `State { … }` literal keeps the defaults of what it doesn't name: `reading` starts `true`, so a timer test of a quiet page writes `reading: false`. Each `listen` call in a test gets its own State. Never drop an assertion that still can be made. Dance's tests only call `on` with `web.Cmds.new<Msg>()`, and need no change.
7. **Its page.** `apps/<app>/public/` JS (adapter.js) talks to the island only through `web/blood-web/start.js` and hidden fields;
   that shouldn't change. If the suite shows a page error from the runtime, compare with School.
8. **Check, look, land** as above. Screenshots: `SHOTS=out/shots` keeps both browsers' now, WebKit's as `<name>@webkit.png`. `shot()` in
   `e2e/harness.cjs` does that; a suite that calls `p.screenshot` itself adds `@webkit` when `BROWSER === 'webkit'`, as highlights' pilot
   does, or WebKit overwrites Chromium's. With `SHOTS` set, the pilot's loop makes 111 page loads in one browser (about 15 come before it).
    A shortcut moved to `listen` gets a browser check as well as its `TestApp` one: a shortcut doesn't fire from inside a field
    (`ignore_inputs` is on by default), so press it with focus on a button (Sayings' preview presses Escape on the form's Cancel).
    On a cold WebKit context a `moved()` shot can still catch the page on its loading line (`Opening Sayings…`): `main` does too
    (3 of 10 fresh loads in a probe, none in Chromium). That's the race, not the port, unless the page never leaves that line.
    An app whose writes queue offline (`X-Op`, the worker's `<app>-next-outbox`) can check the queue in its suite: `p.on('request', …)`
    records each write's `x-op` the page sent, and the `queue` store of `indexedDB.open('<app>-next-outbox')` lists the operations the
    worker holds (Feasts' "the two writes wait in the queue under the names the page sent them with"; Bloodwins' helper test reads the
    same store). "Ordered delivery" and "queue drained" then show they went out once the server is back.
   If it then fails with `WebAssembly.instantiate(): Out of memory` near the 125th, a page is being kept alive. U7 found it in
   `web/bar.js`: `AbortSignal.timeout` on the `/api/apps` fetch holds each page until it fires, so quick loads pile up. It's fixed there
   (the bar clears its own timer once the answer is read). Look at the page's document count (CDP `Memory.getDOMCounters`) before
   blaming the island. In the report, list each `on_fetch` key you moved and where it went.

## The tasks

### U0 Toolchain, packages and the server on Blood 0.0.28 (**shipped**, hard; after: nothing; a strong model)
Start from `origin/main`; land by pushing your branch as `bw-upgrade` (`git push origin HEAD:bw-upgrade`).
- `workspace.blood`: `toolchain: "0.0.28"`; every `Grant` gets a `source`: `.Git { url: "https://github.com/jamesward/blood-jwt" }`
  for `["mcpx", "jose"]`, `.Blood` for the other two. Take every `"apps/<app>/client"` out of `members` for now (U3–U20 put them back).
- `server/package.blood`: `mcpx` to blood-mcp `2044feb55374…` (full SHA from `gh api repos/jamesward/blood-mcp/commits/2044feb5`);
  its own commits say it now uses `pkg/mcp`'s new packages, so `server/mcp*.blood` may need renames. `blood pkg lock`.
- Provide `tls.Tls` and `crypto.Crypto` where 0.0.28 asks (`server/db.blood`, `mail.blood`, `dance_publish.blood`, `main.blood`,
  `multipart_tests.blood`, `runner/main.blood`); read 0.0.28's `blood guide effects` and how blood-mcp's 0.0.28 commit did it.
- Checks: `blood test` (everything but the apps) and `blood build` of the server and runner. `./build.sh` won't pass until U3: say so.
- Update the 0.0.26 mentions: `BLOOD_WEB_TASKS.md` (Tools), `apps/highlights/tests/runtime_smoke.cjs`.
- Done: blood-mcp's 0.0.28 code needs `mcp.http`, and its `HEADER_MISMATCH` went to `mcp.http.ERROR_HEADER_MISMATCH`, so the
  server depends on `mcp.http` itself, with its caps on the `Dep` (a direct dependency can't also have a grant; `blood pkg lock`
  says so). `jose` moved to blood-jwt `d39b8dd` (`blood pkg update jose`). TLS and crypto
  are `tls.Unaudited` and `crypto.Unaudited` in `server/main.blood`'s and `runner/main.blood`'s `provide`, as blood-mcp's tests do:
  the same Blood TLS as on 0.0.26. `tls.awslc`/`crypto.awslc` (AWS-LC through FFI) is the audited choice, for the owner to decide
  later. A function that held `std.sys.TlsRoots` now holds `tls.Tls, crypto.Crypto` too. `./linux.sh` builds.

### U1 The `asked` helper: string-keyed fetches on RequestIds (**shipped**, medium; after: U0)
A workspace member `apps/asked` (package and namespace `asked`, depends on blood-web `pkg/web` at the pin) so each app keeps its
fetch keys. A `pub struct Asked` that `State` holds; `Asked.fetch(mut a, mut c: web.Cmds<M>, key: str, move req: web.Request)`;
and a way for `listen` to turn each reply into the app's `Msg` by key. Closures can't live in fields, so work out a shape the
compiler accepts (`sub.response(id)` per kept id, or `sub.responses` and a lookup) and that keeps the old meaning: every fetch's reply
arrives, even when one key is asked again before the first answers, and a delivered id is forgotten. Tests in `asked_tests.blood`
(two fetches on one key both answer; an answered id isn't kept). Document the exact shape for `listen` in "The recipe", step 4.

### U2 The runtime from `6c5bf35`, and no patch (**shipped**, medium; after: U0)
Copy `js/blood-boot.js`, `blood-core.js`, `blood-net.js`, `blood-motion.js` and the new `blood-host.js` (blood-core imports it) from
the pin into `vendor/blood-web/`, unpatched; delete `runtime.patch`; rewrite `vendor/blood-web/README.md` (pin, each file's SHA-256,
"unchanged"). `tools/blood_web.mjs` copies the files a page needs (add `blood-host.js`) and its service worker keeps them offline.
Read the upstream changes to `data-bw-feat`, `data-bw-boot` and hydration (`blood-boot.js`) and keep `tools/blood_web.mjs`'s
`data-bw-feat="net"` only if it still means what its comment says.

### U3 The build ports one app at a time (**shipped**, medium; after: U0, U2)
`tools/main_page.mjs` (`APPS`), `tools/previews.mjs`, `tools/apps.mjs`, `e2e/all.cjs`/`e2e/suites.cjs` and `./build.sh` build and test
only the apps whose client is in `workspace.blood`'s `members`, read from that file in one place (`tools/members.cjs`). With none ported,
`./build.sh` passes and `DB=… node e2e/all.cjs` runs the server-only suites. The server still starts with an app's page missing: `tools/site.mjs`
writes a placeholder `index.html` for an unported app (chosen over teaching the server the list, so no Blood changes; U21 has only the handful
of `// U3 partial build: U21 removes` marks in the tools to take out). Say in the recipe's step 1 exactly what an app task edits. U21 removes this.

### U4 School, the worked example (**shipped**, hard; after: U1, U2, U3; a strong model)
The recipe on `apps/school`, finding what it got wrong and fixing the recipe. Settle `web.Empty` (App.new, or `()` as `P`). Note in
the recipe anything a cheaper model would trip on, with the compiler's message and the fix.
- Done: steps 1, 2, 4 and 6 above are what School needed beyond the plan (the `asked` dep, `()` props, the opening address from
  `Env`, private `Cmds`). `asked` now keeps each request in flight (`sent()`, `body()`), for tests. `e2e/harness.cjs` names WebKit's
  screenshots apart. School's suites and `page_trouble` pass in both browsers.

### U5 dance (**shipped**, after: U4)
Empty props; mostly the island: 341 lines, with no fetch, `on_fetch`, timer, shortcut or route.
- Done: `apps/dance/client` is a member on the `6c5bf35` pin. Its `init` takes `()` (the page writes no props), `islands` and `web.abi.serve`
  became `app()` and `web.host.dispatch_prod(app(), …)`, and `app()` is `web.App.from("dance", init, draw, on)` with no `mount` or `listen`, since
  it declares nothing. `view.blood`'s `main_el` is `main`. `dance_ui` and `dance` never used the web package, and the hand-written `Wire` on
  `State` compiled unchanged, so nothing else moved.
- Not changed: `motion` (no springs), `data-bw-feat` (no host hooks), `asked` (no fetch), and the page's JS and `index.html`.

### U6–U20 One app each (**shipped**, after: U4)
In this order; size is `fetch / on_fetch / after / shortcuts / routes`, then lines. Hard ones: a strong model.

| Task | App | Size | Notes |
| --- | --- | --- | --- |
| U5 (**shipped**) | dance | 0/0/0/0/0, 341 | Empty props; mostly the island. See its section above |
| U6 | traffic | 0/0/1/0/1, 390 | **shipped** (no fetches, so no `asked`; `listen` declares the tick; the address is read in `mount`) |
| U7 | highlights | 2/1/0/3/1, 385 | **shipped**. Drop `highlights.client.Press`'s own pointer-kind byte: read `web.PointerEvent.kind` |
| U8 | bloodwins | 4/4/1/0/0, 477 | **shipped** (four fetch keys in `asked`; the look-again timer in `listen`, under the same `if` it had in `draw`; no routes, no springs) |
| U9 | bus | 0/0/2/2/1, 1074 | **shipped** (no fetches; Springs: `…, mut out, true) }`; `web.PointerEv` → `PointerEvent`; `main_el` → `main`. Its `draw` helpers' timers and shortcuts go in `listen`) |
| U10 | help | 4/4/2/1/0, 1262 | **shipped** (four fetch keys in `asked`; the look-again and said timers and Escape in `listen`; a change aborts the look through `asked.abort`; the recipe has what it took) |
| U11 | discuss | 3/8/3/0/1, 1003 | **shipped** (eight fetch keys in `asked`; the address read in `mount`; the three timers in `listen`; its live stream stays in adapter.js, as the recipe says; `discuss/` passes twice in both browsers) |
| U12 | santa | 10/7/0/0/1, 1009 | **shipped** (seven keys in `asked`; the look `exchange-N` is heard only while it's the latest (`heard_as` with `changes`); the opening address is read in `mount`) |
| U13 | feasts | 7/6/1/0/1, 1144 | **shipped** (five keys in `asked`; each write under its operation id with `X-Op`, heard while it's flying; the poll timer in `listen`; the suite checks the offline queue holds the ops the page sent) |
| U14 | openspaces | 13/8/1/0/1, 788 | **shipped** (live updates: the stream stays in `adapter.js`, so no `sub.events`; eight keys in `asked`; `where-N`/`demo-N` by `heard_as(s, …)`; the look timer and the opening address in `listen`/`mount`) |
| U15 | trmnl | 8/5/3/1/0, 1029 | **shipped** (five keys in `asked`; its three timers and Escape in `listen`; `main_el` → `main`) |
| U16 | sayings | 8/8/2/1/1, 1359 | **shipped** (eight named keys in `asked`, and each write under its own key; the look-again and poll timers, and Escape while a form is open, in `listen`; the address opened on is read in `mount`; a browser check for Escape) |
| U17 | lines | 11/6/0/6/1, 644 | **shipped** (six keys in `asked`; its six shortcuts in `listen`, under the `if`s they had in `draw`; the address read in `mount`; `main_el` → `main`; its step helpers shared by keys and buttons) |
| U18 | hali | 14/8/2/1/1, 1085 | **shipped**: 15 keys in `asked` (seven named, the eight `Did`s), all heard in `heard_as`; the route, the look and said timers, and Escape in `listen`; the opening address read in `mount`; `main_el` → `main`. Checks pass, and `hali/` in both browsers |
| U19 | vault | 23/10/2/0/0, 1147 | hard. **shipped** |
| U20 | list | 23/11/4/3/1, 1705 | **shipped**. hard: springs, `web.net.events` → `sub.events`, the shine (`data-shine`) and motion suites |

### U21 Everything back, and ship (**shipped**, after: all of U5–U20; the lead)
Every app in `members` and the build; take U3's partial-build switch out. `node tools/ship.mjs check --all` on `bw-upgrade`
(`git worktree add ../bb-bw-upgrade origin/bw-upgrade`, then a branch there). Update README.md, AGENTS.md, `BLOOD_WEB_PLAN.md`
(a short "Upgrade" record: from, to, what changed) and the Blood skill note in `.opencode/agents/` if it names a version. Then
`node tools/ship.mjs ship`, verify the Fly release and `https://billdingsoftware.com/__health`, mark everything **shipped**, delete
`bw-upgrade` on origin, and post a highlight if the port shows Blood well (for example, `listen` as one place for everything an app hears).

## Where it stands

- 2026-12-31: plan written.
- 2026-12-31: U0 landed (`bw-upgrade` made from `main` at `50db2ad`). No app client is in `members`, so `./build.sh` fails at the
  previews until U3.
- 2026-12-31: U2 landed: the runtime is blood-web `6c5bf35`'s five files, unchanged; `runtime.patch` is gone.
- 2026-12-31: U1 landed: `apps/asked` (in `members`) keeps string fetch keys on `RequestId`s; recipe step 4 shows the shape.
- 2026-12-31: U3 landed: the build and the browser runner read the ported apps from `workspace.blood`'s `members` in one place
  (`tools/members.cjs`), so `./build.sh` passes with no app client in `members`, the server starts (an unported app's `index.html` is a
  placeholder from `tools/site.mjs`), and `DB=… node e2e/all.cjs` runs the server's own suites (a suite that opens app pages waits for them: `e2e/suites.cjs` `REQUIRES`).
- 2026-12-31: U4 landed: School is the worked example; the recipe has what it found. Next: U5–U7, three at a time, in order.
- 2026-12-31: U19 landed (lead): Vault, with `heard_as` for keys made of parts. The workers' model is now `claude-agent/haiku#high`
  (the owner's choice, after OpenCode Go's weekly limit stopped the first U5–U7).
- 2026-12-31: U6 landed: Traffic.
- 2026-12-31: U20 landed (lead): Lists, springs, its live stream, the shine; all its suites in both browsers.
- 2026-12-31: U5 landed: Dance. A baseline of `main` (old runtime, Blood 0.0.26) is built in `../bb-baseline` (detached at `50db2ad`,
  database `bb_task_base`) to compare screenshots with: these were there before the port, so aren't a task's to fix: Lists' offline
  shot taken mid-move, Traffic's highway shot taken before the road draws, the 320 px highway settings over the readout, WebKit's
  plain sliders, and `list/preview` flaky on `main`. Its harness names WebKit's shots apart only if patched (as `e2e/harness.cjs` here).
- 2026-12-31: U8 landed: Blood Wins.
- 2026-12-31: U10 ready: Help. Its "said" toasts sit over headings by design (`.said` is fixed in `help.css`, which this doesn't touch).
  `help/preview` passes in both browsers. `asked` gained `Asked.abort` for `c.abort`.
- 2026-12-31: U10 landed: Help (`Asked.abort` added).
- 2026-12-31, the owner decided: TLS and crypto stay `tls.Unaudited`/`crypto.Unaudited` for now (not AWS-LC); and a test that can
  only count a focus (since `Cmds` is private) is fine, the browser suites checking where the keyboard is.
- 2026-12-31: U9 landed: Bus (springs, its route, timers and Undo in `listen`; navigations tested through `TestApp`).
- 2026-12-31: U7 ready (`task-U7`): Highlights on blood-web `6c5bf35` and `asked`, its checks pass, and `web/bar.js` stops a page from being kept
  alive by its `/api/apps` timer (the pilot's screenshot loop ran out of Wasm memory).
- 2026-12-31: U7 landed: Highlights. `web/bar.js` is shared, so U21's full `node e2e/all.cjs` covers the suites U7 didn't run.
- 2026-12-31: U11 ready: Discuss. Its live stream and recordings are adapter.js's (`web/live.js`, `tape.js`, `files.js`), unchanged, so
  the port is the island only. `blood test` 685 passed; `discuss/` passes in both browsers on two runs. Its toasts ("Sent…", "Copy the
  invite link above.") sit over the stick's heading in both `main` and here (`.said` is in `discuss.css`, not changed).
- 2026-12-31: U11 landed: Discuss (eight keys in `asked`, its timers in `listen`; its live stream stays in `adapter.js`).
- 2026-12-31: U12 ready: Santa (7 keys in `asked`; its one route in `listen`; the address it opened on read from `Env` in `mount`). Its
  screenshots, both browsers, were compared with `main`: its Santa suites were run from `../bb-baseline` (database `bb_task_base`), with the
  shots kept in the U12 worktree's `out/`. WebKit's plain `<select>` and Chromium's boxed "Account" on `/` are on `main` too.
  Nothing else looked wrong. The baseline's harness writes WebKit's shots under the same names as Chromium's, so compare `@webkit` ones with it by hand.
- 2026-12-31: U12 landed: Santa.
- 2026-12-31: U13 ready (`task-U13`): Feasts on blood-web `6c5bf35` and `asked`. Its fetches are `asked` keys (`kept`, `keep`, `view`, `queued`,
  `delete`, `read`, and each write under its operation id); its route is `sub.route`, its poll `sub.after("poll-N")` in `listen`, and the
  address the page opened on is read in `mount`. The offline queue: the suite now checks the worker's queue holds the two writes under
  the `x-op` names the page sent, and the old 'ordered delivery' and 'queue drained' checks still pass in both browsers.
- 2026-12-31: U13 landed: Feasts.
- 2026-12-31: U15 ready (`task-U15`): TRMNL on blood-web `6c5bf35`, with `asked` and the three timers and Escape in `listen`. Its
  screenshots were compared with `main` (`../bb-baseline`, database `bb_task_base`, both browsers): the offline sheet's broken screen
  previews, the "Sent." toast over page content and WebKit's plain checkboxes and selects are on `main` too.
- 2026-12-31: U15 landed: TRMNL.
- 2026-12-31: U14 ready (`task-U14`): OpenSpaces on blood-web `6c5bf35` and `asked`. Its stream (`data-live`) is opened by `adapter.js`, so
  nothing moved to `sub.events`. `where-N` and `demo-N` are heard by `heard_as(s, key, …)`, which checks the state each one waits on.
  `blood test` 739 passed, failed=0 refused=0; `./build.sh` exit 0; `openspaces/` passes in both browsers on two runs (before and after
  rebasing onto U13). The WebKit `openspaces-main` shot is taken on hydration, before the sign-in answer, so it can show "Loading…": `main`
  does the same (`moved()` in `e2e/next.cjs`, a race of its own, not the port's).
- 2026-12-31: U14 landed: OpenSpaces. Its WebKit main shot can catch "Loading…" before sign-in answers: `moved()` in `e2e/next.cjs` shoots on hydrate, on `main` too.
- 2026-12-31: U16 ready (`task-U16`): Sayings on blood-web `6c5bf35` and `asked`. Eight named fetch keys, and each write under its own
  key (`add …`, `remove …`), which `.Asked`'s catch-all hears while it's still flying. `listen` holds the route, the timers and Escape.
  `blood test` 744 passed; `sayings/` good in both browsers. Its `sayings-main` WebKit shot can show the loading line (see step 8), which
  `main` does too.
- 2026-12-31: U16 landed: Sayings. Its Escape skips a focused field as the old runtime's did (`ignore_inputs`, the default, in both).
- 2026-12-31: U17 ready (`task-U17`): Lines on blood-web `6c5bf35` and `asked`, its six shortcuts in `listen`. Its six screenshots, both
  browsers, are byte-identical to `main`'s (`../bb-baseline`, database `bb_task_base`, each browser run on its own), so nothing looked wrong
  that the port changed: the practice settings row clips "From: t" on `main` too.
- 2026-12-31: U17 landed: Lines.
- 2026-12-31: U18 ready (`task-U18`): Hali on blood-web `6c5bf35` and `asked`. Every fetch is an `asked` key (`kept`, `plans`, `looked`, `card`, `try`, `calendars`, `calendar`, and each `Did`'s key: `add`, `let-go`, `put-back`, `find`, `change`, `take-out`, `always`, `watch`), all heard in `heard_as`. The route, the look (`look-N`) and said timers, and Escape are in `listen`; the address the page opened on is read in `mount`. `blood check` clean, `blood test` 769 passed, `./build.sh` exit 0, `hali/` passes in both browsers. Its screenshots were compared with `main` (`../bb-baseline`, both browsers, database `bb_task_u18`): the truncated "In 6 days · W…" pill, WebKit's "Loading…" first shot, and the text-less "In 7 days" film are on `main` too. Recipe: `heard_as` per `Did` key, and the shortcut's options in `TestApp.shortcut`.
- 2026-12-31: U18 landed: Hali. Every app is on blood-web `dev`; U21 is next.
- 2026-12-31: U21 shipped (lead). Every app back in `members` and the build, U3's partial build out (`tools/members.cjs` gone).
  `node tools/ship.mjs check --all`: `blood test` 789 passed, failed=0 refused=0; 93 suites, all good. Shipped to `main` and Fly.
