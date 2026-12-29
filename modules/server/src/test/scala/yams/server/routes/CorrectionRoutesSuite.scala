package yams.server.routes

import yams.core.*

import cats.effect.IO
import cats.syntax.all.*
import io.circe.Json
import org.http4s.*

import munit.CatsEffectSuite

/** Catching up, correcting and rewinding, and the history they leave in the snapshot. */
class CorrectionRoutesSuite extends CatsEffectSuite, RouteFixtures:

  /** Sent by Bea: any player may score for another, correct and rewind. */
  private def send(p: Players, command: String, body: String): IO[(Status, Json)] =
    p.app.call(Method.POST, s"/games/${p.gameId}/$command", Some(p.bea._2), Some(json(body)))

  private def scoreBody(who: (String, String), category: String, points: Int, more: String = "") =
    s"""{"playerId":"${who._1}","category":"$category","points":$points$more}"""

  private def extraBody(who: (String, String), more: String = "") =
    s"""{"playerId":"${who._1}","crossOut":"ONES"$more}"""

  private def correction(who: (String, String), category: String, seen: Int, points: Option[Int]) =
    val value = points.fold("null")(_.toString)
    s"""{"playerId":"${who._1}","category":"$category","seen":$seen,"points":$value}"""

  /** Ana has entered `ana` in `box`, Bea 20 in Chance; it is Ana's turn in round 2. */
  private def oneRound(box: String, ana: Int): IO[Players] =
    started.flatTap(p =>
      send(p, "scores", scoreBody(p.ana, box, ana)) *> send(p, "scores", scoreBody(p.bea, "CHANCE", 20))
    )

  private def view(p: Players): IO[Json] =
    p.app.call(Method.GET, s"/games/${p.gameId}", Some(p.ana._2)).map(_._2)

  private def sheet(game: Json, seat: Int) = game.hcursor.downField("sheets").downN(seat)

  private def boxes(game: Json, seat: Int) = sheet(game, seat).get[Json]("boxes")

  private val staleTurn = (Status.Conflict, "STALE_TURN")

  test("corrections replaces the points of a box and keeps the turn"):
    for
      p <- oneRound("SIXES", 18)
      r <- send(p, "corrections", correction(p.ana, "SIXES", 18, Some(12)))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(boxes(r._2, 0), Right(json("""{"SIXES":12}""")))
      assertEquals(str(r._2, "currentPlayerId"), p.ana._1)

  test("corrections with null points empties the box, which a catch-up refills out of turn"):
    for
      p       <- oneRound("SIXES", 18)
      _       <- send(p, "scores", scoreBody(p.ana, "CHANCE", 5))
      deleted <- send(p, "corrections", correction(p.ana, "SIXES", 18, None))
      stale   <- send(p, "scores", scoreBody(p.ana, "FIVES", 15, ""","catchUp":true,"owed":2"""))
      caught  <- send(p, "scores", scoreBody(p.ana, "FIVES", 15, ""","catchUp":true,"owed":1"""))
    yield
      assertEquals(boxes(deleted._2, 0), Right(json("""{"CHANCE":5}""")))
      assertEquals(sheet(deleted._2, 0).get[Int]("owed"), Right(1))
      assertEquals(code(stale), staleTurn)
      assertEquals(caught._1, Status.Ok)
      assertEquals(sheet(caught._2, 0).get[Int]("owed"), Right(0))
      assertEquals(str(caught._2, "currentPlayerId"), p.bea._1)

  test("extra-yams can be a catch-up"):
    for
      p <- oneRound("YAMS", 50)
      _ <- send(p, "scores", scoreBody(p.ana, "SIXES", 18))
      _ <- send(p, "corrections", correction(p.ana, "SIXES", 18, None))
      r <- send(p, "extra-yams", extraBody(p.ana, ""","catchUp":true,"owed":1"""))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(sheet(r._2, 0).get[Json]("extraYams"), Right(json("""{"crossOut":"ONES"}""")))
      assertEquals(str(r._2, "currentPlayerId"), p.bea._1)

  test("a catch-up for someone who owes nothing is STALE_TURN, on their own turn too"):
    for
      p     <- oneRound("YAMS", 50)
      score <- send(p, "scores", scoreBody(p.ana, "SIXES", 18, ""","catchUp":true"""))
      extra <- send(p, "extra-yams", extraBody(p.ana, ""","catchUp":true"""))
    yield List(score, extra).foreach(r => assertEquals(code(r), staleTurn))

  test("a turn for another round is STALE_TURN, and for the round being played it counts"):
    for
      p     <- oneRound("YAMS", 50)
      score <- send(p, "scores", scoreBody(p.ana, "SIXES", 18, ""","catchUp":false,"round":1"""))
      extra <- send(p, "extra-yams", extraBody(p.ana, ""","round":1"""))
      now   <- send(p, "scores", scoreBody(p.ana, "SIXES", 18, ""","catchUp":false,"round":2"""))
    yield
      List(score, extra).foreach(r => assertEquals(code(r), staleTurn))
      assertEquals(now._1, Status.Ok)

  test("INVALID_REQUEST 400 when catchUp, round or owed has the wrong type"):
    for
      p <- started
      r <- List("catchUp" -> "1", "round" -> "true", "owed" -> "[]").traverse((field, value) =>
        send(p, "scores", scoreBody(p.ana, "CHANCE", 5, s""","$field":$value""")).map(field -> _)
      )
    yield r.foreach: (field, response) =>
      assertEquals(code(response), (Status.BadRequest, "INVALID_REQUEST"))
      assertEquals(response._2.hcursor.downField("details").get[String]("field"), Right(field))

  test("a correction without points is INVALID_REQUEST, not a delete"):
    for
      p     <- oneRound("SIXES", 18)
      r     <- send(p, "corrections", s"""{"playerId":"${p.ana._1}","category":"SIXES","seen":18}""")
      after <- view(p)
    yield
      assertEquals(code(r), (Status.BadRequest, "INVALID_REQUEST"))
      assertEquals(r._2.hcursor.downField("details").get[String]("field"), Right("points"))
      assertEquals(boxes(after, 0), Right(json("""{"SIXES":18}""")))

  test("a correction of a value the box no longer holds is STALE_TURN"):
    for
      p <- oneRound("SIXES", 18)
      r <- send(p, "corrections", correction(p.ana, "SIXES", 12, Some(24)))
    yield assertEquals(code(r), staleTurn)

  // An old app does not know corrections: what it offers to undo is an older move.
  test("undo right after a correction is STALE_TURN and reverts nothing"):
    for
      p     <- oneRound("SIXES", 18)
      _     <- send(p, "corrections", correction(p.ana, "SIXES", 18, Some(12)))
      r     <- send(p, "undo", s"""{"playerId":"${p.ana._1}"}""")
      after <- view(p)
    yield
      assertEquals(code(r), staleTurn)
      assertEquals(boxes(after, 0), Right(json("""{"SIXES":12}""")))

  test("CORRECTION_NOT_ALLOWED 422 carries the category"):
    for
      p <- oneRound("YAMS", 50)
      _ <- send(p, "extra-yams", extraBody(p.ana))
      r <- send(p, "corrections", correction(p.ana, "YAMS", 50, None))
    yield
      assertEquals(code(r), (Status.UnprocessableContent, "CORRECTION_NOT_ALLOWED"))
      assertEquals(r._2.hcursor.get[Json]("details"), Right(json("""{"category":"YAMS"}""")))

  test("moves lists every move, oldest first, and lastAction is null after a correction"):
    for
      p <- oneRound("YAMS", 50)
      _ <- send(p, "extra-yams", extraBody(p.ana))
      _ <- send(p, "corrections", correction(p.bea, "CHANCE", 20, Some(21)))
      r <- send(p, "corrections", correction(p.bea, "CHANCE", 21, None))
    yield
      val (ana, bea) = (p.ana._1, p.bea._1)
      def move(number: Int, kind: String, player: String, category: String, rest: String) =
        s"""{"number":$number,"type":"$kind","playerId":"$player","enteredBy":"$bea",
           |"category":"$category"$rest}""".stripMargin
      val expected = List(
        move(1, "SCORED", ana, "YAMS", ""","points":50"""),
        move(2, "SCORED", bea, "CHANCE", ""","points":20"""),
        move(3, "EXTRA_YAMS", ana, "ONES", ""),
        move(4, "CORRECTED", bea, "CHANCE", ""","points":21,"before":20"""),
        move(5, "CORRECTED", bea, "CHANCE", ""","before":21"""),
      )
      assertEquals(r._2.hcursor.get[Json]("moves"), Right(json(expected.mkString("[", ",", "]"))))
      assertEquals(r._2.hcursor.get[Json]("lastAction"), Right(Json.Null))
      assertEquals(r._2.hcursor.get[Int]("round"), Right(2))

  test("rewind reverts the named move and every move after it"):
    for
      p <- oneRound("SIXES", 18)
      r <- send(p, "rewind", """{"to":1,"latest":2}""")
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(r._2.hcursor.get[Json]("moves"), Right(Json.arr()))
      assertEquals(boxes(r._2, 0), Right(Json.obj()))
      assertEquals(str(r._2, "currentPlayerId"), p.ana._1)

  test("a rewind from a screen that is behind is STALE_TURN"):
    for
      p <- oneRound("SIXES", 18)
      r <- send(p, "rewind", """{"to":1,"latest":1}""")
    yield assertEquals(code(r), staleTurn)

  test("a finished game takes corrections and rewinds: emptying a box or undoing the last one reopens it"):
    for
      p <- started
      _ <- Category.values.toList.traverse_(c =>
        List(p.ana, p.bea).traverse_(who => send(p, "scores", scoreBody(who, catName(c), 0)))
      )
      replaced <- send(p, "corrections", correction(p.ana, "CHANCE", 0, Some(9)))
      deleted  <- send(p, "corrections", correction(p.ana, "CHANCE", 9, None))
      rewound  <- send(p, "rewind", """{"to":26,"latest":28}""")
    yield
      assertEquals(str(replaced._2, "status"), "FINISHED")
      assertEquals(str(deleted._2, "status"), "IN_PROGRESS")
      assertEquals(str(deleted._2, "currentPlayerId"), p.ana._1)
      assertEquals(str(rewound._2, "status"), "IN_PROGRESS")
      assertEquals(str(rewound._2, "currentPlayerId"), p.bea._1)
end CorrectionRoutesSuite
