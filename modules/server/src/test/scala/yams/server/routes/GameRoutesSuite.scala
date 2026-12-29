package yams.server.routes

import yams.core.*
import yams.server.*

import cats.effect.Clock
import cats.effect.IO
import cats.syntax.all.*
import io.circe.Json
import io.circe.parser.parse
import org.http4s.*
import org.http4s.circe.*

import munit.CatsEffectSuite
import org.typelevel.ci.*
import org.typelevel.log4cats.Logger
import org.typelevel.log4cats.slf4j.Slf4jLogger

class GameRoutesSuite extends CatsEffectSuite:

  private given Logger[IO] = Slf4jLogger.getLogger[IO]

  private val Base = "/api/v1"

  private val makeService: IO[GameService] =
    (InMemoryGameRepository.make, GameHub.make, TestIdSource.make).mapN((repo, hub, ids) =>
      GameService(repo, hub, ids, Clock[IO])
    )

  private val makeApp: IO[Http4sApp] = makeService.map(svc => App(Edge(GameRoutes(svc))))

  /** A route table under test: `call` runs a request in memory and returns status and JSON body. */
  final private class App(app: HttpApp[IO]):
    def call(
        method: Method,
        path: String,
        token: Option[String] = None,
        body: Option[Json] = None,
    ): IO[(Status, Json)] =
      val base      = Request[IO](method, Uri.unsafeFromString(Base + path))
      val withToken = token.fold(base)(t => base.putHeaders(Header.Raw(ci"X-Player-Token", t)))
      val req       = body.fold(withToken)(b => withToken.withEntity(b))
      app.run(req).flatMap(res =>
        res.bodyText.compile.string.map(s => (res.status, parse(s).getOrElse(Json.Null)))
      )

    def raw(req: Request[IO]): IO[Response[IO]] = app.run(req)

    def raw(path: String, token: Option[String], text: String): IO[(Status, Json)] =
      val base = Request[IO](Method.POST, Uri.unsafeFromString(Base + path)).withEntity(text)
      val req  = token.fold(base)(t => base.putHeaders(Header.Raw(ci"X-Player-Token", t)))
      app.run(req).flatMap(res =>
        res.bodyText.compile.string.map(s => (res.status, parse(s).getOrElse(Json.Null)))
      )
  end App
  private type Http4sApp = App

  private def json(s: String): Json = parse(s).getOrElse(fail(s"bad json literal: $s"))

  private def str(j: Json, field: String): String =
    j.hcursor.get[String](field).getOrElse(fail(s"no $field in $j"))

  private case class Players(
      app: App,
      gameId: String,
      code: String,
      ana: (String, String),
      bea: (String, String),
  )

  /** Ana creates a game, Bea joins; nobody has started it yet. Tuples are (playerId, token). */
  private def lobby: IO[Players] =
    for
      app <- makeApp
      c   <- app.call(Method.POST, "/games", body = Some(json("""{"playerName":"Ana"}""")))
      code = str(c._2, "joinCode")
      j <- app.call(
        Method.POST,
        "/games/join",
        body = Some(json(s"""{"joinCode":"$code","playerName":"Bea"}""")),
      )
    yield Players(
      app,
      str(c._2, "gameId"),
      code,
      (str(c._2, "playerId"), str(c._2, "playerToken")),
      (str(j._2, "playerId"), str(j._2, "playerToken")),
    )

  private def started: IO[Players] =
    lobby.flatTap(p => p.app.call(Method.POST, s"/games/${p.gameId}/start", Some(p.ana._2)))

  private def score(p: Players, by: String, forPlayer: String, category: String, points: Json) =
    p.app.call(
      Method.POST,
      s"/games/${p.gameId}/scores",
      Some(by),
      Some(json(s"""{"playerId":"$forPlayer","category":"$category","points":${points.noSpaces}}""")),
    )

  private def code(r: (Status, Json)): (Status, String) = (r._1, str(r._2, "code"))

  test("category names are UPPER_SNAKE_CASE"):
    assertEquals(
      Category.values.toList.map(yams.server.json.Codecs.categoryName),
      List(
        "ONES",
        "TWOS",
        "THREES",
        "FOURS",
        "FIVES",
        "SIXES",
        "THREE_OF_A_KIND",
        "FOUR_OF_A_KIND",
        "FULL_HOUSE",
        "SMALL_STRAIGHT",
        "LARGE_STRAIGHT",
        "YAMS",
        "CHANCE",
      ),
    )

  test("category names do not depend on the JVM's default locale"):
    // Upper-casing "Fives" in Turkish yields a dotted capital I.
    val turkish = java.util.Locale.forLanguageTag("tr-TR")
    IO(java.util.Locale.getDefault)
      .bracket(_ =>
        IO(java.util.Locale.setDefault(turkish)) *>
          IO(Category.values.toList.map(yams.server.json.Codecs.categoryName))
      )(previous => IO(java.util.Locale.setDefault(previous)))
      .map(names => assert(names.contains("FIVES"), names.toString))

  test("every category name decodes back to its category"):
    import yams.server.json.Codecs.given
    Category.values.toList.foreach: c =>
      assertEquals(yams.server.json.Codecs.categoryJson(c).as[Category], Right(c))

  test("POST /games creates a game: 201 with the host's ids and token"):
    for
      app <- makeApp
      r   <- app.call(Method.POST, "/games", body = Some(json("""{"playerName":"Ana"}""")))
    yield
      assertEquals(r._1, Status.Created)
      assertEquals(
        r._2,
        json(
          """{"gameId":"00000000-0000-0001-0000-000000000001","joinCode":"AAAAAD",
            |"playerId":"00000000-0000-0002-0000-000000000002","playerToken":"token-4"}""".stripMargin
        ),
      )

  test("POST /games/join joins by code: 200"):
    for
      p <- lobby
      r <- p.app.call(
        Method.POST,
        "/games/join",
        body = Some(json(s"""{"joinCode":"${p.code.toLowerCase}","playerName":"Cid"}""")),
      )
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(str(r._2, "gameId"), p.gameId)

  test("POST /games/{id}/start starts the game and returns the view"):
    for
      p <- lobby
      r <- p.app.call(Method.POST, s"/games/${p.gameId}/start", Some(p.ana._2))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(str(r._2, "status"), "IN_PROGRESS")

  test("GET /games/{id} returns the view and never a token"):
    for
      p <- lobby
      r <- p.app.call(Method.GET, s"/games/${p.gameId}", Some(p.bea._2))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(str(r._2, "status"), "LOBBY")
      assert(!r._2.noSpaces.contains("token"), r._2.noSpaces)

  test("started 2-player game view matches the expected JSON"):
    for
      p <- started
      r <- p.app.call(Method.GET, s"/games/${p.gameId}", Some(p.bea._2))
    yield
      val sheet = (id: String) =>
        s"""{"playerId":"$id","boxes":{},"extraYams":null,"upperTotal":0,"bonus":0,"lowerTotal":0,"total":0}"""
      assertEquals(
        r._2,
        json(
          s"""{"id":"00000000-0000-0001-0000-000000000001","joinCode":"AAAAAD","status":"IN_PROGRESS",
             |"hostId":"00000000-0000-0002-0000-000000000002",
             |"players":[{"id":"00000000-0000-0002-0000-000000000002","name":"Ana"},
             |{"id":"00000000-0000-0002-0000-000000000005","name":"Bea"}],
             |"currentPlayerId":"00000000-0000-0002-0000-000000000002",
             |"sheets":[${sheet("00000000-0000-0002-0000-000000000002")},${sheet(
              "00000000-0000-0002-0000-000000000005"
            )}],
             |"lastAction":null}""".stripMargin
        ),
      )

  test("POST scores enters points, passes the turn and reports lastAction"):
    for
      p <- started
      r <- score(p, p.bea._2, p.ana._1, "THREE_OF_A_KIND", Json.fromInt(15))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(str(r._2, "currentPlayerId"), p.bea._1)
      assertEquals(
        r._2.hcursor.downField("sheets").downN(0).downField("boxes").as[Json],
        Right(json("""{"THREE_OF_A_KIND":15}""")),
      )
      assertEquals(
        r._2.hcursor.downField("lastAction").as[Json],
        Right(
          json(
            s"""{"type":"SCORED","playerId":"${p.ana._1}","enteredBy":"${p.bea._1}",
               |"category":"THREE_OF_A_KIND","points":15}""".stripMargin
          )
        ),
      )

  test("POST extra-yams records the extra Yams"):
    for
      p <- started
      _ <- score(p, p.ana._2, p.ana._1, "YAMS", Json.fromInt(50))
      _ <- score(p, p.bea._2, p.bea._1, "CHANCE", Json.fromInt(20))
      r <- p.app.call(
        Method.POST,
        s"/games/${p.gameId}/extra-yams",
        Some(p.ana._2),
        Some(json(s"""{"playerId":"${p.ana._1}","crossOut":"ONES"}""")),
      )
    yield
      assertEquals(r._1, Status.Ok)
      val sheet = r._2.hcursor.downField("sheets").downN(0)
      assertEquals(sheet.downField("extraYams").as[Json], Right(json("""{"crossOut":"ONES"}""")))
      assertEquals(sheet.downField("lowerTotal").as[Int], Right(100))
      assertEquals(r._2.hcursor.downField("lastAction").downField("type").as[String], Right("EXTRA_YAMS"))

  private def undo(p: Players, by: String, lastPlayer: String) =
    p.app.call(
      Method.POST,
      s"/games/${p.gameId}/undo",
      Some(by),
      Some(json(s"""{"playerId":"$lastPlayer"}""")),
    )

  test("POST undo reverts the last action"):
    for
      p <- started
      _ <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromInt(20))
      r <- undo(p, p.bea._2, p.ana._1)
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(str(r._2, "currentPlayerId"), p.ana._1)
      assertEquals(r._2.hcursor.downField("lastAction").as[Json], Right(Json.Null))

  test("POST undo can be repeated until no move is left"):
    for
      p     <- started
      _     <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromInt(20))
      _     <- score(p, p.bea._2, p.bea._1, "CHANCE", Json.fromInt(10))
      one   <- undo(p, p.ana._2, p.bea._1)
      two   <- undo(p, p.ana._2, p.ana._1)
      three <- undo(p, p.ana._2, p.ana._1)
    yield
      assertEquals(one._2.hcursor.downField("lastAction").downField("playerId").as[String], Right(p.ana._1))
      assertEquals(two._1, Status.Ok)
      assertEquals(code(three), (Status.Conflict, "NOTHING_TO_UNDO"))

  // One test per row of the status table.

  test("INVALID_REQUEST 400: malformed JSON, unknown category, non-integer points, missing field"):
    for
      p       <- started
      bad     <- p.app.raw("/games", None, "{not json")
      unknown <- score(p, p.ana._2, p.ana._1, "NOPE", Json.fromInt(1))
      decimal <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromDoubleOrNull(3.5))
      missing <- p.app.call(Method.POST, "/games", body = Some(json("{}")))
      badId   <- p.app.call(
        Method.POST,
        s"/games/${p.gameId}/scores",
        Some(p.ana._2),
        Some(json("""{"playerId":"x","category":"CHANCE","points":1}""")),
      )
    yield
      List(bad, unknown, decimal, missing, badId).foreach(r =>
        assertEquals(code(r), (Status.BadRequest, "INVALID_REQUEST"))
      )
      assertEquals(decimal._2.hcursor.downField("details").get[String]("field"), Right("points"))
      assertEquals(badId._2.hcursor.downField("details").get[String]("field"), Right("playerId"))

  test("INVALID_PLAYER_NAME and INVALID_JOIN_CODE 400"):
    for
      p    <- lobby
      name <- p.app.call(Method.POST, "/games", body = Some(json("""{"playerName":"  "}""")))
      jc   <-
        p.app.call(Method.POST, "/games/join", body = Some(json("""{"joinCode":"x","playerName":"Cid"}""")))
    yield
      assertEquals(code(name), (Status.BadRequest, "INVALID_PLAYER_NAME"))
      assertEquals(code(jc), (Status.BadRequest, "INVALID_JOIN_CODE"))

  test("UNAUTHORIZED 401: missing and unknown token"):
    for
      p       <- lobby
      missing <- p.app.call(Method.GET, s"/games/${p.gameId}")
      unknown <- p.app.call(Method.GET, s"/games/${p.gameId}", Some("nope"))
    yield
      assertEquals(code(missing), (Status.Unauthorized, "UNAUTHORIZED"))
      assertEquals(code(unknown), (Status.Unauthorized, "UNAUTHORIZED"))

  test("UNKNOWN_PLAYER 401"):
    val r = ErrorMapping.toResponse(AppError.Domain(DomainError.UnknownPlayer))
    assertEquals(r.status, Status.Unauthorized)

  test("STALE_PLAYERS 409: scoring for someone who is not in the game"):
    for
      p <- started
      r <- score(p, p.ana._2, "00000000-0000-0000-0000-000000000000", "CHANCE", Json.fromInt(1))
    yield assertEquals(code(r), (Status.Conflict, "STALE_PLAYERS"))

  test("NOT_HOST 403"):
    for
      p <- lobby
      r <- p.app.call(Method.POST, s"/games/${p.gameId}/start", Some(p.bea._2))
    yield assertEquals(code(r), (Status.Forbidden, "NOT_HOST"))

  test("UNKNOWN_GAME 404: unknown game, invalid UUID, unknown join code"):
    for
      p       <- lobby
      unknown <- p.app.call(Method.GET, "/games/00000000-0000-0000-0000-000000000000", Some(p.ana._2))
      invalid <- p.app.call(Method.GET, "/games/not-a-uuid", Some(p.ana._2))
      joined  <- p.app.call(
        Method.POST,
        "/games/join",
        body = Some(json("""{"joinCode":"ZZZZZZ","playerName":"Cid"}""")),
      )
    yield List(unknown, invalid, joined).foreach(r =>
      assertEquals(code(r), (Status.NotFound, "UNKNOWN_GAME"))
    )

  test("STALE_TURN 409"):
    for
      p <- started
      r <- score(p, p.ana._2, p.bea._1, "CHANCE", Json.fromInt(20))
    yield
      assertEquals(code(r), (Status.Conflict, "STALE_TURN"))
      assertEquals(r._2.hcursor.get[Json]("details"), Right(json("{}")))

  test("CATEGORY_ALREADY_FILLED 409 carries the category"):
    for
      p <- started
      _ <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromInt(20))
      _ <- score(p, p.bea._2, p.bea._1, "CHANCE", Json.fromInt(20))
      r <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromInt(21))
    yield
      assertEquals(code(r), (Status.Conflict, "CATEGORY_ALREADY_FILLED"))
      assertEquals(r._2.hcursor.get[Json]("details"), Right(json("""{"category":"CHANCE"}""")))

  test("GAME_NOT_STARTED 409"):
    for
      p <- lobby
      r <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromInt(20))
    yield assertEquals(code(r), (Status.Conflict, "GAME_NOT_STARTED"))

  test("GAME_ALREADY_STARTED 409"):
    for
      p <- started
      r <- p.app.call(Method.POST, s"/games/${p.gameId}/start", Some(p.ana._2))
    yield assertEquals(code(r), (Status.Conflict, "GAME_ALREADY_STARTED"))

  test("GAME_FINISHED 409"):
    for
      app <- makeApp
      c   <- app.call(Method.POST, "/games", body = Some(json("""{"playerName":"Ana"}""")))
      (id, pid, tok) = (str(c._2, "gameId"), str(c._2, "playerId"), str(c._2, "playerToken"))
      p              = Players(app, id, "", (pid, tok), (pid, tok))
      _ <- app.call(Method.POST, s"/games/$id/start", Some(tok))
      _ <- Category.values.toList.traverse_(cat => score(p, tok, pid, catName(cat), Json.fromInt(0)))
      r <- score(p, tok, pid, "CHANCE", Json.fromInt(0))
    yield assertEquals(code(r), (Status.Conflict, "GAME_FINISHED"))

  private def catName(c: Category): String = yams.server.json.Codecs.categoryName(c)

  test("GAME_FULL and NAME_TAKEN 409"):
    for
      p     <- lobby
      taken <- p.app.call(
        Method.POST,
        "/games/join",
        body = Some(json(s"""{"joinCode":"${p.code}","playerName":"ana"}""")),
      )
      _ <- (1 to 18).toList.traverse_(i =>
        p.app.call(
          Method.POST,
          "/games/join",
          body = Some(json(s"""{"joinCode":"${p.code}","playerName":"P$i"}""")),
        )
      )
      full <- p.app.call(
        Method.POST,
        "/games/join",
        body = Some(json(s"""{"joinCode":"${p.code}","playerName":"Late"}""")),
      )
    yield
      assertEquals(code(taken), (Status.Conflict, "NAME_TAKEN"))
      assertEquals(code(full), (Status.Conflict, "GAME_FULL"))

  test("NOTHING_TO_UNDO 409"):
    for
      p <- started
      r <- undo(p, p.ana._2, p.ana._1)
    yield assertEquals(code(r), (Status.Conflict, "NOTHING_TO_UNDO"))

  test("STALE_TURN 409 when undo names a player other than the last action's"):
    for
      p     <- started
      _     <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromInt(20))
      _     <- score(p, p.bea._2, p.bea._1, "CHANCE", Json.fromInt(10))
      stale <- undo(p, p.ana._2, p.ana._1)
      view  <- p.app.call(Method.GET, s"/games/${p.gameId}", Some(p.ana._2))
    yield
      assertEquals(code(stale), (Status.Conflict, "STALE_TURN"))
      assertEquals(view._2.hcursor.downField("lastAction").downField("playerId").as[String], Right(p.bea._1))

  test("INVALID_REQUEST 400 when undo has no body or no playerId"):
    for
      p       <- started
      _       <- score(p, p.ana._2, p.ana._1, "CHANCE", Json.fromInt(20))
      missing <- p.app.call(Method.POST, s"/games/${p.gameId}/undo", Some(p.ana._2))
      noField <- p.app.call(Method.POST, s"/games/${p.gameId}/undo", Some(p.ana._2), Some(json("{}")))
    yield
      assertEquals(code(missing), (Status.BadRequest, "INVALID_REQUEST"))
      assertEquals(code(noField), (Status.BadRequest, "INVALID_REQUEST"))

  /** Both players fill every box: Ana with the highest allowed score, Bea with zeros. */
  private def finishedGame: IO[Players] =
    started.flatTap(p =>
      Category.values.toList.traverse_(cat =>
        score(p, p.ana._2, p.ana._1, catName(cat), Json.fromInt(Points.allowed(cat).max)) *>
          score(p, p.bea._2, p.bea._1, catName(cat), Json.fromInt(0))
      )
    )

  /** The raw response of `GET /games/{id}/result`, with an optional `Accept` header. */
  private def resultResponse(p: Players, accept: Option[String]): IO[(Status, Option[String], String)] =
    val base = Request[IO](Method.GET, Uri.unsafeFromString(s"$Base/games/${p.gameId}/result"))
      .putHeaders(Header.Raw(ci"X-Player-Token", p.bea._2))
    val req = accept.fold(base)(a => base.putHeaders(Header.Raw(ci"Accept", a)))
    p.app.raw(req).flatMap(res =>
      res.bodyText.compile.string.map(s =>
        (res.status, res.headers.get(ci"Content-Type").map(_.head.value), s)
      )
    )

  test("GET result is JSON by default: standings and sheets"):
    for
      p <- finishedGame
      r <- resultResponse(p, None)
    yield
      assertEquals(r._1, Status.Ok)
      assert(r._2.exists(_.startsWith("application/json")), r._2.toString)
      val body = parse(r._3).getOrElse(fail(r._3))
      assertEquals(
        body.hcursor.downField("standings").as[Json],
        Right(
          json(
            s"""[{"place":1,"playerId":"${p.ana._1}","name":"Ana","total":375},
               |{"place":2,"playerId":"${p.bea._1}","name":"Bea","total":0}]""".stripMargin
          )
        ),
      )
      assertEquals(
        body.hcursor.downField("sheets").downN(0).downField("total").as[Int],
        Right(375),
      )
      assertEquals(body.hcursor.downField("sheets").as[List[Json]].map(_.size), Right(2))

  test("GET result with Accept text/plain is the printable table"):
    for
      p <- finishedGame
      r <- resultResponse(p, Some("text/plain"))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(r._2, Some("text/plain; charset=UTF-8"))
      assert(r._3.startsWith(s"YAMS - FINAL RESULT\nGame ${p.code}\n"), r._3)
      assert(r._3.contains("Total  "), r._3)

  test("GET result with any other Accept is JSON"):
    for
      p <- finishedGame
      r <- resultResponse(p, Some("application/json"))
    yield assert(r._2.exists(_.startsWith("application/json")), r._2.toString)

  test("GAME_NOT_FINISHED 409 when the result is requested too early"):
    for
      p <- started
      r <- p.app.call(Method.GET, s"/games/${p.gameId}/result", Some(p.ana._2))
    yield assertEquals(code(r), (Status.Conflict, "GAME_NOT_FINISHED"))

  test("GAME_NOT_FINISHED maps to 409"):
    val r = ErrorMapping.toResponse(AppError.Domain(DomainError.GameNotFinished))
    assertEquals(r.status, Status.Conflict)
    r.as[Json].map(b => assertEquals(str(b, "code"), "GAME_NOT_FINISHED"))

  test("INVALID_POINTS 422 carries category and value"):
    for
      p <- started
      r <- score(p, p.ana._2, p.ana._1, "FULL_HOUSE", Json.fromInt(7))
    yield
      assertEquals(code(r), (Status.UnprocessableContent, "INVALID_POINTS"))
      assertEquals(r._2.hcursor.get[Json]("details"), Right(json("""{"category":"FULL_HOUSE","value":7}""")))

  test("EXTRA_YAMS_NOT_ALLOWED 422"):
    for
      p <- started
      r <- p.app.call(
        Method.POST,
        s"/games/${p.gameId}/extra-yams",
        Some(p.ana._2),
        Some(json(s"""{"playerId":"${p.ana._1}","crossOut":"ONES"}""")),
      )
    yield assertEquals(code(r), (Status.UnprocessableContent, "EXTRA_YAMS_NOT_ALLOWED"))
  test("POST /games/{id}/cancel by the host cancels a lobby: CANCELLED view, still readable"):
    for
      p <- lobby
      r <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel", Some(p.ana._2))
      v <- p.app.call(Method.GET, s"/games/${p.gameId}", Some(p.bea._2))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(str(r._2, "status"), "CANCELLED")
      assertEquals(r._2.hcursor.downField("players").values.map(_.size), Some(2))
      assertEquals(str(v._2, "status"), "CANCELLED")

  test("POST /games/{id}/cancel by the host cancels a game in progress"):
    for
      p <- started
      r <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel", Some(p.ana._2))
    yield
      assertEquals(r._1, Status.Ok)
      assertEquals(str(r._2, "status"), "CANCELLED")
      assertEquals(r._2.hcursor.get[Option[String]]("currentPlayerId"), Right(None))

  test("cancel by a guest is NOT_HOST 403"):
    for
      p <- started
      r <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel", Some(p.bea._2))
    yield assertEquals(code(r), (Status.Forbidden, "NOT_HOST"))

  test("cancel without a token is UNAUTHORIZED 401; for an unknown game it is UNKNOWN_GAME 404"):
    for
      p       <- lobby
      missing <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel")
      unknown <- p.app.call(
        Method.POST,
        "/games/00000000-0000-0000-0000-000000000000/cancel",
        Some(p.ana._2),
      )
    yield
      assertEquals(code(missing), (Status.Unauthorized, "UNAUTHORIZED"))
      assertEquals(code(unknown), (Status.NotFound, "UNKNOWN_GAME"))

  test("GAME_CANCELLED 409 for every command on a cancelled game"):
    for
      p     <- started
      _     <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel", Some(p.ana._2))
      again <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel", Some(p.ana._2))
      start <- p.app.call(Method.POST, s"/games/${p.gameId}/start", Some(p.ana._2))
      join  <- p.app.call(
        Method.POST,
        "/games/join",
        body = Some(json(s"""{"joinCode":"${p.code}","playerName":"Cid"}""")),
      )
      scored <- score(p, p.ana._2, p.ana._1, "ONES", Json.fromInt(3))
      extra  <- p.app.call(
        Method.POST,
        s"/games/${p.gameId}/extra-yams",
        Some(p.ana._2),
        Some(json(s"""{"playerId":"${p.ana._1}","crossOut":"ONES"}""")),
      )
      undo <- p.app.call(
        Method.POST,
        s"/games/${p.gameId}/undo",
        Some(p.ana._2),
        Some(json(s"""{"playerId":"${p.ana._1}"}""")),
      )
      result <- p.app.call(Method.GET, s"/games/${p.gameId}/result", Some(p.ana._2))
    yield List(again, start, join, scored, extra, undo, result).foreach: r =>
      assertEquals(code(r), (Status.Conflict, "GAME_CANCELLED"))

  test("cancel on a finished game is GAME_FINISHED 409"):
    for
      p <- started
      _ <- Category.values.toList.traverse_(c =>
        List(p.ana, p.bea).traverse_(who =>
          score(p, p.ana._2, who._1, yams.server.json.Codecs.categoryName(c), Json.fromInt(0))
        )
      )
      r <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel", Some(p.ana._2))
    yield assertEquals(code(r), (Status.Conflict, "GAME_FINISHED"))

  test("GAME_CANCELLED maps to 409"):
    val r = ErrorMapping.toResponse(AppError.Domain(DomainError.GameCancelled))
    assertEquals(r.status, Status.Conflict)
    r.as[Json].map(b => assertEquals(str(b, "code"), "GAME_CANCELLED"))
end GameRoutesSuite
