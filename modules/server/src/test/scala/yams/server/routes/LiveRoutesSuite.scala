package yams.server.routes

import yams.core.*
import yams.server.*

import cats.effect.Clock
import cats.effect.IO
import cats.effect.testkit.TestControl
import cats.syntax.all.*
import io.circe.Json
import io.circe.parser.parse
import org.http4s.*
import org.http4s.implicits.*
import org.http4s.server.websocket.WebSocketBuilder2

import munit.CatsEffectSuite
import org.typelevel.log4cats.Logger
import org.typelevel.log4cats.slf4j.Slf4jLogger

class LiveRoutesSuite extends CatsEffectSuite:

  private given Logger[IO] = Slf4jLogger.getLogger[IO]

  private val makeService: IO[GameService] =
    (InMemoryGameRepository.make, GameHub.make, TestIdSource.make).mapN((repo, hub, ids) =>
      GameService(repo, hub, ids, Clock[IO])
    )

  private def ok[A](io: IO[Either[AppError, A]]): IO[A] =
    io.flatMap(_.fold(e => IO(fail(s"unexpected: $e")), IO.pure))

  /** A started two-player game: host Ana, guest Bea. */
  private def startedGame(svc: GameService): IO[(Joined, Joined)] =
    for
      ana <- ok(svc.create("Ana"))
      bea <- ok(svc.join(ana.joinCode.value, "Bea"))
      _   <- ok(svc.start(ana.gameId, ana.token))
    yield (ana, bea)

  private def isInProgressWith(game: Game, filled: Int): Boolean = game match
    case g: Game.InProgress => g.sheets.values.count(_.boxes.nonEmpty) >= filled
    case _: Game.Lobby      => false
    case _: Game.Finished   => false

  test("late subscriber receives current snapshot first"):
    for
      svc        <- makeService
      (ana, bea) <- startedGame(svc)
      _          <- ok(svc.score(ana.gameId, ana.token, ana.playerId, Category.Ones, 3))
      live       <- ok(svc.live(ana.gameId, bea.token))
      first      <- live.take(1).compile.toList
    yield assertEquals(first.map(isInProgressWith(_, 1)), List(true))

  test("two subscribers both receive the snapshot after a score"):
    TestControl.executeEmbed:
      for
        svc        <- makeService
        (ana, bea) <- startedGame(svc)
        liveA      <- ok(svc.live(ana.gameId, ana.token))
        liveB      <- ok(svc.live(ana.gameId, bea.token))
        readA      <- liveA.filter(isInProgressWith(_, 1)).take(1).compile.toList.start
        readB      <- liveB.filter(isInProgressWith(_, 1)).take(1).compile.toList.start
        _          <- ok(svc.score(ana.gameId, ana.token, ana.playerId, Category.Ones, 3))
        a          <- readA.joinWithNever
        b          <- readB.joinWithNever
      yield
        assertEquals(a.size, 1)
        assertEquals(b.size, 1)

  test("a subscriber that never reads does not block scoring"):
    TestControl.executeEmbed:
      for
        svc        <- makeService
        (ana, bea) <- startedGame(svc)
        live       <- ok(svc.live(ana.gameId, ana.token))
        _          <- live.evalMap(_ => IO.never[Unit]).compile.drain.start
        _          <- (0 until 20).toList.traverse_ { i =>
          val who = if i % 2 == 0 then ana.playerId else bea.playerId
          ok(svc.score(ana.gameId, ana.token, who, Category.values(i / 2), 0))
        }
        game <- ok(svc.view(ana.gameId, ana.token))
      yield assertEquals(game.currentPlayer.map(_.id), Some(ana.playerId))

  private def get(svc: GameService, path: String): IO[(Status, Json)] =
    WebSocketBuilder2[IO].flatMap: ws =>
      LiveRoutes(svc, ws).orNotFound
        .run(Request[IO](Method.GET, Uri.unsafeFromString(path)))
        .flatMap(res => res.bodyText.compile.string.map(s => (res.status, parse(s).getOrElse(Json.Null))))

  private def code(body: Json): Option[String] = body.hcursor.get[String]("code").toOption

  test("unknown or malformed game id is 404 UNKNOWN_GAME"):
    for
      svc       <- makeService
      malformed <- get(svc, "/api/v1/games/not-a-uuid/live?token=x")
      unknown   <- get(svc, "/api/v1/games/00000000-0000-0000-0000-000000000000/live?token=x")
    yield
      assertEquals(malformed._1, Status.NotFound)
      assertEquals(code(malformed._2), Some("UNKNOWN_GAME"))
      assertEquals(unknown._1, Status.NotFound)
      assertEquals(code(unknown._2), Some("UNKNOWN_GAME"))

  test("missing or wrong token is 401 UNAUTHORIZED"):
    for
      svc <- makeService
      ana <- ok(svc.create("Ana"))
      path = s"/api/v1/games/${ana.gameId.value}/live"
      missing <- get(svc, path)
      wrong   <- get(svc, s"$path?token=nope")
    yield
      assertEquals(missing._1, Status.Unauthorized)
      assertEquals(code(missing._2), Some("UNAUTHORIZED"))
      assertEquals(wrong._1, Status.Unauthorized)
      assertEquals(code(wrong._2), Some("UNAUTHORIZED"))

  test("a member gets a WebSocket response"):
    for
      svc <- makeService
      ana <- ok(svc.create("Ana"))
      ws  <- WebSocketBuilder2[IO]
      res <- LiveRoutes(svc, ws).orNotFound.run(
        Request[IO](
          Method.GET,
          Uri.unsafeFromString(s"/api/v1/games/${ana.gameId.value}/live?token=${ana.token.value}"),
        )
      )
    // Without a server backend the builder answers 501 (it attaches the socket to the response); a refusal would be 401/404.
    yield assertEquals(res.status, Status.NotImplemented)
end LiveRoutesSuite
