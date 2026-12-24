# The words, or nothing to say
app: Every app
source: server/trouble.blood@7812d87

Pages report what goes wrong in them, and some of it is worth a notification. This answers two questions at once: whether to send one, and what it says. `Option` means there may be no words, and whoever calls this has to handle that.

```blood
priv fn broken_words(stage: str) -> Option<str> {
    match stage {
        "page-blank" => .Some("A page went blank"),
        "page-broken" => .Some("A page stopped working"),
        "page-unopened" => .Some("A page didn't open"),
        "timer-sound" => .Some("A timer made no sound"),
        _ => .None,
    }
}
```
