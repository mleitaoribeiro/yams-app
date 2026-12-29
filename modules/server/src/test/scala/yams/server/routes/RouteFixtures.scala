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

/** A game served in memory, and the requests the route suites send to it. */
trait RouteFixtures:
  this: CatsEffectSuite =>

  protected given Logger[IO] = Slf4jLogger.getLogger[IO]

  protected val Base = "/api/v1"

  protected val makeService: IO[GameService] =
    (InMemoryGameRepository.make, GameHub.make, TestIdSource.make).mapN((repo, hub, ids) =>
      GameService(repo, hub, ids, Clock[IO])
    )

  protected val makeApp: IO[Http4sApp] = makeService.map(svc => App(Edge(GameRoutes(svc))))

  /** A route table under test: `call` runs a request in memory and returns status and JSON body. */
  final protected class App(app: HttpApp[IO]):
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
  protected type Http4sApp = App

  protected def json(s: String): Json = parse(s).getOrElse(fail(s"bad json literal: $s"))

  protected def str(j: Json, field: String): String =
    j.hcursor.get[String](field).getOrElse(fail(s"no $field in $j"))

  protected case class Players(
      app: App,
      gameId: String,
      code: String,
      ana: (String, String),
      bea: (String, String),
  )

  /** Ana creates a game, Bea joins; nobody has started it yet. Tuples are (playerId, token). */
  protected def lobby: IO[Players] =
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

  protected def started: IO[Players] =
    lobby.flatTap(p => p.app.call(Method.POST, s"/games/${p.gameId}/start", Some(p.ana._2)))

  protected def score(p: Players, by: String, forPlayer: String, category: String, points: Json) =
    p.app.call(
      Method.POST,
      s"/games/${p.gameId}/scores",
      Some(by),
      Some(json(s"""{"playerId":"$forPlayer","category":"$category","points":${points.noSpaces}}""")),
    )

  protected def code(r: (Status, Json)): (Status, String) = (r._1, str(r._2, "code"))

  protected def catName(c: Category): String = yams.server.json.Codecs.categoryName(c)
end RouteFixtures
