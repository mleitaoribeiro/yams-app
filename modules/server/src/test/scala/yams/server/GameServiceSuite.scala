package yams.server

import yams.core.*

import cats.effect.Clock
import cats.effect.IO
import cats.effect.Ref
import cats.effect.testkit.TestControl
import cats.syntax.all.*

import java.time.Instant
import munit.CatsEffectSuite
import org.typelevel.log4cats.Logger
import org.typelevel.log4cats.slf4j.Slf4jLogger
import scala.concurrent.duration.*

class GameServiceSuite extends CatsEffectSuite:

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

  test("create, join and start: everyone sees the started game with the host to play"):
    for
      svc        <- makeService
      (ana, bea) <- startedGame(svc)
      game       <- ok(svc.view(ana.gameId, bea.token))
    yield
      assertEquals(bea.gameId, ana.gameId)
      assertEquals(game.players.map(_.name.value), Vector("Ana", "Bea"))
      assertEquals(game.currentPlayer.map(_.id), Some(ana.playerId))

  test("join code is accepted in lower case"):
    for
      svc <- makeService
      ana <- ok(svc.create("Ana"))
      bea <- svc.join(ana.joinCode.value.toLowerCase, "Bea")
    yield assertEquals(bea.map(_.gameId), Right(ana.gameId))

  test("wrong token is Unauthorized"):
    for
      svc  <- makeService
      ana  <- ok(svc.create("Ana"))
      view <- svc.view(ana.gameId, PlayerToken("not-a-token"))
      act  <- svc.start(ana.gameId, PlayerToken("not-a-token"))
    yield
      assertEquals(view, Left(AppError.Unauthorized))
      assertEquals(act, Left(AppError.Unauthorized))

  test("a token from another game is Unauthorized"):
    for
      svc   <- makeService
      ana   <- ok(svc.create("Ana"))
      other <- ok(svc.create("Bea"))
      view  <- svc.view(ana.gameId, other.token)
    yield assertEquals(view, Left(AppError.Unauthorized))

  test("unknown join code is UnknownGame"):
    for
      svc    <- makeService
      _      <- ok(svc.create("Ana"))
      joined <- svc.join("ZZZZZZ", "Bea")
    yield assertEquals(joined, Left(AppError.UnknownGame))

  test("malformed join code and name are domain errors"):
    for
      svc     <- makeService
      ana     <- ok(svc.create("Ana"))
      badCode <- svc.join("nope", "Bea")
      badName <- svc.join(ana.joinCode.value, "   ")
      created <- svc.create("")
    yield
      assertEquals(badCode, Left(AppError.Domain(DomainError.InvalidJoinCode("nope"))))
      assertEquals(badName, Left(AppError.Domain(DomainError.InvalidPlayerName("   "))))
      assertEquals(created, Left(AppError.Domain(DomainError.InvalidPlayerName(""))))

  test("unknown game id is UnknownGame"):
    for
      svc  <- makeService
      ana  <- ok(svc.create("Ana"))
      view <- svc.view(GameId(new java.util.UUID(9L, 9L)), ana.token)
    yield assertEquals(view, Left(AppError.UnknownGame))

  test("joining a started game is GameAlreadyStarted"):
    for
      svc      <- makeService
      (ana, _) <- startedGame(svc)
      late     <- svc.join(ana.joinCode.value, "Cid")
    yield assertEquals(late, Left(AppError.Domain(DomainError.GameAlreadyStarted)))

  test("concurrent submissions for one turn: one succeeds, one is STALE_TURN"):
    for
      svc        <- makeService
      (ana, bea) <- startedGame(svc)
      results    <- (
        svc.score(ana.gameId, ana.token, ana.playerId, Category.Chance, 20),
        svc.score(ana.gameId, bea.token, ana.playerId, Category.Chance, 20),
      ).parTupled
      game <- ok(svc.view(ana.gameId, ana.token))
    yield
      val outcomes = List(results._1, results._2)
      assertEquals(outcomes.count(_.isRight), 1)
      assertEquals(outcomes.collect { case Left(e) => e }, List(AppError.Domain(DomainError.StaleTurn)))
      assertEquals(game.currentPlayer.map(_.id), Some(bea.playerId))

  test("two phones correcting the same box at once: one succeeds, one is STALE_TURN"):
    for
      svc        <- makeService
      (ana, bea) <- startedGame(svc)
      _          <- ok(svc.score(ana.gameId, ana.token, ana.playerId, Category.Sixes, 18))
      results    <- (
        svc.correct(ana.gameId, ana.token, ana.playerId, Category.Sixes, 18, Some(12)),
        svc.correct(ana.gameId, bea.token, ana.playerId, Category.Sixes, 18, Some(24)),
      ).parTupled
      game <- ok(svc.view(ana.gameId, ana.token))
    yield
      val outcomes = List(results._1, results._2)
      assertEquals(outcomes.count(_.isRight), 1)
      assertEquals(outcomes.collect { case Left(e) => e }, List(AppError.Domain(DomainError.StaleTurn)))
      val winner = if results._1.isRight then 12 else 24
      val box    = game.play.flatMap(_.board.sheetOf(ana.playerId).get(Category.Sixes))
      assertEquals(box.map(_.value), Some(winner))
      assertEquals(game.play.map(_.moves.size), Some(2))

  // Alone, the same player is up again straight away: only the round tells the two entries apart.
  test("two phones entering the same roll in different boxes: one succeeds, one is STALE_TURN"):
    val round1 = Entry.Turn(Some(1))
    for
      svc     <- makeService
      ana     <- ok(svc.create("Ana"))
      _       <- ok(svc.start(ana.gameId, ana.token))
      results <- (
        svc.score(ana.gameId, ana.token, ana.playerId, Category.Chance, 20, round1),
        svc.score(ana.gameId, ana.token, ana.playerId, Category.ThreeOfAKind, 20, round1),
      ).parTupled
      game <- ok(svc.view(ana.gameId, ana.token))
    yield
      val outcomes = List(results._1, results._2)
      assertEquals(outcomes.count(_.isRight), 1)
      assertEquals(outcomes.collect { case Left(e) => e }, List(AppError.Domain(DomainError.StaleTurn)))
      assertEquals(game.play.map(_.moves.size), Some(1))

  test("a failed transition leaves the stored game untouched"):
    TestControl.executeEmbed:
      for
        repo <- InMemoryGameRepository.make
        hub  <- GameHub.make
        ids  <- TestIdSource.make
        svc = GameService(repo, hub, ids, Clock[IO])
        (ana, bea) <- startedGame(svc)
        before     <- repo.get(ana.gameId)
        _          <- IO.sleep(1.hour)
        failed     <- svc.score(ana.gameId, bea.token, bea.playerId, Category.Chance, 20)
        after      <- repo.get(ana.gameId)
      yield
        assertEquals(failed, Left(AppError.Domain(DomainError.StaleTurn)))
        assertEquals(after, before)

  test("extraYams, undo and result go through the service"):
    for
      svc        <- makeService
      (ana, bea) <- startedGame(svc)
      _          <- ok(svc.score(ana.gameId, bea.token, ana.playerId, Category.Yams, 50))
      undone     <- ok(svc.undo(ana.gameId, bea.token, ana.playerId))
      notYet     <- svc.extraYams(ana.gameId, ana.token, ana.playerId, Category.Ones)
      early      <- svc.result(ana.gameId, ana.token)
    yield
      assertEquals(undone.currentPlayer.map(_.id), Some(ana.playerId))
      assertEquals(notYet, Left(AppError.Domain(DomainError.ExtraYamsNotAllowed)))
      assertEquals(early, Left(AppError.Domain(DomainError.GameNotFinished)))

  test("result of a finished game ranks the players"):
    val solo = Category.values.toList.map(c => if c == Category.Chance then (c, 30) else (c, 0))
    for
      svc    <- makeService
      ana    <- ok(svc.create("Ana"))
      _      <- ok(svc.start(ana.gameId, ana.token))
      _      <- solo.traverse_((c, p) => ok(svc.score(ana.gameId, ana.token, ana.playerId, c, p)))
      result <- ok(svc.result(ana.gameId, ana.token))
    yield assertEquals(result._2.map(s => (s.place, s.total)), List((1, 30)))

  test("live emits the current game first, then every update"):
    for
      svc  <- makeService
      ana  <- ok(svc.create("Ana"))
      live <- ok(svc.live(ana.gameId, ana.token))
      seen <- live.zipWithIndex
        .evalTap((_, i) => if i == 0 then svc.start(ana.gameId, ana.token).void else IO.unit)
        .map(_._1)
        .take(2)
        .compile
        .toList
    yield assertEquals(
      seen.map {
        case _: Game.Lobby      => "lobby"
        case _: Game.InProgress => "in-progress"
        case _: Game.Finished   => "finished"
        case _: Game.Cancelled  => "cancelled"
      },
      List("lobby", "in-progress"),
    )

  test("live with a wrong token is Unauthorized"):
    for
      svc  <- makeService
      ana  <- ok(svc.create("Ana"))
      live <- svc.live(ana.gameId, PlayerToken("nope"))
    yield assertEquals(live.void, Left(AppError.Unauthorized))

  test("a subscriber that stops reading does not block scoring"):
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

  test("evictIdle removes games idle longer than 24h"):
    TestControl.executeEmbed:
      for
        svc     <- makeService
        old     <- ok(svc.create("Ana"))
        oldLive <- ok(svc.live(old.gameId, old.token))
        ended   <- oldLive.compile.drain.start
        _       <- IO.sleep(12.hours)
        recent  <- ok(svc.create("Bea"))
        result  <- svc.evictLoop(every = 1.hour, maxIdle = 24.hours).compile.drain.background.surround:
          IO.sleep(13.hours + 30.minutes) *>
            (
              svc.view(old.gameId, old.token),
              svc.join(old.joinCode.value, "Cid"),
              svc.view(recent.gameId, recent.token),
            ).tupled
        _ <- ended.joinWithNever
      yield
        assertEquals(result._1, Left(AppError.UnknownGame))
        assertEquals(result._2, Left(AppError.UnknownGame))
        assert(result._3.isRight, "a game idle for 13.5h must be kept")
  test("a failing eviction tick is logged once and the next tick still evicts"):
    val failure = RuntimeException("eviction failed")
    TestControl.executeEmbed:
      for
        capture <- CapturingLogger.make
        real    <- InMemoryGameRepository.make
        calls   <- Ref[IO].of(0)
        flaky = new GameRepository:
          def insert(g: StoredGame): IO[Unit]                                            = real.insert(g)
          def get(id: GameId): IO[Option[StoredGame]]                                    = real.get(id)
          def idFor(code: JoinCode): IO[Option[GameId]]                                  = real.idFor(code)
          def modify[A](id: GameId)(f: StoredGame => IO[(StoredGame, A)]): IO[Option[A]] =
            real.modify(id)(f)
          def evictIdle(now: Instant, maxIdle: FiniteDuration): IO[List[GameId]] =
            calls.getAndUpdate(_ + 1).flatMap(n =>
              if n == 0 then IO.raiseError(failure) else real.evictIdle(now, maxIdle)
            )
        hub <- GameHub.make
        ids <- TestIdSource.make
        svc = GameService(flaky, hub, ids, Clock[IO])(using capture)
        ana    <- ok(svc.create("Ana"))
        _      <- IO.sleep(25.hours)
        result <- svc.evictLoop(every = 1.hour, maxIdle = 24.hours).compile.drain.background.surround:
          IO.sleep(2.hours + 30.minutes) *> svc.view(ana.gameId, ana.token)
        logged <- capture.logged
      yield
        assertEquals(result, Left(AppError.UnknownGame))
        assertEquals(logged.filter(_.level == "error").map(_.throwable), Vector(Some(failure)))
end GameServiceSuite
