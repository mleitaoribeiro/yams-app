package yams.core

import java.util.UUID
import munit.FunSuite

class LobbySuite extends FunSuite:

  private def ok[A](e: Either[DomainError, A]): A = e.fold(err => fail(s"unexpected: $err"), identity)

  private def player(n: Int, name: String): Player =
    Player(PlayerId(new UUID(0L, n.toLong)), ok(PlayerName.parse(name)))

  private val host  = player(0, "Host")
  private val lobby = Game.create(GameId(new UUID(1L, 1L)), ok(JoinCode.parse("K7P2QX")), host)

  private def joined(names: String*): Game =
    names.zipWithIndex.foldLeft[Game](lobby): (g, entry) =>
      ok(g.join(player(entry._2 + 1, entry._1)))

  test("join appends players in order"):
    val game = joined("Ana", "Rui")
    assertEquals(game.players.map(_.name.value), Vector("Host", "Ana", "Rui"))

  test("join rejects a name equal ignoring case and surrounding spaces"):
    assertEquals(
      joined("Ana").join(player(9, "  ANA ")),
      Left(DomainError.NameTaken("ANA")),
    )

  test("join rejects the 21st player"):
    val full = joined((1 until Game.MaxPlayers).map(i => s"P$i")*)
    assertEquals(full.players.size, Game.MaxPlayers)
    assertEquals(full.join(player(99, "Extra")), Left(DomainError.GameFull))

  test("join after start is GameAlreadyStarted"):
    val started = ok(lobby.start(host.id))
    assertEquals(started.join(player(5, "Late")), Left(DomainError.GameAlreadyStarted))

  test("start by a non-host is NotHost"):
    val game = joined("Ana")
    assertEquals(game.start(PlayerId(new UUID(0L, 1L))), Left(DomainError.NotHost))

  test("start gives every player an empty sheet and the first seat the first turn"):
    val game = joined("Ana", "Rui")
    ok(game.start(host.id)) match
      case g: Game.InProgress =>
        val ids = g.play.players.map(_.id)
        assertEquals(g.play.board, Board(ids.map(_ -> ScoreSheet.empty).toMap, Turn(1, Set.empty, host.id)))
        assertEquals(g.play.moves, Vector.empty)
        assertEquals(g.play.nextMove, 1)
      case other => fail(s"expected InProgress, got $other")

  test("start twice is GameAlreadyStarted"):
    val started = ok(lobby.start(host.id))
    assertEquals(started.start(host.id), Left(DomainError.GameAlreadyStarted))

  test("a solo game can start"):
    assert(lobby.start(host.id).isRight)

  test("id and joinCode are available in every state"):
    val started = ok(lobby.start(host.id))
    assertEquals(started.id, lobby.id)
    assertEquals(started.joinCode, lobby.joinCode)
end LobbySuite
