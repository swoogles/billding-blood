# Physics Sandbox: handoff

Written 2026-12-23 at 580e6d4. Live at https://physics.blood.billdingsoftware.com. This is the current state and what to do next. `PHYSICS_PLAN.md` has the full task list and the dated history behind each number here.

## Where it stands

One million bodies run in Chrome on the owner's Pixel 10 Pro (`img-tec d-series` GPU). Medians from the in-app benchmark:

| 1M bodies | Version | ms/step | Tree | GPU | Other | Steps/s |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Pixel, Fast | 0ba517f | 209 | 54 | 107 | 49 | 4.4 |
| Pixel, Fine | 0ba517f | 294 | 53 | 177 | 55 | 3.2 |
| M1 Max, Fast | 580e6d4 | 70 | 28 | 33 | 10 | 14.2 |
| M1 Max, Fine | 580e6d4 | 82 | 29 | 43 | 9 | 12.2 |

**Not yet measured on the Pixel:** 580e6d4, which took the M1 Max from 11.8 to 14.2 steps/s on Fast, and the GPU sort it adds to the benchmark. That is the first thing to get.

## Do this first

1. Ask the owner to open the app in Chrome, tap **Benchmark**, wait for "Benchmark finished", tap **Copy results** and paste them. Don't ask for screenshots or guess the mode: the report has the version, device, mode and timings. It always runs the biggest size in the Bodies menu.
2. Read the last line, `GPU sort of 1,000,000 keys, 8 passes: private … ms, workgroup … ms`. The M1 Max takes about 6 ms either way. The Pixel's CPU builds the whole tree in about 54 ms.
   - Under about 25 ms: move the sort and the tree to the GPU.
   - 25 to 50 ms: tune the sort first (block size, bits a pass, workgroup size).
   - Slower, or `WRONG`: leave the sort on the CPU and move only integration and drawing.

## How a step works

The page (`web/apps/physics/app.js`) asks the worker (`worker.js`) for a step. The worker holds the bodies in Wasm memory, eight f64 each: position, velocity, mass, ID.

1. **Tree, CPU:** `pack_tree` in `physics/gpu.blood` gives each body a 42-bit place, radix sorts them, and reads the octree off the sorted list. It writes cells, their second moments (`shapes`), and the bodies in tree order.
2. **Gravity, GPU:** `gravity.js` uploads those and walks the tree once per body, in f32. Phones get it in batches of about 10 ms so the screen can still be drawn.
3. **Meanwhile, CPU:** in scenes over 100k, the last step's positions go to the page while the GPU works. So the page is a step behind while playing, and asks once more on pause.
4. **Integrate, CPU:** the answers are copied back and `integrate` moves the bodies in f64.
5. **Draw:** `stars.js` draws with WebGL2 and blends between the last two steps, so 60 fps does not mean 60 steps/s.

"Other" in a report is step 4. Without WebGPU, or with merging on, `advance` in `physics/tree.blood` does everything on the CPU with its own older tree.

## Learned the hard way

- **The Pixel's GPU doesn't behave like the Mac's.** Sharing one tree walk between 8 neighbors was 2 to 4 times slower on the Mac and 13 times slower on the Pixel. Measure on the phone before building on anything.
- **Chrome can fail to notice finished GPU work** when the page sends nothing more. Playback froze until the screen was touched. Every wait on the GPU needs the empty-submission nudge in `gravity.js`. No freezes were reported after it went in.
- **The Pixel crashed once,** early on, while the solver menu was being rewritten every step. The cause was never confirmed. It hasn't been reported again.
- **Wider opening angles need checking on every scene.** 0.85 and 1.1 looked fine on Grazing encounter and lost accuracy on Cold collapse. `e2e/physics_gpu.cjs` compares CPU and GPU with exact gravity on three scenes.
- **`--release` doesn't build for Wasm here:** it needs a newer LLD than the one installed. Physics is built with `--dev --opt 3`.
- **Shared styles reach this page.** `web/page.css` already styles IDs such as `#progress` and `#stage`.
- **The owner's other Android browser has no WebGPU,** so a slow report may just be the CPU. The report says which.

## Next: keep the bodies on the GPU

The aim is 1M at 15 or more steps/s on the Pixel, then 2M, then 5M. Those are guesses at what the hardware allows, not measurements. Keep each piece only if the Pixel's benchmark improves, and keep today's path until the new one wins.

1. **Integrate and draw on the GPU.** Hold position and velocity in GPU buffers and draw them with WebGPU from the same device. This removes the readback, the f64 to f32 conversion and the copies between threads. WebGL2 stays for the CPU path. Following, editing and launching a star will need small reads and writes. Positions become f32, so compare energy and momentum over a long run with the f64 version before making it the default (task 0.5d).
2. **Sort on the GPU.** `sort.js` works and is checked, but only the benchmark uses it. It sorts 32-bit keys. The tree uses 42 bits (14 levels), so it needs a second key word or fewer levels.
3. **Build the tree on the GPU:** cells from the sorted places, then masses and moments from the leaves up.
4. **Raise the size.** What stops it at 1M today:
   - `SLOTS` in `physics/gpu.blood` is 1,048,576, and a place and slot share one u64: 42 + 20 bits. 22 bits of slot would still fit.
   - The count check in `worker.js`, and the menu in `web/physics.html`. The benchmark follows the menu.
   - Cell indexes travel as f32, which is exact up to 16,777,216.
   - WebGPU's default limit for one storage binding is 128 MiB, reached at about 4M cells of 32 bytes. Ask for more in `requestDevice`.
   - Memory: roughly 400 to 500 bytes a body across Wasm, GPU, frames and WebGL. Counted from the allocations, not measured. How much the Pixel allows is unknown.

Smaller ideas if that stalls: update calm outer bodies less often than the core, or a leaf size above 64.

**The CPU version stays,** as it is: for browsers without WebGPU, for merging, and as a check on the GPU. It isn't worth optimizing further.

## Working on it

- Work in the `physics-web` worktree at `~/Repositories/billding-physics`, and push to `main` with `git push origin HEAD:main`. Other sessions push there too: fetch and rebase, then rebuild before deploying, or the deploy undoes their work.
- `./build.sh` builds everything. `blood test physics`, `blood check physics` and `blood lint physics` cover the Blood code.
- The browser tests need Playwright: set `PLAYWRIGHT` to its folder if it isn't installed here. `BROWSER=webkit` runs them as Safari. `PORT` picks a port. 8787 is taken by another program on the owner's Mac. `SLOW` stretches the timeouts.

| Test | Covers |
| --- | --- |
| `e2e/physics.cjs` | The app in general |
| `e2e/physics_phone.cjs` | Layout at phone sizes |
| `e2e/physics_safety.cjs` | A GPU that goes quiet, fails or crashed last time |
| `e2e/physics_gpu.cjs` | Accuracy against exact gravity, and speed (`SLOW=12`; `MOBILE=1` for phone batches) |
| `e2e/physics_lab.cjs` | 250k to 1M, pausing and stepping (`SLOW=4`) |
| `e2e/physics_bench.cjs` | The benchmark and what it copies (`SLOW=6`) |

Playwright's WebKit has no WebGPU, so only Chromium tests the GPU path.

To deploy: `./build.sh && ./linux.sh && fly deploy --local-only --ha=false`. See `DEPLOY.md`. The version in a report is the last commit to touch Physics, with a + if there were uncommitted changes.
