# Physics Sandbox: browser rewrite

**Start here:** `PHYSICS_HANDOFF.md`. It has the current state, how a step works, and what to do next.

Build an interactive 3D gravity sandbox inside `billding-blood`. The first playable milestone is a binary star system you can orbit, pause, and step through. The main performance milestone is the original 4,000-body grazing collision. All simulation, editing, rendering, and recording should run in the browser, including offline after initial installation. Proposed host: `physics.blood.billdingsoftware.com`.

## How to pick up work

1. Read the latest handoff below, the repository README (especially “Shared first” and “Adding an app”), and the relevant source files. Check the working tree for concurrent changes.
2. Pick one unclaimed task whose prerequisites are complete. Append your name/session, date, and task ID to the handoff log before starting. Coordinate edits to shared files. Split oversized tasks into smaller numbered checkboxes.
3. Verify the task against its check below. For Blood changes run focused `blood test` during development, then `blood check` and `blood lint` for affected packages. Use `./build.sh` for integration and the app's browser tests for UI work.
4. Tick only verified tasks. Update “Start here” and append evidence, blockers, and the next useful task. Leave incomplete work unchecked and release the claim when stopping. Record changes to the proposed architecture here.
5. At each milestone review `AGENTS.md` and the titles in `highlights/posts/`. For a new Blood technique, push the source first, quote it exactly in a post pointing to that commit, run `node tools/highlights.mjs`, then publish with the release. Log the post and verify it at https://highlights.blood.billdingsoftware.com. If there is no new technique, record that decision.

## Reference material

- Target: `~/Repositories/billding-blood`. Work in a separate worktree. See `workspace.blood`, `build.sh`, `tools/site.mjs`, `web/page.js`, `client/app.blood`, `server/apps.blood`, `e2e/harness.cjs`, and `DEPLOY.md`.
- Original: `~/Repositories/Physics`. Keep this checkout intact as a reference. Read `SCENARIOS.md`, `configs/`, `src/Physics/{ScenarioSpec,ScenarioBuilder,Simulation,Interactions,ArrivalSchedule}.cpp`, and `STREAMING_RECORDER.md`.
- From the original checkout, if built: `./build/PhysicsSandbox --config configs/pair-grazing.properties --seed 48192 --print-setup`. Capture resolved groups and diagnostics as fixtures. Use recorded JSON sidecars for longer-run comparisons. Document units, defaults, and RNG differences before interpreting discrepancies.

## Experience and architecture

Open to a moving scene. Keep the viewport prominent, playback below it, and scenario settings in a collapsible inspector. Show body count, merges, simulated time, and FPS. Live controls take effect at a simulation step boundary. Initial-condition changes preview values and offer a restart. Camera movement must never change physics.

| Proposed location | Responsibility |
| --- | --- |
| `physics/` | Pure Blood package: vectors, particle state, gravity, integration, collisions, octree, scenarios, arrivals, diagnostics. Test natively and in Wasm. |
| `physics_worker/` | Separate Blood Wasm entry point for stepping, commands, and snapshots. |
| `client/physics.blood`, `client/physics_view.blood` | State and controls using shared `kit` components and accessible descriptions. |
| `web/apps/physics/` | App metadata, icons, worker host, WebGL2 renderer, camera, input, local presets. Start with locally bundled Three.js and custom particle shaders. |
| `server/physics.blood` | Existing authentication/access conventions, optional account saves and sharing. No simulation compute. |
| `e2e/physics.cjs` | Browser integration and regression tests. |

Validate the worker and renderer choices in Phase 0. The existing build uses `wasm32-unknown-unknown --dev --opt s` with documented compiler workarounds. Keep extra Wasm, renderer assets, and worker scripts specific to Physics so other apps avoid downloading them. Use transferable packed buffers for snapshots, bounded queues, and separate simulation and display clocks. Keep physical coordinates in double precision; convert to camera-relative floats for the GPU.

## Phase 0 — Browser integration

