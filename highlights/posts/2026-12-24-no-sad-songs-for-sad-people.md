# No sad songs for someone who's sad
app: Help
source: help/depths_tests.blood@2566721

Each feeling in a check-in has its own sound. Someone feeling low should hear a warm chord, never a falling minor one, and this test says so in music terms: every chord a feeling settles on has a major third, and anger's has no third at all. Change a note and the promise breaks before anyone hears it.

```blood
test "the chords a feeling settles on are major, never minor" {
    for g in 0..3u64 {
        let chord = last_chord(into_words(g, 0).parts)
        assert has(chord, 1.26) && !has(chord, 1.189)
    }
    // Anger settles on open ground, with no third at all.
    let ground = last_chord(into_words(3, 0).parts)
    assert has(ground, 1.498) && !has(ground, 1.26) && !has(ground, 1.189)
}
```
