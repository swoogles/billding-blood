# Sort once, and the tree is already there
app: Physics
source: physics/gpu.blood@580e6d4

A star's place in space becomes one number: three bits for each level of the octree, with the star's own index tucked in below. Sort those numbers and every cell of the tree is a run of neighbors, so nothing has to be moved again. A million stars get their tree in half the time it took to deal them into cubes, level by level.

```blood
const LEVELS: u64 = 14
const SLOTS: u64 = 1048576
…
        all.push((thin(x) + 2*thin(y) + 4*thin(z)) * SLOTS + i)
    }
    sort_places(mut all)
```
