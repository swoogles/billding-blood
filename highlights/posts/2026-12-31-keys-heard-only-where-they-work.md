# Keys heard only where they work
app: Lines
source: apps/lines/client/lines.blood@c08653a

Everything the Lines page listens for is declared in one function, worked out again from the state after every change. Escape cancels the add form only while it's open. The arrow keys step through lines only while you're practicing. When a screen goes, its keys go with it, because nothing declares them any more. There's nothing to unhook and nothing left listening by mistake.

```blood
pub fn listen(s: State, mut sub: web.Subs<Msg>) {
    sub.route { move place: Place => .Went(move place) }
    s.asked.listen(mut sub) { move reply => .Asked(move reply) }
    if s.place.library() {
        if s.adding { sub.shortcut("Escape", .Cancel) }
    } else if !s.book.source.is_empty() {
        if s.picker != .Closed {
            if !s.place.part.is_empty() { sub.shortcut("Escape", .Open(.Closed)) }
        } else {
            sub.shortcut("Home", .Step(0))
            sub.shortcut("ArrowLeft", .Step(s.prev_step()))
            sub.shortcut("ArrowRight", .Step(s.next_step()))
            sub.shortcut("End", .Step(s.last_step()))
        }
    }
}
```
