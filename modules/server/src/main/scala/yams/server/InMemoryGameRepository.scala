package yams.server

import yams.core.*

import cats.effect.IO
import cats.effect.Ref
import cats.effect.std.AtomicCell
import cats.syntax.all.*

import java.time.Instant
import scala.concurrent.duration.FiniteDuration

/** A [[GameRepository]] held in process memory; everything is lost on restart. */
object InMemoryGameRepository:

  /** An empty repository. */
  val make: IO[GameRepository] =
    (Ref[IO].of(Map.empty[GameId, AtomicCell[IO, StoredGame]]), Ref[IO].of(Map.empty[JoinCode, GameId]))
      .mapN(InMemory(_, _))

  final private class InMemory(
      games: Ref[IO, Map[GameId, AtomicCell[IO, StoredGame]]],
      codes: Ref[IO, Map[JoinCode, GameId]],
  ) extends GameRepository:

    def insert(g: StoredGame): IO[Unit] =
      AtomicCell[IO].of(g).flatMap(cell =>
        games.update(_.updated(g.game.id, cell)) *> codes.update(_.updated(g.game.joinCode, g.game.id))
      )

    def get(id: GameId): IO[Option[StoredGame]] = games.get.flatMap(_.get(id).traverse(_.get))

    def idFor(code: JoinCode): IO[Option[GameId]] = codes.get.map(_.get(code))

    // Uncancelable: `f` publishes before the cell is written, so a cancelled request must still store.
    def modify[A](id: GameId)(f: StoredGame => IO[(StoredGame, A)]): IO[Option[A]] =
      games.get.flatMap(_.get(id).traverse(cell => IO.uncancelable(_ => cell.evalModify(f))))

    def evictIdle(now: Instant, maxIdle: FiniteDuration): IO[List[GameId]] =
      val cutoff = now.minusNanos(maxIdle.toNanos)
      for
        all  <- games.get
        idle <- all.toList.traverseFilter((id, cell) =>
          cell.get.map(s => Option.when(s.lastTouched.isBefore(cutoff))((id, s.game.joinCode)))
        )
        _ <- games.update(_.removedAll(idle.map(_._1)))
        _ <- codes.update(_.removedAll(idle.map(_._2)))
      yield idle.map(_._1)
end InMemoryGameRepository