- [ ] **0.1** Verify shared menu navigation to Physics and back to another app. Server registration, generated icons, custom page and `e2e/all.cjs` entry are in place. No database or shared client dispatch needed.
- [x] **0.2** Build a separate Blood Wasm worker module. Update workspace, build, and site packaging. Verify a browser worker loads it, advances a counter and returns the value. Startup error check: 0.2a.
- [x] **0.3** Send 4,000 moving XYZ positions from the worker through reusable buffers. Verify playback, pause and resume. Sustained profiling: 0.3a.
- [ ] **0.4** Mount the WebGL2 viewport alongside the Blood UI. Draw the points with depth, orbit, pan, zoom, touch gestures, and resizing. Verify input stays with the intended surface and unsupported browsers get a clear message.
- [ ] **0.5** Measure desktop and mobile frame rate, worker step time, memory, and control responsiveness. Record browser/device details and any unavailable coverage. Confirm orbit and pause remain usable under load before scaling up.

## Phase 1 — First playable orbit

- [ ] **1.1** Define 3D vectors, stable body IDs, mass, radius, position, velocity, acceleration, units, and seeded generation. Test vector operations and repeatable initial states.
- [ ] **1.2** Implement direct pairwise gravity with configurable softening. Test analytical forces, symmetry, and coincident positions.
- [ ] **1.3** Implement fixed-step leapfrog or velocity Verlet. Measure orbital period, radius, momentum, and energy drift for an isolated binary. Document tolerances and test convergence as the timestep shrinks.
- [ ] **1.4** Connect binary and three-body presets to the worker and renderer. Add play, pause, single-step, restart, and playback speed. Check one step advances exactly one tick and equal tick counts agree at different display rates.

## Phase 2 — Interactive sandbox

- [x] **2.1a** Tap a star to follow it, inspect XYZ and speed, draw its recent path and release without advancing a paused simulation.
- [ ] **2.1b** Add center-of-mass tracking, automatic framing, and perspective/orthographic modes. Check camera changes leave state untouched.
- [x] **2.2a** Empty sandbox, placement on the camera plane through the focus, drag-to-set velocity and selectable launch mass.
- [x] **2.2b** Edit a followed body's world position, velocity and relative mass while paused. Confirm deletion. Test motion along Z.
- [ ] **2.2c** Add selectable world planes and group insertion. Verify an out-of-plane launch from two camera angles.
- [ ] **2.3** Add live gravity, damping, and collision controls. Separate restart-only settings such as initial separation, count, spin, and seed. Verify edits apply at the advertised time.
- [x] **2.4a** Implement optional octree contact merging. Check mass, linear momentum and selection after merging.
- [ ] **2.4b** Test competing simultaneous partners and fast bodies that cross between snapshots. Consider swept collision detection.
- [ ] **2.5** Add toggleable trails, velocity vectors, axes, and live graphs for energy, momentum, RMS radius, and merge count. Bound history and verify diagnostics on a known orbit.

## Phase 3 — Original scenarios and scale

- [ ] **3.1** Capture reference fixtures. Import `.properties` into a versioned scenario model. Report unsupported settings and test units, automatic timestep selection, and seed handling.
- [ ] **3.2** Port cluster and pair generators. Verify `cold-collapse`, `spinning-disk`, `pair-grazing`, and `pair-accretion` against setup diagnostics.
- [ ] **3.3** Port chaotic, diamond, and explicit arrangements. Check `chaotic.properties` and `explicit-example.properties`, including per-group virial settings. Add editable seeds and Randomize.
- [ ] **3.4** Add a 3D Barnes–Hut octree, adjustable opening angle, and optional tree visualization. Compare force error and runtime with direct gravity across fixed seeds, including dense clusters and coincident bodies.
- [ ] **3.5** Offer Scientific and Cinematic modes. Default Scientific to natural evolution without forced merges, damping, or containment. Expose cinematic collision-radius ramps, merge targets, jump limits, damping, and boundary forces. Test each independently. Define legacy frame-based rules in simulation ticks so display FPS cannot change outcomes.
- [ ] **3.6** Port population-triggered group arrivals. Verify replenishment respects the configured population cap and accounts for added mass and momentum.
- [ ] **3.7** Benchmark the original 4,000-body grazing pass at `octree_theta=0.5`. Record hardware, browser, step throughput, FPS, memory, and input latency. Compare initial diagnostics and trajectory statistics with C++; chaotic runs can diverge. Set device-specific defaults from measurements.

