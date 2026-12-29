package yams.core

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RewindSuite extends ScalaCheckSuite, GameFixtures:

  private def play(game: Game, scores: (Player, Category)*): Game =
    scores.foldLeft(game):
      case (g, (p, box)) => ok(g.score(p.id, p.id, box, 0))

  /** Moves 1 to 5, by a, b, c, a and b, so that c is to play. */
  private def fiveMoves: Game =
    play(
      started(3),
      (a, Category.Ones),
      (b, Category.Ones),
      (c, Category.Ones),
      (a, Category.Twos),
      (b, Category.Twos),
    )

  private def numbers(game: Game): Option[Vector[Int]] = game.play.map(_.moves.map(_.number))

  private def board(game: Game): Option[Board] = game.play.map(_.board)

  test("rewinding to a move reverts it and every move after it"):
    val back = ok(fiveMoves.rewind(c.id, to = 3, latest = 5))
    assertEquals(numbers(back), Some(Vector(1, 2)))
    assertEquals(back.currentPlayer, Some(c))
    assertEquals(board(back), board(play(started(3), (a, Category.Ones), (b, Category.Ones))))

  test("rewinding the first move gives an empty sheet for everyone"):
    val back = ok(fiveMoves.rewind(a.id, to = 1, latest = 5))
    assertEquals(numbers(back), Some(Vector.empty))
    assertEquals(board(back), board(started(3)))

  test("a rewind seen with another latest move is stale"):
    assertEquals(fiveMoves.rewind(a.id, to = 3, latest = 4), Left(DomainError.StaleTurn))

  test("rewinding to a move that is gone is stale"):
    assertEquals(fiveMoves.rewind(a.id, to = 9, latest = 5), Left(DomainError.StaleTurn))
    val back  = ok(fiveMoves.rewind(a.id, to = 3, latest = 5))
    val again = play(back, (c, Category.Chance))
    assertEquals(numbers(again), Some(Vector(1, 2, 6)))
    assertEquals(again.rewind(a.id, to = 3, latest = 6), Left(DomainError.StaleTurn))

  test("rewinding with no moves fails with NothingToUndo"):
    assertEquals(started(2).rewind(a.id, to = 1, latest = 1), Left(DomainError.NothingToUndo))

  test("a rewind can revert a correction"):
    val game      = play(started(2), (a, Category.Sixes))
    val corrected = ok(game.correct(b.id, a.id, Category.Sixes, seen = 0, points = Some(18)))
    val back      = ok(corrected.rewind(b.id, to = 2, latest = 2))
    assertEquals(numbers(back), Some(Vector(1)))
    assertEquals(board(back), board(game))

  test("rewinding the last score reopens a finished game"):
    val done = playFull(started(2))
    val last = done.play.flatMap(_.latest).getOrElse(fail("no move"))
    ok(done.rewind(a.id, to = last.number, latest = last.number)) match
      case g: Game.InProgress =>
        assertEquals(g.currentPlayer.map(_.id), Some(last.player))
        assertEquals(g.play.board, last.before)
      case other => fail(s"expected InProgress, got $other")

  test("rewinding a replacement made after the end leaves the game finished"):
    val done     = playFull(started(2))
    val replaced = ok(done.correct(a.id, a.id, Category.Chance, seen = 0, points = Some(20)))
    val number   = replaced.play.flatMap(_.latest).map(_.number).getOrElse(fail("no move"))
    ok(replaced.rewind(a.id, to = number, latest = number)) match
      case g: Game.Finished => assertEquals(board(g), board(done))
      case other            => fail(s"expected Finished, got $other")

  test("a rewind passes the turn on when the restored player's sheet is full"):
    // Only a player who joined after the move can leave the restored board unsettled.
    val full    = playFull(started(1)).play.getOrElse(fail("no play"))
    val move    = Move(1, Action.ExtraYams(Category.Chance), a.id, a.id, full.board)
    val joined  = Play(Vector(a, b), full.board, Vector(move), nextMove = 2)
    val game    = Game.InProgress(gameId, code, a.id, joined)
    val rewound = ok(game.rewind(a.id, to = 1, latest = 1))
    assertEquals(rewound.currentPlayer, Some(b))

  test("a rewind in a lobby or a cancelled game is refused, and a stranger is UnknownPlayer"):
    val cancelled = ok(fiveMoves.cancel(a.id))
    assertEquals(lobbyOf(2).rewind(a.id, 1, 1), Left(DomainError.GameNotStarted))
    assertEquals(cancelled.rewind(a.id, 1, 5), Left(DomainError.GameCancelled))
    assertEquals(fiveMoves.rewind(player(9).id, 9, 4), Left(DomainError.UnknownPlayer))

  /**
   * One legal command, picked by `seed`: the current player's turn, a catch-up, or the deletion or
   * replacement of a filled box.
   */
  private def step(game: Game, seed: Int): Game =
    val filled =
      for
        p   <- game.players
        box <- Category.values.toVector
        was <- sheetOf(game, p).get(box)
      yield (p, box, was.value)
    val turns =
      for
        p   <- game.currentPlayer.toVector
        box <- sheetOf(game, p).emptyCategories
      yield game.score(p.id, p.id, box, 0)
    val catchUps =
      for
        p   <- game.players if game.play.exists(_.board.owed(p.id) > 0)
        box <- sheetOf(game, p).emptyCategories
      yield game.score(a.id, p.id, box, 0, Entry.CatchUp(None))
    val corrections = filled.flatMap: (p, box, was) =>
      Vector(None, Some(0)).map(game.correct(a.id, p.id, box, was, _))
    val legal = turns ++ catchUps ++ corrections
    legal.lift(seed % legal.size.max(1)).fold(game)(ok)

  property("rewinding to move n restores the board from before move n"):
    val seeds = Gen.nonEmptyListOf(Gen.choose(0, 10000))
    forAll(Gen.choose(1, 4), seeds, Gen.choose(0, 10000)): (size, picks, pick) =>
      val history = picks.scanLeft(started(size))(step)
      val game    = history.lastOption.getOrElse(fail("no game"))
      val moves   = game.play.fold(Vector.empty[Move])(_.moves)
      moves
        .lift(pick % moves.size.max(1))
        .forall: move =>
          // Every step adds one move, so move n was made on the n-th game of the history.
          val before = history.lift(move.number - 1).getOrElse(fail("no such game"))
          val back   = ok(game.rewind(a.id, to = move.number, latest = moves.size))
          board(back) == board(before) && numbers(back) == numbers(before)
end RewindSuite
