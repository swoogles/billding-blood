# All of it happens, or none
app: Every app
source: server/db.blood@370cf54

A database transaction as an ordinary function. It passes on whatever its body needs and however its body can fail. The defer undoes everything if it returns early or fails, however that happens.

```blood
pub fn all_or_nothing<T>(stage: str, body: || -> T from { body } fails E) -> T needs { Db } fails { DbFailed, E } {
    Db.begin(stage)?
    let kept = false
    defer { if !kept { Db.end(stage, false) ?? () } }
    let out: T = body()?
    kept = true
    Db.end(stage, true)?
    out
}
```
