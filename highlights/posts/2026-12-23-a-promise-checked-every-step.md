# A promise, checked at every step
app: Traffic
source: traffic/traffic_tests.blood@370cf54

Ten minutes of traffic, a tenth of a second at a time. At each step, wherever two lanes cross, one of them has to be clear. The comprehension says who's in the way, and the assert says the whole promise.

```blood
for c in s.road.crossings {
    let a = [car for car in s.road.lanes[c.a].cars if in_the_way(car, c.at_a)].len()
    let b = [car for car in s.road.lanes[c.b].cars if in_the_way(car, c.at_b)].len()
    assert a == 0 || b == 0
}
```