Performance targets to investigate: 100–500 bodies with direct gravity, 1,000–4,000 with the octree, then 10,000–25,000 after profiling. Consider parallelism or WebGPU for 50,000+ only after measuring bottlenecks. These are unverified targets.

## Phase 4 — Save, share, and release

- [ ] **4.1** Save locally and import/export versioned scenarios and snapshots. Preserve seed, resolved settings, engine version, and current state for resume. Test round trips, malformed input, and size limits.
- [ ] **4.2** Support reproducible preset URLs such as `/?scenario=pair-grazing&seed=48192`. Verify a fresh browser reconstructs the same starting configuration for the same version.
- [ ] **4.3** Add optional account sync and explicit sharing through existing server policies. Verify ownership, unauthorized access denial, and offline edits.
- [ ] **4.4** Cache all app assets including worker Wasm and renderer dependencies. Reload offline and exercise presets, editing, playback, and local saves. Check keyboard, screen reader, touch, and small-screen behavior.
- [ ] **4.5** Run the full build and browser suite. Verify host routing, DNS, certificate, and deployment requirements in `DEPLOY.md`. With release approval, deploy and smoke-test Physics and existing apps.

## Phase 5 — Recording and exploration

- [ ] **5.1** Export high-resolution stills and browser-native video with run metadata. Verify playback and provide a clear fallback for unsupported recording formats.
- [ ] **5.2** Add bounded checkpoints and timeline scrubbing. Compare restored state with uninterrupted playback at the same tick.
- [ ] **5.3** Run cancellable parameter sweeps locally. Compare seeded variations, adapt original scoring ideas, and save interesting runs to a gallery. Verify a selected result can be reproduced.
- [ ] **5.4** Add solar system, asteroid belt, slingshot, and ring formation examples with documented units and editable starting conditions.

Future ideas after gravity: electric and magnetic fields, springs, cloth, rigid bodies, fluids, user-defined force fields, and guided experiments.

## Handoff log

Append one line per claim or update: `date | agent/session | task ID | claimed/done/blocked/released | checks and results | next step`.

2026-12-23 | Physics web | c2ebaef | First playable preview. `physics/tree.blood` contains the engine and Wasm entry point. `web/physics.html` uses the site's custom page option. `web/apps/physics/` handles the worker, deterministic preview presets, native controls, shared account bar and 3D projection onto Canvas 2D. WebGL is deferred pending measurements. One request at a time, two transferable snapshots. Equal masses, dimensionless units, fixed step 0.004, opening angle 0.5. The tree overlay shows internal cells large enough to see, capped at 4,096. These presets still need comparison with the original configurations. Three Blood tests passed: distant/near cells and analytical force, coincident points, and a binary orbit. `blood check physics` and `blood lint physics` passed.

2026-12-23 | Physics web | `node e2e/physics.cjs` passed in Chromium at phone viewport size. Checked restart, single step, pause, changing the octree overlay, 4,000 bodies moving, and binary preset. `./build.sh` and `./linux.sh` passed sequentially. Highlight: `2026-12-23-skip-a-whole-cluster.md`, “When a thousand stars count as one”.

Remaining checks from the preview:

- [ ] **0.2a** Force a missing Wasm response and verify the visible startup error.
- [ ] **0.3a** Profile memory, snapshot order and input latency over a sustained 4,000-body run.
- [x] **3.4a** Compare octree forces with independent direct sums and expose opening angle. Tree construction, traversal and visualization already exist.

2026-12-23 | Physics web | 3.4a complete; 0.5 partial. Fast (0.85) and Fine (0.5) modes, live steps/s and worker ms/step, 10,000 and 25,000 bodies. The overlay now accepts up to one internal cell per body. `blood test physics` (4), check, lint, build and Chromium `e2e/physics.cjs` passed. The independent 256-point fixture checks relative RMS error below 2% at 0.5 and 7% at 0.85; other distributions still need measurements. No additional highlight: this extends the existing octree post with numerical checks.

Median worker ms per step on M1 Max, `node e2e/physics_bench.cjs` and `BROWSER=webkit node e2e/physics_bench.cjs`. First 5 steps discarded, next 20 timed, initial grazing encounter, tree overlay off. Excludes presentation, buffer transfer and worker scheduling. Physical phones unmeasured.

