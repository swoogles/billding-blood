# Three hundred draws, the same every time
app: Secret Santa
source: santa/santa_tests.blood@247b942

Drawing names is random, but the randomness is handed in, and `mut` shows that the draw changes it. So a test can hand in one that starts from a known number. Three hundred draws are checked against every rule, and a draw that breaks one can be run again exactly.

```blood
for seed in 0..300u64 {
    let r = std.rand.seeded(seed)
    let pairs = draw_names(all, avoid, mut r)?
    let gave: Set<u64> = Set.new<u64>()
    let got: Set<u64> = Set.new<u64>()
    for (g, to) in pairs {
        let _ = gave.insert(g)
        let _ = got.insert(to)
        assert all[g].household != all[to].household
        assert !avoid.contains(NeverPair { giver: all[g].email.clone(), receiver: all[to].email.clone() })
    }
    assert pairs.len() == 7 && gave.len() == 7 && got.len() == 7
}
```
