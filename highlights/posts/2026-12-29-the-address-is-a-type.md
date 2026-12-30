# The address is a value, not a string
app: Highlights
source: apps/highlights/client/reader.blood@bca2ab5

In the web version of Highlights, the browser's address says which highlight is showing and whether the list is open. `Place` holds both. Implementing `web.Route` is the only place it turns into text and back, so a link, the Back button and a pasted address all reach the reader as the same `Place`. `Eq` lets a test check that every place comes back unchanged.

```blood
@derive(Eq, Show, Default, web.Wire)
pub struct Place {
    pub show: str = ""
    pub all: bool = false
}
…
impl web.Route for Place {
    fn parse(path: str) -> Option<Self> { .Some(Place.of(path)) }
    fn href(p: Self) -> str { p.address() }
}
```
