package yams.server

import yams.core.*

import cats.effect.Clock
import cats.effect.IO
import cats.syntax.all.*

import munit.CatsEffectSuite
import org.typelevel.log4cats.Logger
import org.typelevel.log4cats.slf4j.Slf4jLogger

/** Seats and players without a phone, as far as HTTP cannot show: tokens, races and live updates. */
class SeatServiceSuite extends CatsEffectSuite:

  private given Logger[IO] = Slf4jLogger.getLogger[IO]

  private val makeParts: IO[(GameRepository, GameService)] =
    (InMemoryGameRepository.make, GameHub.make, TestIdSource.make).mapN((repo, hub, ids) =>
      (repo, GameService(repo, hub, ids, Clock[IO]))
    )

  private def ok[A](io: IO[Either[AppError, A]]): IO[A] =
    io.flatMap(_.fold(e => IO(fail(s"unexpected: $e")), IO.pure))

  test("an added player has no token, so nobody can act as them"):
    for
      (repo, svc) <- makeParts
      ana         <- ok(svc.create("Ana"))
      game        <- ok(svc.addPlayer(ana.gameId, ana.token, "Cid"))
      stored      <- repo.get(ana.gameId)
    yield
      assertEquals(game.players.map(_.hasPhone), Vector(true, false))
      assertEquals(stored.map(_.tokens), Some(Map(ana.token -> ana.playerId)))

  test("two phones moving players at once: one succeeds, one is STALE_PLAYERS"):
    for
      (_, svc) <- makeParts
      ana      <- ok(svc.create("Ana"))
      bea      <- ok(svc.join(ana.joinCode.value, "Bea"))
      three    <- ok(svc.addPlayer(ana.gameId, ana.token, "Cid"))
      seen   = three.players.map(_.id)
      first  = seen.reverse
      second = seen.drop(1) ++ seen.take(1)
      results <- (
        svc.reorder(ana.gameId, ana.token, first, seen),
        svc.reorder(ana.gameId, bea.token, second, seen),
      ).parTupled
      game <- ok(svc.view(ana.gameId, ana.token))
    yield
      val outcomes = List(results._1, results._2)
      assertEquals(outcomes.collect { case Left(e) => e }, List(AppError.Domain(DomainError.StalePlayers)))
      assertEquals(outcomes.collect { case Right(g) => g }, List(game))

  test("a live subscriber sees an added player"):
    for
      (_, svc) <- makeParts
      ana      <- ok(svc.create("Ana"))
      live     <- ok(svc.live(ana.gameId, ana.token))
      seen     <- live.zipWithIndex
        .evalTap((_, i) => IO.whenA(i == 0)(ok(svc.addPlayer(ana.gameId, ana.token, "Cid")).void))
        .map((game, _) => game.players.map(_.name.value))
        .take(2)
        .compile
        .toList
    yield assertEquals(seen, List(Vector("Ana"), Vector("Ana", "Cid")))
end SeatServiceSuite
