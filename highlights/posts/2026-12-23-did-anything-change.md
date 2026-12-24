# Did anything change? Just compare
app: TRMNL
source: trmnl/turns.blood@247b942

A button on the kitchen display can pin a screen or let it go. The settings are copied, the copy is changed, and at the end the two are compared, with everything inside them. They're only handed back to be saved if they differ, so no code has to remember to say that it changed something.

```blood
pub fn Lineup.turn(l: Lineup, now: Now, showing: str, pressed: str) -> Turn {
    let next = l.clone()
    let from = showing.clone()
    if pressed == "restart_playlist" {
        next.pin = .None
        from = ""
    } else if pressed == "toggle_hold" {
        if next.pin is .Some(_) { next.pin = .None }
        else if screen(showing) is .Some(_) { next.pin = .Some(Pin { screen: showing.clone() }) }
    }
    if next.pinned(now) is .Some(p) {
        if p.once { next.pin = .None }
        return Turn { screen: p.screen.clone(), lineup: if next == l { .None } else { .Some(next) } }
    }
    next.pin = .None
    Turn { screen: next.step(now, from, pressed == "rewind"), lineup: if next == l { .None } else { .Some(next) } }
}
```
