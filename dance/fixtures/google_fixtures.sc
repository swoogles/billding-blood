//> using scala 3.9.0
// What the Scala app's Google calendar routes make, for dance/google_tests.blood: the organizer's refresh token sealed as
// GooglePublisher.encrypt does (Vault.scala and Hash.scala, which use only the JDK, copied as they are), and the state and
// PKCE challenge GoogleSubscriptions.start makes from a verifier.
// Run: scala-cli run google_fixtures.sc   Prints what dance/google_tests.blood has as constants. The seal differs each run (its IV is random).
import java.nio.charset.StandardCharsets.UTF_8
import java.security.{MessageDigest, SecureRandom}
import java.util.Base64
import javax.crypto.{Cipher, Mac}
import javax.crypto.spec.{GCMParameterSpec, SecretKeySpec}

// platform/text/jvm/.../Hash.scala
object Hash:
  def sha256(bytes: Array[Byte]): Array[Byte] = MessageDigest.getInstance("SHA-256").digest(bytes)
  def sha256(text: String): Array[Byte]       = sha256(text.getBytes(UTF_8))
  def hmac(key: Array[Byte], text: String): Array[Byte] =
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(key, "HmacSHA256"))
    mac.doFinal(text.getBytes(UTF_8))
  def base64Url(bytes: Array[Byte]): String = Base64.getUrlEncoder.withoutPadding.encodeToString(bytes)

// platform/push/.../Vault.scala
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

// apps/dance/.../GooglePublisher.scala: the key is worked out from AUTH_SIGNING_KEY as written, not decoded.
val signing = "c2NhbGEgc2lnbmluZyBrZXkgZm9yIHRlc3RzIG9ubHkhIQ=="
val vault = Vault(Hash.hmac(signing.getBytes(UTF_8), "dance/google-publisher/v1"))
val refresh = "1//0refresh-token_for-tests.only"
val box = Base64.getEncoder.encodeToString(vault.seal("", refresh.getBytes(UTF_8)))
assert(String(vault.open("", Base64.getDecoder.decode(box)), UTF_8) == refresh)
println(s"signing text: $signing")
println(s"refresh:      $refresh")
println(s"sealed:       $box")

// apps/dance/.../GoogleSubscriptions.scala: hash, the state and the code challenge.
def hash(s: String) = Hash.base64Url(Hash.sha256(s))
val verifier = "dGhpcyBpcyBhIHZlcmlmaWVyIGZvciB0ZXN0cyBvbmx5IQ"
for action <- List("connect", "publish", "uprising.ics") do println(s"state $action: ${action + ":" + hash(action + ":" + verifier)}")
println(s"challenge:    ${hash(verifier)}")
