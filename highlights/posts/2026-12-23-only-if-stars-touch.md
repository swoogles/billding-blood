# A partner only exists inside the collision
app: Physics
source: physics/merge.blood@1ee4d90

An octree search returns an optional partner. Blood's `is .Some(slot)` gives the second star a name only inside the branch where it was found. That's where we combine the masses and keep the identity of the star the camera was following.

```blood
if partner(tree, p, distance, bodies) is .Some(slot) {
    let b = slot * 8
    let n = bodies[b+6]
    for k in 0..6 {
        bodies[a+k] = (m*bodies[a+k] + n*bodies[b+k]) / (m+n)
    }
    bodies[a+6] = m+n
    if bodies[b+7] == followed { bodies[a+7] = followed }
    bodies[b+6] = 0.0
}
```
