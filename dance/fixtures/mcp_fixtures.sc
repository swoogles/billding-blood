//> using scala 3.9.0
//> using dep dev.zio::zio-json:1.1.0
//> using file ../../../../../Repositories/billding-software/apps/dance/shared/shared/src/main/scala/com/billding/dance/Butte.scala
//> using file ../../../../../Repositories/billding-software/platform/text/shared/src/main/scala/com/billding/platform/text/Strings.scala
//> using file ../../../../../Repositories/billding-software/platform/text/jvm/src/main/scala/com/billding/platform/text/Platform.scala
// What the Scala app's Move the Butte tools answer, made with its own code: schedule events as `get_schedule` encodes them,
// someone's picks (`/api/me`), the leaders' to-dos (`/api/todos`), the videos (`/api/videos`, each `version` being
// Integer.toHexString of its file's key's hashCode, as Videos.Row has it), and DanceTools' small answers. Run from this
// directory, with billding-software in ~/Repositories and this worktree in ~/Documents/Default Project:
//   scala-cli run mcp_fixtures.sc
// Prints what server/mcp_family_tests.blood has as constants.
import com.billding.dance.*
import zio.json.*

def quoted(s: String) = s.toJson
val events = Butte.events.filter(e => Set("uprising-2026-12-13", "first-showing", "show-opening", "stage-day")(e.id))
println(s"priv const SCALA_EVENTS: str = ${quoted(events.toJson)}")
println(s"priv const SCALA_PREFS: str = ${quoted(Prefs(Set("uprising"), Set("t1", "t2"), List(OwnTodo("o1", "Buy skates", piece = Some("roller-disco")), OwnTodo("o2", "Stretch", true)), true).toJson)}")
println(s"priv const SCALA_NO_PREFS: str = ${quoted(Prefs().toJson)}")
println(s"priv const SCALA_TODOS: str = ${quoted(TodoList(List(Todo("t1", "Bring water", Some("uprising")), Todo("t2", "Old one")), true, Set("uprising", "roller-disco")).toJson)}")
val key = "dance/videos/v1/720.mp4"
println(s"priv const SCALA_VIDEOS: str = ${quoted(VideoList(List(Video("v1", "uprising", "Run-through", Integer.toHexString(key.hashCode), 1234L, Some(-1.5)),
  Video("v2", "roller-disco", "Warm-up", "", 0L, None, true, "Making it.")), false, Set("v1")).toJson)}")
for k <- List(key, "a", "", "ünïcødé/😀.mp4", "dance/videos/1f3d4e8a-9c6b-2d4e-6f8a-0b1c5b0c7a2e/file.mp4") do
  println(s"    assert java_hash_hex(${quoted(k)}) == ${quoted(Integer.toHexString(k.hashCode))}")
println(s"priv const SCALA_PRACTICE: str = ${quoted(Map("piece" -> "Uprising", "url" -> "http://dance.localhost:8090/?piece=uprising#music").toJson)}")
println(s"priv const SCALA_LEFT: str = ${quoted(Map("remaining" -> 3).toJson)}")
println(s"priv const SCALA_NONE: str = ${quoted(Option.empty[Event].toJson)}")
