# Undo plays the move backwards

app: CB Buses
source: client/bus.blood@0eeb911

When you swap two rides or swipe one away, the screen animates it, and Undo plays the same motion in reverse. Each edit names its motion, and the opposite motion is a `match` with one line per kind. Swapping is its own opposite with the indexes flipped, and removing pairs with restoring. A new kind of motion won't compile until it says how to undo itself.

```blood
/// Indexes survive a timetable change and distinguish two rides on the same route.
@derive(Copy, Eq)
pub enum RideMotion { Still, Swap(u64, u64), Remove(u64), Restore(u64) }

pub fn RideMotion.reverse(motion: RideMotion) -> RideMotion {
    match motion {
        .Swap(a, b) => .Swap(b, a),
        .Remove(i) => .Restore(i),
        .Restore(i) => .Remove(i),
        .Still => .Still,
    }
}
```
