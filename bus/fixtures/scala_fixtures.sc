//> using scala 3.9.0
//> using dep dev.zio::zio-json:1.1.0
// The plans CB Buses (Scala) writes, made with the same codecs as its models.scala, Location.scala and UrlEncoding.scala.
// Run: scala-cli run scala_fixtures.sc   Prints what bus/scala_tests.blood has as constants.
import zio.json.*

enum Location:
  case FourWayUphill, MountaineerSquare, FourwayGunnison, GunnisonCommunitySchools, GunnisonLibrary, EleventhAndVirginia, Safeway,
    TellerAndHighwayFifty, Western, DenverAndHighwayOneThirtyFive, SpencerAndHighwayOneThirtyFive, TallTexan, OhioCreek, Almont,
    CBSouth, Riverland, BrushCreek, Riverbend, RecCenter

object Location:
  given JsonCodec[Location] = JsonCodec.int.transform(Location.fromOrdinal, _.ordinal)

case class WallTime(minutes: Int)
object WallTime:
  // Minutes.safe: a time wraps around the day.
  def apply(m: Int): WallTime = new WallTime(((m % 1440) + 1440) % 1440)
  given JsonCodec[WallTime] = JsonCodec.int.transform(apply, _.minutes)

case class LocationWithTime(l: Location, t: WallTime) derives JsonCodec

// RouteName: southbound is 0, northbound 1.
case class Seg(r: Int, s: LocationWithTime, e: LocationWithTime, id: Long)
object Seg:
  private case class Wire(r: Int, s: LocationWithTime, e: LocationWithTime, id: Option[Long] = None) derives JsonCodec
  given JsonCodec[Seg] = JsonCodec[Wire].transform(w => Seg(w.r, w.s, w.e, w.id.getOrElse(0L)), x => Wire(x.r, x.s, x.e, Some(x.id)))

case class Plan(l: Seq[Seg]) derives JsonCodec
case class SavedPlan(id: String, name: Option[String], plan: Plan) derives JsonCodec
case class Draft(plan: Plan, savedPlanId: Option[String], date: String) derives JsonCodec

def seg(r: Int, a: Location, from: Int, b: Location, to: Int, id: Long) = Seg(r, LocationWithTime(a, WallTime(from)), LocationWithTime(b, WallTime(to)), id)

// 8:26 AM Rec Center -> 9:32 AM Mountaineer Square, then 9:45 AM back.
val day = Plan(Seq(seg(1, Location.RecCenter, 506, Location.MountaineerSquare, 572, 5183748291746283910L), seg(0, Location.MountaineerSquare, 585, Location.RecCenter, 631, -4021938475610293847L)))
// The last bus down arrives after midnight, so its time wraps to 12:16 AM; the other leaves from the 4-way.
val night = Plan(Seq(seg(0, Location.MountaineerSquare, 1410, Location.RecCenter, 1456, 77L)))
val fourWay = Plan(Seq(seg(0, Location.FourWayUphill, 408, Location.RecCenter, 446, 12L)))
val extra = Plan(Seq(seg(1, Location.RecCenter, 506, Location.MountaineerSquare, 572, 9L), seg(1, Location.RecCenter, 536, Location.Safeway, 544, 10L)))
// A bus the timetable doesn't have.
val gone = Plan(Seq(seg(1, Location.RecCenter, 507, Location.MountaineerSquare, 573, 3L)))

def url(p: Plan) = java.util.Base64.getUrlEncoder.encodeToString(p.toJson.getBytes())

def show(name: String, v: String) = println(s"$name\t$v")
show("DAY_JSON", day.toJson)
show("DAY_URL", url(day))
show("NIGHT_JSON", night.toJson)
show("FOUR_WAY_JSON", fourWay.toJson)
show("EXTRA_URL", url(extra))
show("GONE_URL", url(gone))
show("SAVED_NAMED", SavedPlan("0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a001", Some("Ski day"), day).toJson)
show("SAVED_PLAIN", SavedPlan("0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002", None, night).toJson)
show("SAVED_GONE", SavedPlan("0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a003", Some("Old season"), gone).toJson)
show("DRAFT", Draft(fourWay, Some("0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002"), "2026-12-24").toJson)
show("INDEX", List("0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a001", "0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a002", "0b1c1f4e-8f0d-4f0a-9d53-7a31c1f9a003").toJson)
