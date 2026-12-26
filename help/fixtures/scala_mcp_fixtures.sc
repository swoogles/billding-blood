//> using scala 3.9.0
//> using dep dev.zio::zio-json:1.1.0
//> using file ../../../../../Repositories/billding-software/apps/help/shared/shared/src/main/scala/com/billding/help/Model.scala
// A Help record as the Scala app seals it (Store.encode, with platform/push Vault.scala as it is), and what the Scala app's MCP
// reads of it answer: `/api/me`'s moments, documents and library.cards, encoded by its own code. Run from this directory, with
// billding-software in ~/Repositories and this worktree in ~/Documents/Default Project:
//   scala-cli run scala_mcp_fixtures.sc
// Prints what server/mcp_family_tests.blood has as constants. Sealing is random, so each run prints other bytes.
import com.billding.help.*
import java.nio.charset.StandardCharsets.UTF_8
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.{GCMParameterSpec, SecretKeySpec}
import zio.json.*

final class Vault(key: Array[Byte]):
  require(key.length == 32)
  private val secret = SecretKeySpec(key, "AES")
  private val random = SecureRandom()
  private def cipher(mode: Int, label: String, iv: Array[Byte]) =
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(mode, secret, GCMParameterSpec(128, iv))
    c.updateAAD(label.getBytes(UTF_8))
    c
  def seal(label: String, data: Array[Byte]): Array[Byte] =
    val iv = new Array[Byte](12)
    random.nextBytes(iv)
    iv ++ cipher(Cipher.ENCRYPT_MODE, label, iv).doFinal(data)

def hex(b: Array[Byte]) = b.map(x => f"${x & 0xff}%02x").mkString
val vault = Vault(Array.tabulate[Byte](32)(_.toByte))

val owner = "ana@example.com"
val doc = "5b0c7a2e-1f3d-4e8a-9c6b-2d4e6f8a0b1c"
val state = State(
  "8a2a3e8e-0b1b-4c55-9d1e-6f5f1c1d2e3f",
  library = Library(cards = List(Highlight("Go outside", Some(2), None), Highlight("Rest", None, Some(doc)))),
  documents = List(Document(doc, "Notes.pdf")),
  moments = List(Moment("Calm", "Good", 1766500000000L, Some("What helped?"), Some("A walk")), Moment("Sad", "Down", 1766400000000L)),
)
println(s"""priv const SCALA_HELP: str = "${hex(vault.seal("profile:" + owner, state.toJson.getBytes(UTF_8)))}"""")
println(s"""priv const SCALA_MOMENTS: str = ${state.moments.toJson.toJson}""")
println(s"""priv const SCALA_DOCUMENTS: str = ${state.documents.toJson.toJson}""")
println(s"""priv const SCALA_CARDS: str = ${state.library.cards.toJson.toJson}""")
println(s"""priv const SCALA_FIRST: str = ${state.moments.headOption.toJson.toJson}""")
