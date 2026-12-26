//> using scala 3.9.0
//> using dep dev.zio::zio-json:1.1.0
//> using file ../../../../../Repositories/billding-software/apps/feasts/shared/shared/src/main/scala/com/billding/feasts/Model.scala
//> using file ../../../../../Repositories/billding-software/platform/cookbook/shared/src/main/scala/com/billding/cookbook/Ingredient.scala
//> using file ../../../../../Repositories/billding-software/platform/text/shared/src/main/scala/com/billding/platform/text/Strings.scala
//> using file ../../../../../Repositories/billding-software/platform/text/shared/src/main/scala/com/billding/platform/text/Links.scala
//> using file ../../../../../Repositories/billding-software/platform/text/jvm/src/main/scala/com/billding/platform/text/Platform.scala
// What the Scala app's Feasts tools answer, made with its own code: a recipe as `/api/recipes` encodes it (RecipeStore's
// createdAt and updatedAt are Instant.toString), prepare_groceries' answer (FeastsTools' private Grocery and Prepared, copied),
// and prepare_import's check of a URL and its review link. Run from this directory, with billding-software in ~/Repositories
// and this worktree in ~/Documents/Default Project:
//   scala-cli run scala_mcp_fixtures.sc
// Prints what server/mcp_family_tests.blood has as constants.
import com.billding.feasts.*
import com.billding.cookbook.Ingredient
import com.billding.platform.text.*
import java.net.{URI, URLEncoder}
import java.nio.charset.StandardCharsets.UTF_8
import java.time.Instant
import scala.util.Try
import zio.json.*

final case class Grocery(name: String, amount: Option[Double], unit: Option[String]) derives JsonEncoder
final case class Prepared(title: String, ingredients: List[Grocery], url: String, added: Boolean, next: String) derives JsonEncoder

def quoted(s: String) = s.toJson
val recipe = Recipe("r1", "Soup", Some(4),
  List(Ingredient("i1", "yellow onion", Some(1.0), None, Some("diced")), Ingredient("i2", "stock", Some(0.5), Some("cup")),
    Ingredient("i3", "salt", None, None, None, false), Ingredient("i4", "flour", Some(2.25), Some("cups")), Ingredient("i5", "eggs", Some(12.0))),
  List(Step("s1", "Chop.", List("i1")), Step("s2", "Simmer.")), None, Some("https://example.org/soup#x"), List("dinner", "soup"),
  "ana@example.com", "bo@example.com",
  Instant.ofEpochSecond(1766500000L, 123456000).toString, Instant.ofEpochSecond(1766500001L).toString)
println(s"priv const SCALA_RECIPE: str = ${quoted(recipe.groceriesFirst.toJson)}")
val bare = Recipe("r2", "Toast", createdAt = Instant.ofEpochSecond(1766500002L, 120000000).toString, updatedAt = Instant.ofEpochSecond(1766500003L, 100000).toString)
println(s"priv const SCALA_BARE: str = ${quoted(bare.toJson)}")
val chosen = recipe.ingredients.filter(_.onList)
println(s"priv const SCALA_PREPARED: str = ${quoted(Prepared(recipe.title, chosen.map(i => Grocery(i.name, i.amount, i.unit)), "http://feasts.family.localhost:8090/recipes/r1#groceries", false, "Not added. Offer the recipe link, whose Add to Groceries button adds them.").toJson)}")
for u <- List("https://example.org/soup", "https://example.org/a b", "https://example.org/soup.", "https://user@example.org/x", "http://exa_mple.org/x",
    "www.example.org/x", "ftp://example.org/x", "https://example.org/x?q=a|b", "https://example.org/(a)", "https://example.org/a)", "https://例え.jp/x",
    "https://example.org/%zz", "https://example.org:8080/x?y=1&z=%20#top", "HTTPS://Example.org/x", "https://[::1]/x", "https://example.org/é") do
  val ok = u.length <= 4000 && Links.first(u).contains(u) && Try(URI.create(u)).toOption.exists(x => x.getHost != null && x.getUserInfo == null)
  println(s"""    assert agent_recipe_url(${quoted(u)}) == $ok""")
for u <- List("https://example.org/soup?a=1&b=two words*~", "https://example.org/é#x") do
  println(s"""    assert form_encoded(${quoted(u)}) == ${quoted(URLEncoder.encode(u, UTF_8))}""")
