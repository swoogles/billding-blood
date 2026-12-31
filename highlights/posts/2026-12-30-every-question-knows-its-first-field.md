# Every question knows its first field
app: Hali
source: apps/hali/client/view.blood@ec78a9a

When Hali opens a question, the keyboard goes straight to its first field. `first_of` says where, one line per kind of question, and the `match` has to cover every one: add a question to `Ask` and this won't compile until it says where its keyboard goes. A question with only buttons lands on Cancel, and none open is `web.Id.none()`.

```blood
pub fn first_of(ask: Ask) -> web.Id {
    let form_id = web.Id.root().child("hali").child("question").child("ask")
    match ask {
        .AddCalendar => form_id.child("url"),
        .NameCalendar(_, _, _) => form_id.child("name"),
        .TryCard => form_id.child("what"),
        .Add(_, _) => form_id.child("about"),
        .Change(_) => form_id.child("about"),
        .Find => form_id.child("words"),
        .Always => form_id.child("words"),
        .StopCalendar(_, _) | .TakeOut(_, _) => form_id.child("cancel"),
        .Nothing => web.Id.none(),
    }
}
```
