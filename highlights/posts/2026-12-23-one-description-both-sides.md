# One description, both ends
app: Discuss
source: discuss/api.blood@247b942

Who has the talking stick, and for how long. The server and the page are both written in Blood and built from this same struct, so they can't disagree about a name or a type. One line has the JSON written and read for them, and each field says what it is when nothing was sent.

```blood
/// Who may talk now. `holder` has the stick for `left` more seconds at most, or it's free when that's "". The reader
/// has to let someone else go first for `rest` more seconds.
@derive(std.Json)
pub struct Stick {
    pub holder: str = "",
    pub mine: bool = false,
    pub left: u64 = 0,
    pub rest: u64 = 0,
}
```
