# Both dates make sense, or neither is used
app: Dance
source: dance/schedule.blood@247b942

A rehearsal's start and end are read together. If either can't be understood, the whole schedule is refused, because a date that goes missing without a word is worse than none. After the `else`, all four values are there, with nothing left to check.

```blood
for e in w.events {
    let (.Some((day, from)), .Some((last, end))) = (moment(e.start), moment(e.end)) else { return .None }
    // One that ends at midnight or after goes on to the end of its day.
    let to = if last == day { end } else { 1440 }
```
