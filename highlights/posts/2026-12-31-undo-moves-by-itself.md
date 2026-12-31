# Undo moves by itself
app: Lists
source: apps/list/client/lists.blood@d014ea0

Ticking an item off flies it into the cart, and Undo flies it back out, but there is no animation code for Undo. Every change goes through `on`: it notes where each row is, makes the change, then `moved` compares before and after. Anything that changed place moves. A new kind of change animates the day it's written, and the motion can never hold the change up.

```blood
pub fn on(mut s: State, move msg: Msg, mut c: web.Cmds<Msg>) {
    let list = s.held.b.view.list.id.clone()
    let was = if s.open() && !s.reduced { spots(s) } else { [] }
    change(mut s, move msg, mut c)
    s.drawn += 1
    if !s.reduced && !was.is_empty() && s.open() && s.held.b.view.list.id == list { s.moved(was) }
}
…
    for w in was {
        let id = w.row.id.clone()
        let .Some(n) = now.find(|p: Spot| -> bool { p.row.id == id }) else {
            if w.shown() { f.ghosts.push(Ghost { row: w.row.clone(), to: "here", list: w.at.clone(), after: w.after.clone(), batch }); started = true }
            continue
        }
        if w.row.checked != n.row.checked { f.ticked.push(id.clone()); started = true }
        if w.at == n.at { continue }
        f.flying.push(id.clone())
```
