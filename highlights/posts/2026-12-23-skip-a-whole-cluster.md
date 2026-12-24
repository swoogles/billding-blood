# When a thousand stars count as one
app: Physics
source: physics/tree.blood@c2ebaef

Gravity from a distant cluster can be approximated by one pull. Nearby, we need to look inside. Blood lets just one case of an enum carry a number: the index after the entire cluster. A caller matching `Open` has no skip address to use by mistake.

```blood
enum Visit {
    Open
    Use { next: u64 }
}

fn visit(cell: Cell, distance_squared: f64, theta: f64) -> Visit {
    if cell.count == 1 { return .Use { next: cell.end } }
    let width = 2.0 * cell.half
    if width * width < theta * theta * distance_squared {
        return .Use { next: cell.end }
    }
    .Open
}
```
