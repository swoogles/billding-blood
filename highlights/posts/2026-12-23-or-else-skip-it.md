# This, or that, or skip it
app: Secret Santa
source: santa/exchanges.blood@247b942

Finding the links in a wish list. Each word may have one kind of link, or the other, or none. `??` says what to use when there's nothing, and that can be `continue`: go on to the next word. After this line, `from` is always a real place in the word.

```blood
pub fn links_in(text: str) -> Vec<str> {
    let out: Vec<str> = []
    for word in txt.words_of(text) {
        let from: u64 = word.find("https://") ?? (word.find("http://") ?? continue)
        let link = word[from..].clone()
```
