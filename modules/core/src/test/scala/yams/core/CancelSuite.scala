package yams.core

import java.util.UUID
import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CancelSuite extends ScalaCheckSuite:

  private def ok[A](e: Either[DomainError, A]): A = e.fold(err => fail(s"unexpected: $err"), identity)

  private def player(n: Int): Player =
    Player(PlayerId(new UUID(0L, n.toLong)), ok(PlayerName.parse(s"P$n")))

  private val host = player(0)
  private val code = ok(JoinCode.parse("K7P2QX"))

  private def lobby(size: Int)
      : Game = (1 until size).foldLeft[Game](Game.create(GameId(new UUID(1L, 1L)), code, host))((g, i) =>
    ok(g.join(player(i)))
  )

  private def playing(size: Int): Game = ok(lobby(size).start(host.id))

  private def cancelled(game: Game): Game = ok(game.cancel(host.id))

  private val sizes = Gen.choose(1, Game.MaxPlayers)

  test("the host cancels a lobby, keeping its players"):
    val game = lobby(3)
    cancelled(game) match
      case g: Game.Cancelled =>
        assertEquals(g.id, game.id)
        assertEquals(g.joinCode, game.joinCode)
        assertEquals(g.hostId, host.id)
        assertEquals(g.players, game.players)
      case other => fail(s"expected Cancelled, got $other")

  test("the host cancels a game in progress, keeping its players"):
    val game = playing(3)
    val done = cancelled(game)
    assertEquals(done.players, game.players)
    assertEquals(done.currentPlayer, None)

  test("cancel by a non-host player is NotHost"):
    assertEquals(lobby(2).cancel(player(1).id), Left(DomainError.NotHost))
    assertEquals(playing(2).cancel(player(1).id), Left(DomainError.NotHost))

  test("cancel by someone who is not in the game is UnknownPlayer"):
    assertEquals(lobby(2).cancel(player(9).id), Left(DomainError.UnknownPlayer))
    assertEquals(playing(2).cancel(player(9).id), Left(DomainError.UnknownPlayer))

  test("cancel on a finished game is GameFinished"):
    val finished = Category.values.toList.foldLeft(playing(1))((g, c) =>
      ok(g.score(host.id, host.id, c, 0))
    )
    assertEquals(finished.cancel(host.id), Left(DomainError.GameFinished))

  test("cancel on a cancelled game is GameCancelled"):
    assertEquals(cancelled(lobby(2)).cancel(host.id), Left(DomainError.GameCancelled))

  test("join on a cancelled game is GameCancelled"):
    assertEquals(cancelled(lobby(2)).join(player(5)), Left(DomainError.GameCancelled))

  test("start on a cancelled game is GameCancelled"):
    assertEquals(cancelled(lobby(2)).start(host.id), Left(DomainError.GameCancelled))

  test("score and extra Yams on a cancelled game are GameCancelled"):
    val done = cancelled(playing(2))
    assertEquals(done.score(host.id, host.id, Category.Ones, 3), Left(DomainError.GameCancelled))
    assertEquals(done.extraYams(host.id, host.id, Category.Chance), Left(DomainError.GameCancelled))

  test("undo on a cancelled game is GameCancelled"):
    val scored = ok(playing(2).score(host.id, host.id, Category.Ones, 3))
    assertEquals(cancelled(scored).undo(host.id, host.id), Left(DomainError.GameCancelled))

  test("ranking of a cancelled game is GameCancelled"):
    assertEquals(cancelled(playing(2)).ranking, Left(DomainError.GameCancelled))

  property("only the host can cancel, in any lobby or game in progress, of any size"):
    forAll(sizes, Gen.choose(0, 1)): (size, started) =>
      val game     = if started == 1 then playing(size) else lobby(size)
      val outcomes = game.players.map(p => p.id -> game.cancel(p.id))
      outcomes.forall:
        case (id, Right(_: Game.Cancelled)) => id == host.id
        case (id, result)                   => id != host.id && result == Left(DomainError.NotHost)
end CancelSuite
