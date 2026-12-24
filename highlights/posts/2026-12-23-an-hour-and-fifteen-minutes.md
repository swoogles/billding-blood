# "1 hour and 15 minutes"
app: Family Feasts
source: cookbook/times.blood@4d04f0d

A recipe's steps start their own timers, so the page has to read times as people write them. After "1 hour" it looks for a smaller unit: minutes, not another hour. One condition finds the second time, names its three parts, and compares them. When there isn't one, `more` and `after` don't exist, so nothing can use them by mistake.

```blood
priv fn span_at(ws: Vec<str>, i: u64) -> Option<(f64, u64)> {
    let .Some((seconds, unit, next)) = one_span(ws, i) else { return .None }
    let from = if word_at(ws, next) == "and" { next + 1 } else { next }
    if one_span(ws, from) is .Some((more, smaller, after)) && smaller < unit { return .Some((seconds + more, after)) }
    .Some((seconds, next))
}
```
