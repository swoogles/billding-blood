# The name is only written once
app: Lines
source: lines/practice.blood@247b942

Four ways to practice your lines, each with a name used in links. Leave one out of the `match` and it doesn't compile. Reading a name back doesn't repeat them: it asks each way what it's called, so the two directions can't drift apart.

```blood
pub fn Practice.id(p: Practice) -> str {
    match p { .Full => "full", .Cues => "cues", .FirstWords => "first-words", .FirstLetters => "first-letters" }
}
…
pub fn Practice.from_id(id: str) -> Practice {
    for p in PRACTICES { if p.id() == id { return p } }
    .Full
}
```
