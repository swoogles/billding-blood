# A new shopping trip keeps what's already in the cart
app: Family Feasts
source: apps/feasts/client/sync.blood@0687e3e

Putting a recipe on Groceries replaces what its trip needs, except what's already checked off. The new web version of Feasts draws that at once, then sends it. `let … else` leaves when no recipe is open. `filter` keeps the cart. `Recipe { trip, ..r.clone() }` copies the rest of the recipe unchanged. The same complete set of needs can be sent again offline without harm.

```blood
pub fn State.shop(mut s: State, mut c: web.Cmds<Msg>) {
    let .Some(r) = s.recipe() else { return }
    let needs = feasts.wanted(s.basket.picks)
    let trip = r.trip.filter(|n: list.Need| -> bool { n.checked })
    for n in needs { trip.push(n.clone()) }
    s.held.book.view.put_here(feasts.Recipe { trip, ..r.clone() })
    s.send(.Post, "$RECIPES/${txt.url_part(r.id)}/groceries", std.json.encode(feasts.AddGroceries { needs: .Some(needs) }), mut c)
    c.navigate(Place { recipe: r.id.clone() }.address(), replace: true)
}
```
