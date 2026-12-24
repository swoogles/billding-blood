# A driver can't be waiting and going at once
app: Traffic
source: traffic/giving_way.blood@370cf54

A driver coming to a crossing is in one of three states. The seconds spent waiting live inside the one state where they mean something, so no code can read a stale timer from a car that's already gone.

```blood
pub enum Turn {
    Approaching,
    /// At the line, for so many seconds.
    Waiting(f64),
    /// It's theirs, until they're across.
    Going,
}
```
