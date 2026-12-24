# The living highway: what it is, and what's next

The front page of https://traffic.blood.billdingsoftware.com since 2026-12-24. The small roads are still there, at `/?scene=ring-16` and so on.

## What the owner chose

- The wow is a living highway: thousands of 3D cars, a jam you can start and watch spread, and riding along. Phones first.
- At dusk, with glowing lights. Jams show as red from far away.
- What you mostly do is cause trouble. Fixing jams, driver personalities and driving yourself are for later, if at all.
- One long highway first. Ramps, bridges and a full interchange come after.
- Offer the big sizes and let people decide what's reasonable. Judge speed by copied reports, not screenshots.

## How it works

- `highway/` moves the cars. Each knows the one ahead and the one behind in its lane, so a step costs the same for each car however many there are. The drivers are `traffic.Driver`, the same formula as the small roads with gentler numbers, which is what lets a jam travel. A closed lane is a barrier standing in the lane like a car, so nothing else has to know about it.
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

A step has 100 ms before traffic falls behind. **Not yet measured on the Pixel.** Ask for Settings, Benchmark, Copy results.

From experiments with 4,000 cars at 108 km/h: up to 28 cars to a kilometre of lane, a car that brakes leaves no lasting jam. From 32 the jam keeps growing. From 42 they start by themselves. Light is 20, Busy 36 and Heavy 48.

## Next

- [ ] The Pixel's numbers. If drawing is the limit: fewer triangles for cars past 150 m, then a lower resolution while moving.
- [ ] Ramps on and off, and flooding one.
- [ ] Bridges and a full interchange. The road is one loop today, so this needs a network of them.
- [ ] Sound: a hum that follows the traffic, and horns in a jam.
- [ ] Rain, with lights reflected in the road.

## Testing

`e2e/highway.cjs`, with `BENCH=1 SLOW=2` for the whole benchmark and `BROWSER=webkit` for Safari's engine. `blood test highway`.
