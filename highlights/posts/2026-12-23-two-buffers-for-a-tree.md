# Two buffers for the whole tree
app: Physics
source: physics/tree.blood@5c833fa

Sorting stars into smaller cubes used to allocate eight lists at every fork. Now one buffer holds the stars and the other catches them in order. Blood's mutable slices let a child borrow just its own range of each buffer. Watch the two names swap places in the recursive call.

```blood
fn partition(mut cells: Vec<Cell>, mut points: [Point], mut scratch: [Point], mut ends: [u64], center: Point, half: f64, depth: u64) {
…
        for p in points {
            let k = base+octant(p, center)
            scratch[ends[k]] = p
            ends[k] += 1
        }
…
            partition(mut cells, mut scratch[start..stop], mut points[start..stop], mut ends, c, h, depth + 1)
```