| Bodies | Chromium Fine | Chromium Fast | WebKit Fine | WebKit Fast |
| ---: | ---: | ---: | ---: | ---: |
| 1,536 | 3.2 | 1.9 | 3 | 2 |
| 4,000 | 12.5 | 6.2 | 11 | 6 |
| 10,000 | 43.6 | 19.1 | 39 | 17 |
| 25,000 | 145 | 56.4 | 127 | 52 |

2026-12-23 | WebGL milestone | User's phone before GPU rendering: 10,000 smooth, 25,000 struggling. Added WebGL2 point sprites, interpolation between completed snapshots, immediate worker dispatch when simulation time is owed, and a draw-rate meter. Canvas 2D remains the fallback and draws the octree. FPS measures submitted draws, steps/s counts actual physics ticks. No change to force calculations. No new Blood technique to highlight.

M1 Max at 390×844 CSS pixels, device scale 2, Fast mode, initial grazing encounter, first second with tree hidden: WebKit 59 fps / 58 steps/s at 10k, 58 fps / 20 steps/s at 25k; Chromium 59 / 50.2 and 58 / 17.7. Both passed `e2e/physics.cjs`. These are short desktop samples; physical phone performance after this release remains unmeasured.

2026-12-23 | 2.1a complete | WebKit and Chromium passed `e2e/physics.cjs`, including orbit vs tap, keyboard selection and paused time. Chromium touch emulation at 25k verified pinch and tap separately. Tracking uses the particle's fixed array index and keeps up to 180 displayed snapshots of its path. Introduce stable identities before insertion, deletion or merging. Browser-only change, no new Blood highlight. Next: 2.1b or 1.1 for editable bodies.

2026-12-23 | 2.2a and 2.4a | `1ee4d90` adds eight-number records (XYZ, velocity, mass, ID), mass-weighted octree centers, launching and opt-in inelastic merging. Stable IDs replace array-index tracking. The contact cutoff is fixed per preset; the tree checks starting positions and pairs each body at most once per tick. Capacity is 26,000 live bodies. Blood: 5 tests, check and lint passed. Chromium and WebKit: placed a body, launched a 10× body and verified the 11× survivor retained the followed ID. Highlight: `only-if-stars-touch`, validated with `node tools/highlights.mjs`.

2026-12-23 | 2.2b complete | The editor pauses before reading a star, writes only changed fields by stable ID, and stays paused after Apply. Both Chromium and WebKit passed the numeric edit, negative mass rejection, Z motion and last-body deletion tests. Browser-only change; no new Blood highlight.

2026-12-23 | Gravity traversal | Solve neighboring stars in leaf order against the immutable tree, writing to the original slots. This keeps contact order and IDs intact. Compared against `fbb3847` on M1 Max using `BROWSER=webkit node e2e/physics_compare.cjs path/to/previous.wasm`: four warm-up steps, median of 17, identical displayed states and counts throughout. 10k Fast 24→16 ms, 25k Fast 73→47 ms, 25k Fine 183→114 ms, 25k Fast with merging 84→59 ms. Node comparison additionally checked the full double-precision state. No new language technique beyond the existing octree highlight.

- [ ] **0.5a** Benchmark compact tree nodes and reusable partition buffers with the same comparison. Measure sustained thermal performance on phones.
- [ ] **0.5b** Prototype splitting force queries across workers. Measure snapshot transfer and synchronization overhead before adding a parallel mode. Keep the serial fallback.
- [x] **0.5c** WebGPU compute path for large scenes with Blood as reference. Measure one-step force accuracy and time.
- [ ] **0.5d** Compare long-run energy drift and momentum; test physical phones, device loss and sustained frame times.
- [x] **0.5e** Measure 250k, 500k and 1M scenes with WebGPU in the desktop lab and verify switching back to normal counts.

2026-12-23 | 5c833fa | 50k and 100k live body presets. Blood partitions with two reusable buffers, packs leaf intervals, and integrates in f64. WebGPU walks the tree in f32. Auto samples both paths at 10k+, with CPU fallback for unavailable GPU, unusually deep trees and merging. Choose Blood CPU to avoid switching precision. `blood test physics` (6), check, lint, Chromium and WebKit E2E passed. `e2e/physics_gpu.cjs` on M1 Max Chromium, grazing preset Fast, 9 timed ticks after 3 warmup: CPU/GPU ms 10k 20/4.1, 25k 50.8/6.2, 50k 107.8/10.9, 100k 233.1/18.4. Relative RMS error in the initial velocity change below 0.000001 for all four. Highlight: two-buffers-for-a-tree.

