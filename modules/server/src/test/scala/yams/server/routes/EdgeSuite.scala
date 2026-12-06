package yams.server.routes

import yams.core.*
import yams.server.*

import cats.effect.Clock
import cats.effect.IO
import cats.syntax.all.*
import io.circe.Json
import io.circe.parser.parse
import org.http4s.*
import org.http4s.implicits.*
import org.http4s.server.websocket.WebSocketBuilder2

import java.time.Instant
import munit.CatsEffectSuite
import scala.concurrent.duration.FiniteDuration

/** The edge every request goes through, exercised on the same combined app `Main` serves. */
class EdgeSuite extends CatsEffectSuite:

  private val failure = RuntimeException("secret detail")

  // Every call fails with a message that must never reach the client.
  private val broken: GameRepository = new GameRepository:
    private val boom                                                               = IO.raiseError(failure)
    def insert(g: StoredGame): IO[Unit]                                            = boom
    def get(id: GameId): IO[Option[StoredGame]]                                    = boom
    def idFor(code: JoinCode): IO[Option[GameId]]                                  = boom
    def modify[A](id: GameId)(f: StoredGame => IO[(StoredGame, A)]): IO[Option[A]] = boom
    def evictIdle(now: Instant, maxIdle: FiniteDuration): IO[List[GameId]]         = boom

  /** The combined app over `repo`, the logger it writes to, and a way to run one request. */
  private def app(repo: IO[GameRepository]): IO[(CapturingLogger, Request[IO] => IO[(Status, String)])] =
    for
      capture <- CapturingLogger.make
      r       <- repo
      hub     <- GameHub.make
      ids     <- TestIdSource.make
      ws      <- WebSocketBuilder2[IO]
      service = GameService(r, hub, ids, Clock[IO])(using capture)
      http    = Edge(GameRoutes(service) <+> LiveRoutes(service, ws))(using capture)
    yield (capture, req => http.run(req).flatMap(res => res.bodyText.compile.string.map((res.status, _))))

  private def json(text: String): Json = parse(text).getOrElse(fail(s"not JSON: $text"))

  test("a failure in the live route is logged once and becomes a generic 500"):
    for
      (capture, run) <- app(IO.pure(broken))
      res            <- run(
        Request[IO](Method.GET, uri"/api/v1/games/00000000-0000-0001-0000-000000000001/live?token=t")
      )
      logged <- capture.logged
    yield
      assertEquals(res._1, Status.InternalServerError)
      assertEquals(json(res._2), json("""{"code":"INTERNAL_ERROR","details":{}}"""))
      assert(!res._2.contains("secret detail"), res._2)
      assertEquals(logged.map(e => (e.level, e.throwable)), Vector(("error", Some(failure))))

  test("a failure in a REST route is logged once and becomes a generic 500"):
    for
      (capture, run) <- app(IO.pure(broken))
      res            <- run(
        Request[IO](Method.GET, uri"/api/v1/games/00000000-0000-0001-0000-000000000001")
          .putHeaders(Header.Raw(org.typelevel.ci.CIString("X-Player-Token"), "t"))
      )
      logged <- capture.logged
    yield
      assertEquals(res._1, Status.InternalServerError)
      assertEquals(json(res._2), json("""{"code":"INTERNAL_ERROR","details":{}}"""))
      assert(!res._2.contains("secret detail"), res._2)
      assertEquals(logged.map(e => (e.level, e.throwable)), Vector(("error", Some(failure))))

  test("an unmatched path is 404 NOT_FOUND with the standard error body"):
    for
      (_, run)  <- app(InMemoryGameRepository.make)
      missing   <- run(Request[IO](Method.GET, uri"/nope"))
      wrongVerb <- run(Request[IO](Method.DELETE, uri"/api/v1/games"))
    yield
      assertEquals(missing._1, Status.NotFound)
      assertEquals(json(missing._2), json("""{"code":"NOT_FOUND","details":{}}"""))
      assertEquals(wrongVerb._1, Status.NotFound)
      assertEquals(json(wrongVerb._2), json("""{"code":"NOT_FOUND","details":{}}"""))

  test("a body over the limit is 413 PAYLOAD_TOO_LARGE and nothing is logged"):
    val name = "a" * (Edge.MaxBodyBytes.toInt + 1)
    for
      (capture, run) <- app(InMemoryGameRepository.make)
      res    <- run(Request[IO](Method.POST, uri"/api/v1/games").withEntity(s"""{"playerName":"$name"}"""))
      logged <- capture.logged
    yield
      assertEquals(res._1, Status.PayloadTooLarge)
      assertEquals(
        json(res._2),
        json(s"""{"code":"PAYLOAD_TOO_LARGE","details":{"maxBytes":${Edge.MaxBodyBytes}}}"""),
      )
      assertEquals(logged, Vector.empty)

  test("a body within the limit is read as usual"):
    for
      (_, run) <- app(InMemoryGameRepository.make)
      res      <- run(Request[IO](Method.POST, uri"/api/v1/games").withEntity("""{"playerName":"Ana"}"""))
    yield assertEquals(res._1, Status.Created)
end EdgeSuite
