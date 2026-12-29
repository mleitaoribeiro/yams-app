package yams.server.routes

import yams.core.*
import yams.server.*

import cats.effect.Clock
import cats.effect.IO
import cats.effect.Ref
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
import scala.concurrent.duration.*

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
    case g: Game.InProgress => g.play.board.sheets.values.count(_.boxes.nonEmpty) >= filled
    case _: Game.Lobby      => false
    case _: Game.Finished   => false
    case _: Game.Cancelled  => false

  private def isFinished(game: Game): Boolean = game match
    case _: Game.Finished                                       => true
    case _: Game.Lobby | _: Game.InProgress | _: Game.Cancelled => false

  private def isCancelled(game: Game): Boolean = game match
    case _: Game.Cancelled                                     => true
    case _: Game.Lobby | _: Game.InProgress | _: Game.Finished => false

  test("late subscriber receives current snapshot first"):
    for
      svc        <- makeService
      (ana, bea) <- startedGame(svc)
      _          <- ok(svc.score(ana.gameId, ana.token, ana.playerId, Category.Ones, 3))
      live       <- ok(svc.live(ana.gameId, bea.token))
      first      <- live.take(1).compile.toList
    yield assertEquals(first.map(isInProgressWith(_, 1)), List(true))

  test("two subscribers both receive the same snapshot after a score"):
    TestControl.executeEmbed:
      for
        svc        <- makeService
        (ana, bea) <- startedGame(svc)
        liveA      <- ok(svc.live(ana.gameId, ana.token))
        liveB      <- ok(svc.live(ana.gameId, bea.token))
        readA      <- liveA.filter(isInProgressWith(_, 1)).take(1).compile.toList.start
        readB      <- liveB.filter(isInProgressWith(_, 1)).take(1).compile.toList.start
        scored     <- ok(svc.score(ana.gameId, ana.token, ana.playerId, Category.Ones, 3))
        a          <- readA.joinWithNever
        b          <- readB.joinWithNever
      yield
        assertEquals(a, List(scored))
        assertEquals(b, List(scored))

  test("two subscribers converge on the final state under concurrent writes"):
    TestControl.executeEmbed:
      for
        svc        <- makeService
        (ana, bea) <- startedGame(svc)
        seenA      <- Ref[IO].of(Option.empty[Game])
        seenB      <- Ref[IO].of(Option.empty[Game])
        liveA      <- ok(svc.live(ana.gameId, ana.token))
        liveB      <- ok(svc.live(ana.gameId, bea.token))
        _          <- liveA.evalMap(g => seenA.set(Some(g))).compile.drain.start
        _          <- liveB.evalMap(g => seenB.set(Some(g))).compile.drain.start
        // Both phones enter every turn at once: exactly one wins, the other is told the turn moved on.
        outcomes <- Category.values.toList.flatTraverse(c =>
          List(ana.playerId, bea.playerId).flatTraverse(forPlayer =>
            List(ana.token, bea.token).parTraverse(t => svc.score(ana.gameId, t, forPlayer, c, 0))
          )
        )
        _    <- IO.sleep(1.second) // lets both subscribers drain under the virtual clock
        last <- ok(svc.view(ana.gameId, ana.token))
        a    <- seenA.get
        b    <- seenB.get
      yield
        assertEquals(outcomes.count(_.isRight), 2 * Category.values.length)
        // The loser of the very last turn finds the game already finished.
        assertEquals(
          outcomes.collect { case Left(e) => e }.groupMapReduce(identity)(_ => 1)(_ + _),
          Map[AppError, Int](
            AppError.Domain(DomainError.StaleTurn)    -> (2 * Category.values.length - 1),
            AppError.Domain(DomainError.GameFinished) -> 1,
          ),
        )
        assert(isFinished(last), last.toString)
        assertEquals(a, Some(last))
        assertEquals(b, Some(last))

  test("a live subscriber receives the cancelled snapshot when the host cancels"):
    TestControl.executeEmbed:
      for
        svc        <- makeService
        (ana, bea) <- startedGame(svc)
        live       <- ok(svc.live(ana.gameId, bea.token))
        read       <- live.filter(isCancelled).take(1).compile.toList.start
        done       <- ok(svc.cancel(ana.gameId, ana.token))
        seen       <- read.joinWithNever
      yield
        assert(isCancelled(done), done.toString)
        assertEquals(seen, List(done))

  test("a guest cannot cancel and subscribers see nothing"):
    for
      svc        <- makeService
      (ana, bea) <- startedGame(svc)
      refused    <- svc.cancel(ana.gameId, bea.token)
      game       <- ok(svc.view(ana.gameId, ana.token))
    yield
      assertEquals(refused.void, Left(AppError.Domain(DomainError.NotHost)))
      assert(!isCancelled(game), game.toString)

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
