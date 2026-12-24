# The exception, right above the rule
app: Feasts
source: feasts/pages.blood@50bd386

Paste a recipe link and the site may refuse. This turns its answer into advice. Arms are tried in order, so one site's exception sits on the line above the rule everyone else gets: the same pair of codes, with a guard. An arm can name several codes at once, and every refusal comes with something to say.

```blood
pub fn refusal_for(host: str, status: u16, path: str) -> Option<str> {
    match status {
        s if s >= 200 && s < 300 => .None,
        404 | 410 => .Some("$host says that page does not exist. Check the link and try again."),
        401 | 402 => .Some(signing_in(host)),
        403 | 429 if is_nyt(host) => .Some(nyt_verdict(host, path, true)),
        403 | 429 => .Some("$host would not let the app read this page; some sites block anything that is not a person's browser. $SCREENSHOTS"),
        _ => .Some("$host had a problem showing that page (error $status). Try again later, $OR_SCREENSHOTS"),
    }
}
```
