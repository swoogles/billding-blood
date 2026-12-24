# Any of the three may fail, and it still draws
app: TRMNL
source: server/trmnl_gather.blood@7ffc088

The kitchen display shows a saying, a recipe or a highlight, by chance. The first two need the database, which may be down. The question marks pass a failure along, try gathers them in one place, and the loop just goes on to the next. The signature has no fails, so the compiler has checked that none gets out.

```blood
priv fn some_fun(assets: Assets) -> panel.Fun needs { Db, std.sys.Random, std.sys.Stdio } {
    let toss: Vec<u8> = std.sys.Random.bytes(2) catch { _ => [0, 0] }
    for turn in 0..3u64 {
        let found: Option<panel.Fun> = try {
            match (toss[0].to_u64() + turn) % 3 { 0 => any_saying()?, 1 => any_recipe()?, _ => any_highlight(assets, toss[1].to_u64()) }
        } catch { _ => left_off<panel.Fun>("fun") }
        if found is .Some(f) { return f.clone() }
    }
    .Nothing
}
```