2026-12-23 | 0.5e | `/?lab=1` exposes desktop stress scenes on browsers with WebGL2 and WebGPU. Additional memory is allocated on selection. Budget over 1 GB for 1M; leave the ordinary UI at 100k. Above 100k, merging and box drawing are disabled; GPU failure returns to 25k paused. `e2e/physics_lab.cjs` passed on M1 Max Chromium: short Fast-mode samples approximately 20, 9 and 5 physics steps/s respectively. Interpolation keeps the camera responsive. Confirmed star tracking at 1M and return to 10k. No new Blood code in this milestone. Future optimization: profile the tree rebuild, readback and frame copies separately.

### Mobile crash investigation

Pixel 10 Pro report: rapid native gravity solver picker flicker followed by an apparent device crash. Repeated disabled writes were present on every worker response. Cause of the crash unconfirmed. No physical device logs or verified hardware reproduction. Browser-only containment; no new Blood highlight.

- [x] Remove per-frame picker writes. `e2e/physics_safety.cjs` checks for none during playback.
- [x] Safe mode (10k, CPU, Canvas 2D) shipped in b98339e and was then withdrawn at the owner's request: 50k had been comfortable. Phones have WebGL, WebGPU, Auto and 100k again. The million-body lab stays desktop only.
- [x] Phones submit GPU work 4,096 targets at a time (`gravity.js`). M1 Max, `MOBILE=1 node e2e/physics_gpu.cjs`: 50k 12.1 ms against 10.4 in one batch, same error.
- [x] `physics-gpu-running` in localStorage marks a GPU run. Left behind by a crash, it starts the next visit on the CPU with a notice; the GPU can be chosen again.
- [x] Wasm heap is flat over 600 CPU steps at 10k, with and without merging, and 1,500 WebGPU steps at 50k. GPU process memory not measured.
- [x] Separate bug: Safari's engine crashed when a page closed during a step, handling the BigInt from `advance`. It now returns an f64 (`PACK`). Desktop WebKit: 2 of 3 reload sessions crashed before, none in 72 reloads after. Not an explanation for the Pixel, which runs Chrome.
- [x] The controls say why WebGPU is or isn't in use (`#gpu-note`): not offered, failed to start, stopped, or Auto's CPU and GPU times. Without a core adapter, compatibility mode is tried. The owner reports 100k smooth in real time on the Pixel 10 Pro in Chrome, and no crash since 9c55eb6. Another browser on the same phone did not use WebGPU. Exact step times not recorded.
- [x] Pixel 10 Pro, Chrome, 100k Fast at a4ba697: 60 fps drawn, 7.0 steps/s, 129.4 ms/step. Playback froze until the screen was held. Suspected, not confirmed on the phone: with nothing left to draw, Chrome didn't notice the finished GPU work. `gravity.js` now sends empty submissions while it waits and gives up after 10 s; the page draws throughout playback and has a timer behind requestAnimationFrame. `e2e/physics_safety.cjs` fakes a GPU that goes quiet, and fails without the nudge.
- [x] GPU leaves hold up to 8 bodies, summed directly (`pack_tree`, `LEAF`), and physics.wasm is built at `--opt 3`. M1 Max, `MOBILE=1`, 100k: 22.4 to 15.4 ms/step, RMS error against exact gravity 2.05% either way. 16 was slower (17.9).
- [x] 250k, 500k and 1M are in the ordinary Bodies menu everywhere, at the owner's request; `?lab=1` is gone. Auto goes straight to WebGPU above 100k, and Blood takes over without it. Phones tune the GPU batch towards 10 ms. Drawing is capped near 60 fps, and at 10 once there's nothing new to show.
- [x] The 507 ms `Blood` report was another browser without WebGPU. Pixel 10 Pro, Chrome (`img-tec d-series`): 100k 111.8 ms at dcab114; 500k at bcc0ce7 377.4 ms = tree 53 + GPU 230 + other 94. No freezes seen since dcab114. 1M runs but struggles.
- [x] Bodies are sorted into tree order on restart (`sort_bodies`). M1 Max, 500k: "other" about 12 to 5 ms.
- [x] Shared walks (up to 8 neighbors a walk) were built, measured and deleted. 2x slower on the M1 Max and 13x on the Pixel (1775 against 136 ms at 1M).
- [x] Pixel 10 Pro at 4d7c369, 1M: 360.2 ms = tree 117 + GPU 177 + other 66 at t 0.392; 764.1 ms = tree 110 + GPU 566 + other 89 at t 0.844. The slower one is probably Fine, not confirmed.
- [x] Each scene size and opening angle times leaves of 8, 16 and 32 over its first 12 GPU steps, and the header shows the result. Pixel 10 Pro, 1M: 16 wins both times (8: 547, 16: 497, 32: 543 ms, probably Fine; 243, 212, 231, probably Fast).
- [x] Second moments (`shape_cells`, `Shape`): the softened force to second order for each accepted cell. The GPU's angles are 0.78 for Fine and 0.95 for Fast (`ANGLES`); Blood keeps 0.5 and 0.85. 0.85 and 1.1 were faster but lost to the CPU's accuracy on Cold collapse. M1 Max, 1M: Fine GPU about 100 to 49 ms, Fast unchanged near 36. RMS error at 500k: Fine 0.36% to 0.20%, Fast 1.85% to 0.58%.
- [x] Pixel 10 Pro, 1M, read as Fine then Fast: at 9ae479f 645.8 ms (tree 105 + GPU 473 + other 68) and 456.0 (203 + 172 + 81); at 53394f9 493.4 (110 + 291 + 92, t 1.048) and 444.8 (205 + 165 + 75, t 0.324). Tree time jumps between about 105 and 205 ms, and was the higher one early in a run, so it isn't bodies drifting out of order. CPU speed or heat suspected.
- [x] The GPU's tree comes from one radix sort of 42-bit places (`places`, `read_cells`), not a partition a level. Same cell counts. M1 Max in Node, 1M: tree 59.5 to 29.2 ms, heap 345 to 211 MiB. Cells stop at 14 levels, so coincident bodies share a leaf. Blood's own solver keeps the old tree.
- [x] Reports to paste instead of screenshots (`bench.js`). Tapping the blue text copies the setup and recent step times. Benchmark runs Fast, Fine and Fast again at the chosen size, each from a restart and measured once warmed up, then Copy results. The version in it is the last commit to touch Physics (`tools/site.mjs`). `e2e/physics_bench.cjs`.
- [x] Pixel 10 Pro benchmark at 0ba517f, 1M, medians: Fast 209 ms (tree 54 + GPU 107 + other 49), Fine 294 (53 + 177 + 55), Fast again 222 (58 + 109 + 51). Leaf 32 won both, so the trial is now 16, 32 and 64. GPU time climbs from about 98 to 120 ms within each Fast run and resets on restart, so it follows the scene, not heat.
- [x] The benchmark shows its progress, pauses when it's done and opens its results. It always runs the biggest scene in the menu, or 100k without WebGPU.
- [x] Big scenes hand over each step while the GPU works on the next, and `integrate` checks the GPU's answers itself. M1 Max, 1M Fast: 11.8 to 14.2 steps/s. Restarting and pausing above 100k no longer build Blood's old tree. Pixel not measured yet.
- [x] GPU radix sort (`sort.js`), timed and checked by the benchmark. M1 Max, 1M pairs with 32-bit keys: 5.4 to 7.9 ms.
- [ ] Get the Pixel's sort time, then move integration, drawing, sort and tree to the GPU a piece at a time. Aim for 1M at 15 steps/s, then 2M. Details in `PHYSICS_HANDOFF.md`.
- [ ] Compare native picker behavior, process memory, GPU process and thermal logs on controlled Android test hardware.

2026-12-23 | Phone layout | The Controls button opens a scrollable panel above playback on narrow or short screens. `e2e/physics_phone.cjs` verifies the last control, editor and account menu in five portrait and landscape viewports in Chromium and WebKit. Physical phone verification still needed. Browser-only change.
