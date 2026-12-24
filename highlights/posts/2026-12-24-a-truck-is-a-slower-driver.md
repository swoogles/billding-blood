# A truck driver is a driver with other numbers
app: Traffic
source: highway/highway.blood@0f01fba

Everyone on the highway follows the same rule for keeping their distance. What makes a truck a truck is who's driving: slower to pull away, and leaving a longer gap. Each number has its name beside it, so there's nothing to look up. Those few numbers are enough for a jam to start from one tap on the brakes.

```blood
fn driver(kind: u32) -> traffic.Driver {
    if kind == TRUCK { traffic.Driver { pull: 0.7, brake: 2.0, headway: 1.5, standing: 3.0 } }
    else { traffic.Driver { pull: 1.2, brake: 2.0, headway: 1.1, standing: 2.5 } }
}
```
