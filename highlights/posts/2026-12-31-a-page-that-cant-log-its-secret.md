# A page that can't write its secret to the log
app: Vault
source: server/vault_shares.blood@3366401

Anyone with a Vault link sees one photo without signing in, so the token in the address is as good as a password. `needs` lists all this function may touch: the database, a rate limiter, the clock. No `Stdio`, so it can't write to the log, and the compiler, not a review, keeps the token out of it. Each `let … else` turns a failure into a plain page.

```blood
pub fn vault_shared(config: Config, req: http.Request, route: u32, token: str) -> http.Response needs { Db, Shelf, std.sys.Clock } {
    let from = req.header("Fly-Client-IP") ?? "local"
    if !Shelf.allow("vault-shared $from", seconds_now(), SHARED_PER_MINUTE, 60) { return shared_page(429, "Too many tries. Wait a minute.") }
    let found = try shared_item(if share_token_shape(token) { share_hash(token) } else { "" })
    let .Ok(item) = found else { return shared_page(503, "This can't be opened just now. Try again in a while.") }
    let .Some((id, kind, name)) = item else { return shared_page(404, "This link has expired.") }
    if route == VAULT_SHARED { return shared_page(200, shared_body(token, kind, name)) }
…
}
```
