# You can see which calls change things
app: Lists
source: list/local.blood@247b942

Lists work with no signal, so changes happen on the phone first, and Undo has to put them back. Anything that can change the list has to be handed it with `mut`, where you call it. `found` and `checked_rows` aren't, so you know they only look.

```blood
test "removing and putting away can both be taken back" {
    let v = sample("shopping")
    let kale = found(v, "k")
    remove_here(mut v, "k")
    assert v.sections.len() == 1
    bring_back_here(mut v, [kale])
    assert v.list.open == 2
    check_here(mut v, "f", true)
    let was = checked_rows(v)
    put_away_here(mut v)
    assert v.list.open == 1 && v.checked == 0
    bring_back_here(mut v, was)
    assert v.checked == 1
    uncheck_all_here(mut v)
    assert v.checked == 0 && v.list.open == 2
    bring_back_here(mut v, was)
    assert v.checked == 1
}
```
