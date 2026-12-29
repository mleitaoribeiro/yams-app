package yams.core

import munit.FunSuite

class SeatSuite extends FunSuite, GameFixtures:

  /** Whoever is current crosses out their first empty box, `times` times. */
  private def crossOut(game: Game, times: Int): Game = (1 to times).foldLeft(game): (g, _) =>
    val p   = g.currentPlayer.getOrElse(fail("nobody is current"))
    val box = sheetOf(g, p).emptyCategories.headOption.getOrElse(fail("the current sheet is full"))
    ok(g.score(p.id, p.id, box, 0))

  private def ids(players: Player*): Vector[PlayerId] = players.map(_.id).toVector

  private def turn(game: Game): Option[Turn] = game.play.map(_.board.turn)

  private def latest(game: Game): Int = game.play.flatMap(_.latest).fold(0)(_.number)

  private def isFinished(game: Game): Boolean = game match
    case _: Game.Finished                                       => true
    case _: Game.Lobby | _: Game.InProgress | _: Game.Cancelled => false

  /** `a` and `b` with phones and `c` without one, about to play. */
  private def withPhoneless: Game =
    ok(ok(lobbyOf(2).addPlayer(b.id, withoutPhone(c))).start(a.id))

  test("the first seat plays first even if it is not the host"):
    val lobby = ok(lobbyOf(3).reorder(b.id, ids(c, a, b), ids(a, b, c)))
    assertEquals(lobby.players, Vector(c, a, b))
    assertEquals(ok(lobby.start(a.id)).currentPlayer, Some(c))

  test("reordering keeps whose turn it is and lets nobody play twice in a round"):
    val game      = crossOut(started(3), 1)
    val reordered = ok(game.reorder(c.id, ids(b, a, c), ids(a, b, c)))
    assertEquals(reordered.currentPlayer, Some(b))
    val afterB = crossOut(reordered, 1)
    assertEquals(afterB.currentPlayer, Some(c))
    assertEquals(turn(crossOut(afterB, 1)), Some(Turn(2, Set.empty, b.id)))

  test("reordering with another order seen, a missing or a repeated player fails with StalePlayers"):
    val seen  = ids(a, b, c)
    val stale = List(
      (ids(b, a, c), ids(b, a, c)),
      (ids(b, a, c), ids(a, b)),
      (ids(b, a), seen),
      (ids(b, a, a), seen),
      (ids(b, a, c, c), seen),
      (ids(b, a, player(9)), seen),
    )
    for
      game          <- List(lobbyOf(3), started(3))
      (order, from) <- stale
    do assertEquals(game.reorder(a.id, order, from), Left(DomainError.StalePlayers))

  test("a player added in round 5 takes the last seat and owes four boxes"):
    val game = ok(crossOut(started(2), 9).addPlayer(b.id, withoutPhone(c)))
    assertEquals(game.players, Vector(a, b, withoutPhone(c)))
    assertEquals(turn(game), Some(Turn(5, Set(a.id), b.id)))
    assertEquals(game.play.map(_.board.owed(c.id)), Some(4))
    assertEquals(crossOut(game, 1).currentPlayer.map(_.id), Some(c.id))

  test("adding a taken name fails with NameTaken and a 21st player with GameFull"):
    val sameName = Player(player(30).id, ok(PlayerName.parse("p1")), hasPhone = false)
    List(lobbyOf(2), started(2)).foreach: game =>
      assertEquals(game.addPlayer(a.id, sameName), Left(DomainError.NameTaken("p1")))
    List(lobbyOf(Game.MaxPlayers), started(Game.MaxPlayers)).foreach: game =>
      assertEquals(game.addPlayer(a.id, withoutPhone(player(30))), Left(DomainError.GameFull))

  test("a player without a phone can be added and removed in the lobby"):
    val lobby = ok(lobbyOf(2).addPlayer(b.id, withoutPhone(c)))
    assertEquals(lobby.players, Vector(a, b, withoutPhone(c)))
    assertEquals(ok(lobby.removePlayer(b.id, c.id)), lobbyOf(2))

  test("an added player has no phone, whatever was passed"):
    List(lobbyOf(2), started(2)).foreach: game =>
      assertEquals(ok(game.addPlayer(a.id, c)).players, Vector(a, b, withoutPhone(c)))

  test("a new player can be removed, and the turn passes on if it was theirs"):
    val game    = crossOut(withPhoneless, 1)
    val waiting = ok(game.removePlayer(b.id, c.id))
    assertEquals(waiting.players, Vector(a, b))
    assertEquals(turn(waiting), Some(Turn(1, Set(a.id), b.id)))
    val theirs = ok(crossOut(game, 1).removePlayer(b.id, c.id))
    assertEquals(turn(theirs), Some(Turn(2, Set.empty, a.id)))

  test("the turn of a removed player goes to the seats after theirs first"):
    val lobby = ok(lobbyOf(3).addPlayer(a.id, withoutPhone(player(3))))
    val order = ids(a, player(3), b, c)
    val game  = crossOut(ok(ok(lobby.reorder(a.id, order, ids(a, b, c, player(3)))).start(a.id)), 1)
    assertEquals(game.currentPlayer.map(_.id), Some(player(3).id))
    assertEquals(ok(game.removePlayer(a.id, player(3).id)).currentPlayer, Some(b))

  /** `a` has a full sheet and `c`, added before the last box, an empty one: it is `c`'s turn. */
  private def onlyNewcomerLeft: Game =
    crossOut(ok(crossOut(started(1), 12).addPlayer(a.id, withoutPhone(c))), 1)

  test("removing the only player with empty boxes finishes the game"):
    assertEquals(onlyNewcomerLeft.currentPlayer.map(_.id), Some(c.id))
    val done = ok(onlyNewcomerLeft.removePlayer(a.id, c.id))
    assert(isFinished(done))
    assertEquals(done.ranking.map(_.map(_.player)), Right(List(a)))

  test("a player with a phone, or with a move, cannot be removed"):
    val refused = Left(DomainError.PlayerNotRemovable)
    assertEquals(lobbyOf(2).removePlayer(b.id, a.id), refused)
    assertEquals(withPhoneless.removePlayer(a.id, b.id), refused)
    val scored = crossOut(withPhoneless, 3)
    assertEquals(scored.removePlayer(a.id, c.id), refused)
    // Once their only move is undone, they can go.
    assertEquals(ok(ok(scored.undo(a.id, c.id)).removePlayer(a.id, c.id)).players, Vector(a, b))

  test("the last player cannot be removed"):
    val alone = Game.create(gameId, code, withoutPhone(a))
    assertEquals(alone.removePlayer(a.id, a.id), Left(DomainError.PlayerNotRemovable))
    assertEquals(ok(alone.start(a.id)).removePlayer(a.id, a.id), Left(DomainError.PlayerNotRemovable))

  test("removing a player who is gone fails with StalePlayers"):
    List(lobbyOf(2), started(2)).foreach: game =>
      assertEquals(game.removePlayer(a.id, c.id), Left(DomainError.StalePlayers))

  test("a rewind keeps players added later, with an empty sheet"):
    val game = crossOut(ok(crossOut(started(2), 2).addPlayer(a.id, withoutPhone(c))), 3)
    assertEquals(sheetOf(game, c).filled, 1)
    val back = ok(game.rewind(a.id, to = 2, latest = 5))
    assertEquals(back.players, Vector(a, b, withoutPhone(c)))
    assertEquals(sheetOf(back, c), ScoreSheet.empty)
    assertEquals(turn(back), Some(Turn(1, Set(a.id), b.id)))

  test("a rewind keeps the seat order and passes the next turn by it"):
    val game      = crossOut(started(3), 2)
    val reordered = ok(game.reorder(a.id, ids(a, c, b), ids(a, b, c)))
    val back      = ok(reordered.rewind(a.id, to = 1, latest = 2))
    assertEquals(back.players, Vector(a, c, b))
    assertEquals(crossOut(back, 1).currentPlayer, Some(c))

  test("rewinding to the turn of a removed player passes it on"):
    val scored    = crossOut(withPhoneless, 2)
    val corrected = ok(scored.correct(b.id, a.id, Category.Ones, seen = 0, points = Some(3)))
    assertEquals(corrected.currentPlayer.map(_.id), Some(c.id))
    val removed = ok(corrected.removePlayer(a.id, c.id))
    val back    = ok(removed.rewind(a.id, to = 3, latest = 3))
    assertEquals(turn(back), Some(Turn(2, Set.empty, a.id)))
    assertEquals(sheetOf(back, a).get(Category.Ones).map(_.value), Some(0))

  test("rewinding to a board that a removal completed finishes the game, and it can be reopened"):
    val game      = onlyNewcomerLeft
    val corrected = ok(game.correct(a.id, a.id, Category.Chance, seen = 0, points = None))
    val number    = latest(corrected)
    val removed   = ok(corrected.removePlayer(a.id, c.id))
    assertEquals(removed.currentPlayer, Some(a))
    val back = ok(removed.rewind(a.id, to = number, latest = number))
    assert(isFinished(back))
    assertEquals(turn(back).map(_.current), Some(a.id))
    val reopened = ok(back.correct(a.id, a.id, Category.Chance, seen = 0, points = None))
    assertEquals(reopened.currentPlayer, Some(a))

  test("rewinding to the end of a game gives the turn to a player added since"):
    val done     = playFull(started(2))
    val reopened = ok(done.correct(a.id, b.id, Category.Chance, seen = 0, points = None))
    val joined   = ok(reopened.addPlayer(a.id, withoutPhone(c)))
    val number   = latest(joined)
    val back     = ok(joined.rewind(a.id, to = number, latest = number))
    assertEquals(back.currentPlayer.map(_.id), Some(c.id))

  test("a finished game refuses reorder, add and remove"):
    val done = playFull(started(2))
    refusesAll(done, by = player(9), DomainError.GameFinished)

  test("a cancelled game refuses reorder, add and remove"):
    refusesAll(ok(started(2).cancel(a.id)), by = player(9), DomainError.GameCancelled)

  test("a stranger is reported before anything else about the players"):
    List(lobbyOf(2), started(2)).foreach(refusesAll(_, by = player(9), DomainError.UnknownPlayer))

  /** Every other argument is wrong too, so `error` must be the first thing checked. */
  private def refusesAll(game: Game, by: Player, error: DomainError): Unit =
    assertEquals(game.reorder(by.id, ids(a, a), ids(b)), Left(error))
    assertEquals(game.addPlayer(by.id, a), Left(error))
    assertEquals(game.removePlayer(by.id, c.id), Left(error))
end SeatSuite
