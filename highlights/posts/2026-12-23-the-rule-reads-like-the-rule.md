# The rule of the road, written as the rule
app: Traffic
source: traffic/giving_way.blood@370cf54

Do I have to stop for that other car? It depends on what they're doing, and each answer sits beside its case. The match is an expression, so there's no variable to forget to set, and leaving out a case doesn't compile.

```blood
let stop = match o.way {
    .Going => soonest(o.speed, r.lanes[m.other].limit, their_far) > soonest(c.speed, r.lanes[lane].limit, near),
    .Waiting(t) => r.lanes[lane].line is .None && t > COURTESY && easily,
    .Approaching => false,
}
```
