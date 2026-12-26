//> using scala 3.9.0
//> using dep dev.zio::zio-json:1.1.0
//> using file ../../../../../Repositories/billding-software/apps/help/shared/shared/src/main/scala/com/billding/help/Model.scala
// What the Scala app keeps for Help's reminders, made with its own code: Help's push key as WebPush.load makes it, a record
// and a device sealed as Store seals them (Vault, copied from platform/push), and when Store.next and Store.due say a reminder
// is next due. Run from this directory, with billding-software in ~/Repositories and this worktree in ~/Documents/Default Project:
//   scala-cli run scala_push_fixtures.sc
// Prints what server/help_reminders_tests.blood has as constants. Sealing is random, so each run prints other bytes.
import com.billding.help.*
import java.nio.charset.StandardCharsets.UTF_8
import java.security.{KeyPairGenerator, SecureRandom}
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.time.{Instant, LocalTime, ZoneId}
import javax.crypto.Cipher
import javax.crypto.spec.{GCMParameterSpec, SecretKeySpec}
import zio.json.*

// platform/push Vault.scala, as it is.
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
  def open(label: String, data: Array[Byte]): Array[Byte] =
    cipher(Cipher.DECRYPT_MODE, label, data.take(12)).doFinal(data.drop(12))

// Store.scala's next, and the next time Store.due gives a claimed one, as they are.
def next(now: Instant, reminder: Reminder): Instant =
  val zone = ZoneId.of(reminder.zone)
  val time = LocalTime.parse(reminder.time)
  val today = now.atZone(zone).toLocalDate
  val first = today.atTime(time).atZone(zone).toInstant
  if first.isAfter(now) then first else today.plusDays(1).atTime(time).atZone(zone).toInstant
def claimed(due: Instant, now: Instant, r: Reminder): Instant =
  val tomorrow = due.atZone(ZoneId.of(r.zone)).toLocalDate.plusDays(1).atStartOfDay(ZoneId.of(r.zone)).toInstant
  val after = if tomorrow.isAfter(now) then tomorrow.minusMillis(1) else now
  next(after, r)

def hex(b: Array[Byte]) = b.map(x => f"${x & 0xff}%02x").mkString
val vault = Vault(Array.tabulate[Byte](32)(_.toByte))

// WebPush.load's insert().
val generator = KeyPairGenerator.getInstance("EC")
generator.initialize(ECGenParameterSpec("secp256r1"))
val pair = generator.generateKeyPair()
val point = pair.getPublic.asInstanceOf[ECPublicKey].getW
def coordinate(n: java.math.BigInteger) = (new Array[Byte](32) ++ n.toByteArray).takeRight(32)
val raw = Array[Byte](4) ++ coordinate(point.getAffineX) ++ coordinate(point.getAffineY)
println(s"""priv const SCALA_PUBLIC: str = "${hex(raw)}"""")
println(s"""priv const SCALA_SEALED: str = "${hex(vault.seal("vapid", pair.getPrivate.getEncoded))}"""")

val owner = "ana@example.com"
val state = State("8a2a3e8e-0b1b-4c55-9d1e-6f5f1c1d2e3f", reminder = Some(Reminder("12:00", "UTC", true)))
println(s"""priv const SCALA_RECORD: str = "${hex(vault.seal("profile:" + owner, state.toJson.getBytes(UTF_8)))}"""")
println(s"""priv const SCALA_DEVICE: str = "${hex(vault.seal("push:" + owner, "https://fcm.googleapis.com/fcm/send/abc".getBytes(UTF_8)))}"""")
println(s"// ${state.toJson}")

// (time, zone, now) -> next; (time, zone, due, now) -> claimed. In epoch seconds.
for (time, zone, now) <- List(("12:00", "UTC", 1796126399L), ("08:00", "Pacific/Auckland", 1796155200L), ("00:00", "Asia/Kolkata", 1796148000L),
    ("02:30", "America/Denver", 1772956800L), ("01:30", "America/Denver", 1793512800L), ("00:30", "America/Santiago", 1788660000L)) do
  println(s"""    assert next_at("$time", "$zone", $now) == ${next(Instant.ofEpochSecond(now), Reminder(time, zone, true)).getEpochSecond}""")
for (time, zone, due, now) <- List(("12:00", "UTC", 1796126400L, 1796126401L), ("09:00", "America/Denver", 1772899200L, 1772899205L),
    ("09:00", "America/Denver", 1793458800L, 1793458805L), ("00:00", "America/Santiago", 1788580800L, 1788580801L),
    ("12:00", "UTC", 1795867200L, 1796130000L), ("00:00", "America/Santiago", 1795849200L, 1796130000L),
    ("23:59", "Pacific/Kiritimati", 1796119140L, 1796119200L), ("00:00", "UTC", 1796083200L, 1796083799L)) do
  println(s"""    assert claimed_at("$time", "$zone", $due, $now) == ${claimed(Instant.ofEpochSecond(due), Instant.ofEpochSecond(now), Reminder(time, zone, true)).getEpochSecond}""")
