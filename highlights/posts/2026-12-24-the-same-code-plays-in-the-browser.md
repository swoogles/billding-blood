# The same code, built into the browser's animation
app: Hali
source: reel/exports.blood@7b49300

Each plan in Hali gets a little film Claude composes, played as it's scrolled. Where every shape is for each scroll is worked out by `hali.frame`, the same package the server checks the films with and the page sends them from. These few lines make it a 14 KB WebAssembly module the page calls on every frame: slices in, numbers out, nothing else to keep in step.

```blood
/// What the page calls.
namespace reel

/// Writes into `out` what to paint as scene `a` is `through` of the way scrolled, with `b` coming in by `hand` in
/// arrangement `how`, and gives how many marks (hali/frame.blood).
@export("frame")
pub fn on_frame(a: [f32], through: f64, b: [f32], hand: f64, how: u32, mut out: [f32]) -> u32 { hali.frame(a, through, b, hand, hali.arrangement_of(how), mut out) }
```
