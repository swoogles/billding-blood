# The rule doesn't care what a person is
app: OpenSpaces
source: openspaces/rules.blood@c08cbbd

What happens when you give up a topic? It carries on, goes to the next person, or ends. The server knows people by login, and the page only by name. `Next` stands for either, so both use this one function. The three answers are the enum, and the `match` has to give one for every case.

```blood
@derive(Eq, Show)
pub enum Leaving<Next> {
…
    Carries,
    HandsTo(Next),
…
    Ends,
}

pub fn leaving<Next>(leads: bool, move next: Option<Next>) -> Leaving<Next> {
    match (leads, move next) {
        (false, _) => .Carries,
        (true, .Some(who)) => .HandsTo(who),
        (true, .None) => .Ends,
    }
}
```
