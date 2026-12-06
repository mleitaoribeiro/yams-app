package yams.server

import yams.core.*

import cats.effect.Deferred
import cats.effect.IO
import cats.effect.testkit.TestControl

import java.time.Instant
import java.util.UUID
import munit.CatsEffectSuite

class InMemoryGameRepositorySuite extends CatsEffectSuite:

  private def stored: IO[StoredGame] =
    val game =
      for
        code <- JoinCode.parse("K7P2QX")
        name <- PlayerName.parse("Ana")
      yield Game.create(GameId(new UUID(1L, 1L)), code, Player(PlayerId(new UUID(2L, 1L)), name))
    IO(game.fold(e => fail(s"unexpected: $e"), g => StoredGame(g, Map.empty, Instant.EPOCH)))

  test("a write cancelled after it started is still stored"):
    TestControl.executeEmbed:
      for
        repo    <- InMemoryGameRepository.make
        before  <- stored
        _       <- repo.insert(before)
        started <- Deferred[IO, Unit]
        gate    <- Deferred[IO, Unit]
        next = before.copy(lastTouched = Instant.ofEpochSecond(1))
        // `f` stands in for publishing: it has started, then is held until the gate opens.
        write <- repo.modify(before.game.id)(_ => started.complete(()) *> gate.get.as((next, ()))).start
        _     <- started.get
        // Cancelling waits for an uncancelable region, so it runs in its own fiber; `cede` lets it ask.
        cancel <- write.cancel.start
        _      <- IO.cede
        _      <- gate.complete(())
        _      <- cancel.joinWithNever
        after  <- repo.get(before.game.id)
      yield assertEquals(after, Some(next))
end InMemoryGameRepositorySuite
