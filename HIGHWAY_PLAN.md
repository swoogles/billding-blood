# The living highway: what it is, and what's next

The front page of https://traffic.blood.billdingsoftware.com since 2026-12-24. The small roads are still there, at `/?scene=ring-16` and so on.

## What the owner chose

- The wow is a living highway: thousands of 3D cars, a jam you can start and watch spread, and riding along. Phones first.
- At dusk, with glowing lights. Jams show as red from far away.
- What you mostly do is cause trouble. Fixing jams, driver personalities and driving yourself are for later, if at all.
- One long highway first. Ramps, bridges and a full interchange come after.
- Offer the big sizes and let people decide what's reasonable. Judge speed by copied reports, not screenshots.

## How it works

- Two roads: the winding loop, and a ring road on pillars 7.5 m up that bridges every arm of it. Where there's room (from about 10,000 cars), up to 12 crossings are full cloverleafs: a ramp round the outside for each right turn, and a loop for each left. `road.js` finds them by sliding each ramp's ends along both roads until a bend of a set size joins them, and drops a crossing whose ramps would touch a road. Below that the loop is round lobes with no straight arms, so no whole cloverleaf fits; each crossing gets whichever ramps do, with bends down to 35 m taken more slowly. 1,000 cars get 3 ramps in Light, 1 in Busy and none in Heavy; 3,000 get 40 in Light and 4 in Busy or Heavy. Ramps that fit only some of a crossing keep clear of the other road except under the bridge.
- `highway/` moves the cars. Each knows the one ahead and the one behind in its lane, so a step costs the same for each car however many there are. The drivers are `traffic.Driver`, the same formula as the small roads with gentler numbers, which is what lets a jam travel. On the highway they use `Driver.calm` (Kesting, Treiber and Helbing's enhanced driver): someone who pulls in close at your speed makes you ease back rather than brake hard, so drivers can move over into a real gap in busy traffic; someone stopped or braking hard ahead is still an emergency. Drivers move over by MOBIL, asking first whether it would help and only then whether it's safe for whoever would be behind them. Someone stuck close behind a closed lane or a broken-down car asks to be let in, and whoever would be behind them holds back as if they were already in front, so the lanes take turns like a zip. A closed lane is a barrier standing in the lane like a car, so nothing else has to know about it. Each lane has its own length; a ramp is a lane too, whose length round is far more than itself, so whoever is first on it sees a clear road. `ramps.blood` moves people onto a ramp at a place in the outermost lane, has those who'll take it move over in time and slow down, and lets the first one off into a gap at the far end, where the next one along slows to let them in. Drivers know where they're going: the first time anyone asks, `plan` in `ramps.blood` picks the ramp they'll take and how far they have to go to it, maybe several times round. Each exit off their side of the road gets its own luck at 7% a time past, and theirs is whichever comes first, which is the same as tossing a coin at each exit in turn without having to know which comes after which. So they pass as many exits as before, and think again only if they miss theirs or come off a ramp. Flood sends 95% of those who come to the ramp tapped down it whatever they meant to do (`SENT`). Riding along says where your driver is going.
- Rain makes everyone slower and leaves more room (`wet` in `Rule`). The road turns dark and shiny, lamps and lights are streaked in it, and drops fall around whoever is looking.
- `noise.js` makes the sound with no recordings: tyres and rumble from the cars near by, horns from those standing still, rain, and your own engine while riding.
- `web/apps/traffic/drive.js` runs that in a worker, 10 steps a second, asked for by the page.
- `road.js` lays out the loop. It gets longer and winds more with more cars, so traffic is as dense at any size.
- `scene.js` draws with WebGL2. The road's points are a texture, and each car is 8 numbers: where on the road, how far it went, what it's doing. The graphics chip places it between two steps. Cars within about 650 m are whole; the rest are their lights.
- `highway.js` is the page: camera, fingers, tools and the benchmark. `spot` in `road.js` and `ground` must match their twins in `scene.js`, or taps miss.

## Measured

M1 Max, Chromium, 800×1602, heavy traffic, 2026-12-24:

| Cars | Step | Drawing by the road | Drawing all of it | Screen |
| ---: | ---: | ---: | ---: | --- |
| 10,000 | 0.8 ms | 2.2 ms | 1.9 ms | 60 fps |
| 100,000 | 6.8 ms | 2.8 ms | 2.4 ms | 60 fps |
| 1,000,000 | 71 ms | 12 ms | 21 ms | 53 to 60 fps |

Drivers who look at what the one ahead is doing, and let others in, made a step a third dearer on 2026-12-24: 9.3 ms at 100,000 and 98 ms at a million, timed in Node on the same M1 Max. Knowing where they're going costs about 6% more again, from two more numbers for each car: 10.7 ms rather than 10.1 at 100,000 and 103 rather than 95 at a million, in Node with other work going on. The calm sum is only worked out when the usual one would brake harder than 0.5 m/s².

A step has 100 ms before traffic falls behind. **Not yet measured on the Pixel.** Ask for Settings, Benchmark, Copy results.

From experiments with 4,000 cars at 108 km/h, before drivers were calm: up to 28 cars to a kilometre of lane, a car that brakes leaves no lasting jam. From 32 the jam keeps growing. From 42 they start by themselves. Light is 20, Busy 36 and Heavy 48. With calm drivers, at 10,000 cars, jams in Busy and Heavy start by themselves after two or three minutes rather than one, and are as big as before by ten minutes. Drivers change lanes about once a minute in Light, every one and a half in Busy and every three in Heavy.

## Next

- [ ] The Pixel's numbers. If drawing is the limit: fewer triangles for cars past 150 m, then a lower resolution while moving.
- [x] Ramps on and off, and flooding one.
- [x] Bridges and full interchanges.
- [x] Sound: a hum that follows the traffic, and horns in a jam.
- [x] Rain, with lights reflected in the road.
- [x] Interchanges at 1,000 and 3,000 cars, with the ramps that fit.
- [x] Drivers who know where they're going, rather than a chance at each ramp.

## Testing

`e2e/highway.cjs`, with `BENCH=1 SLOW=2` for the whole benchmark and `BROWSER=webkit` for Safari's engine. `blood test highway`.
