# One locked answer closes everything
app: Vault
source: apps/vault/client/vault.blood@9fb7948

Vault stays unlocked for an hour, then any request may come back 423. Whatever was going on, a photo open, a form half filled, the timeline loaded, the page must show none of it. What's open is an enum (`Viewer`, `Ask`), so closing it is one assignment, and the `match` makes sure each kind of viewer is told to go. A 423 reads like the rule.

```blood
priv fn State.hide(mut s: State) {
    match s.viewer {
        .Photo(_) => s.bridge.photo.again(""),
        .Film(_) => s.bridge.film.again(""),
        .Closed => {},
    }
    s.viewer = .Closed
}
…
priv fn State.lock_up(mut s: State) {
    s.hide()
    s.locked = true
    s.known = Known {}
…
    s.ask = .Nothing
…
        .Status(423, _) => { s.lock_up(); s.has_passkey = true; true },
        .Status(401, _) => { s.lock_up(); s.load = .SignedOut; true },
```
