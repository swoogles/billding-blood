# A shared link sees only what's named
app: Move the Butte
source: dance/crew.blood@c83ba47

A leader's link lets one piece's dancers in without signing in. `for_crew` builds what they see. Every field of `View` has a default, so whatever it leaves unnamed (who leads, being an admin, adding videos) stays empty or false. `filter` keeps only the piece's own, and `??` counts a to-do meant for no piece as one for everyone.

```blood
pub fn View.for_crew(v: View, piece: str) -> View {
    View {
        prefs: Prefs { pieces: [piece.clone()], chosen: true },
        // Its own and those for everyone.
        todos: v.todos.filter { t => (t.piece ?? piece) == piece },
        videos: v.videos.filter { one => one.piece == piece && !one.failed },
        music: v.music.filter { one => one.piece == piece },
        google: v.google.clone(),
        crew: piece.clone(),
    }
}
```
