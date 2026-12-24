# Every kind of address, named
app: Every app
source: server/host.blood@370cf54

One server answers for every app, so the first question about a request is whose it is. The answer isn't a string to pick apart later. It's one of six things, and only the ones about an app carry its name.

```blood
pub enum Site { Auth, App(str), Home, Bare, Short(str), Unknown }
…
pub fn site_of(hostname: str, base_domain: str) -> Site {
    if hostname == "auth.$base_domain" { return .Auth }
    if hostname == base_domain { return .Home }
    if hostname == "www.$base_domain" { return .Bare }
    for a in apps() { if hostname == "${a.subdomain}.$base_domain" { return .App(a.name.clone()) } }
```
