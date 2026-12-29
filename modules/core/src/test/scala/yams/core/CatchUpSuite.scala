package yams.core

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CatchUpSuite extends ScalaCheckSuite, GameFixtures:

  private val Boxes = Category.values.length

  /** A sheet with its first `n` boxes crossed out. */
  private def crossed(n: Int): ScoreSheet =
    Category.values.take(n).foldLeft(ScoreSheet.empty)((s, box) => ok(s.fill(box, Points.Zero)))

  private def gameOf(turn: Turn, sheets: (Player, ScoreSheet)*): Game.InProgress =
    val players = sheets.map(_._1).toVector
    val board   = Board(sheets.map((p, s) => p.id -> s).toMap, turn)
    Game.InProgress(gameId, code, a.id, Play(players, board, Vector.empty, 1))

  /** Round 5 with `current` to play: a and b have 4 boxes, c none. */
  private def round5(current: Player): Game.InProgress =
    gameOf(Turn(5, Set.empty, current.id), a -> crossed(4), b -> crossed(4), c -> crossed(0))

  private def owed(game: Game, p: Player): Option[Int] = game.play.map(_.board.owed(p.id))

  test("a player owes the turns that have gone by minus the boxes filled"):
    assertEquals(List(a, b, c).map(p => round5(a).play.board.owed(p.id)), List(0, 0, 4))

  test("the turn just taken in this round has gone by too"):
    val board = gameOf(Turn(5, Set(c.id), a.id), a -> crossed(4), c -> crossed(0)).play.board
    assertEquals(board.turnsGone(c.id), 5)
    assertEquals(board.turnsGone(a.id), 4)

  test("no more turns go by than there are boxes"):
    val board = gameOf(Turn(15, Set(c.id), c.id), c -> crossed(4)).play.board
    assertEquals(board.turnsGone(c.id), Boxes)

  test("a catch-up fills a box and does not pass the turn"):
    val after = ok(round5(a).score(a.id, c.id, Category.Chance, 20, Entry.CatchUp(Some(4))))
    assertEquals(sheetOf(after, c).get(Category.Chance).map(_.value), Some(20))
    assertEquals(after.currentPlayer, Some(a))
    assertEquals(owed(after, c), Some(3))
    assertEquals(after.play.map(_.board.turn), Some(Turn(5, Set.empty, a.id)))

  test("a catch-up is a move that can be undone"):
    val before = round5(a)
    val after  = ok(before.score(a.id, c.id, Category.Chance, 20, Entry.CatchUp(Some(4))))
    assertEquals(ok(after.undo(b.id, c.id)), before.copy(play = before.play.copy(nextMove = 2)))

  test("a catch-up still does not pass the turn when it has become that player's turn"):
    val after = ok(round5(c).score(a.id, c.id, Category.Chance, 20, Entry.CatchUp(Some(4))))
    assertEquals(after.currentPlayer, Some(c))
    assertEquals(owed(after, c), Some(3))

  test("a player who owes nothing cannot score outside their turn"):
    assertEquals(
      round5(a).score(a.id, b.id, Category.Chance, 20, Entry.CatchUp(None)),
      Left(DomainError.StaleTurn),
    )

  test("a score on the player's own turn passes it even when they owe boxes"):
    val after = ok(round5(c).score(c.id, c.id, Category.Chance, 20, Entry.Turn(Some(5))))
    assertEquals(after.currentPlayer, Some(a))
    assertEquals(owed(after, c), Some(4))

  test("a turn score from an earlier round is stale"):
    assertEquals(
      round5(a).score(a.id, a.id, Category.Chance, 20, Entry.Turn(Some(4))),
      Left(DomainError.StaleTurn),
    )

  test("a catch-up seen with another count is stale"):
    assertEquals(
      round5(a).score(a.id, c.id, Category.Chance, 20, Entry.CatchUp(Some(3))),
      Left(DomainError.StaleTurn),
    )

  test("a late player alone at the end takes turns in a row, one phone each"):
    val alone = gameOf(Turn(14, Set.empty, c.id), a -> crossed(13), b -> crossed(13), c -> crossed(4))
    val after = ok(alone.score(a.id, c.id, Category.Chance, 20, Entry.Turn(Some(14))))
    assertEquals(after.currentPlayer, Some(c))
    assertEquals(
      after.score(b.id, c.id, Category.Yams, 50, Entry.Turn(Some(14))),
      Left(DomainError.StaleTurn),
    )

  test("scoring for someone who is not in the game fails with StalePlayers"):
    val gone = player(9).id
    List(Entry.Turn(None), Entry.CatchUp(None)).foreach: entry =>
      assertEquals(
        round5(a).score(a.id, gone, Category.Chance, 20, entry),
        Left(DomainError.StalePlayers),
      )
      assertEquals(round5(a).extraYams(a.id, gone, Category.Chance, entry), Left(DomainError.StalePlayers))

  test("a stranger sending is reported before an unknown target"):
    assertEquals(
      round5(a).score(player(8).id, player(9).id, Category.Chance, 20),
      Left(DomainError.UnknownPlayer),
    )

  test("a stale entry is reported before invalid points"):
    assertEquals(
      round5(a).score(a.id, b.id, Category.Chance, 99, Entry.CatchUp(None)),
      Left(DomainError.StaleTurn),
    )

  test("an extra Yams can be a catch-up"):
    val yams  = ok(ScoreSheet.empty.fill(Category.Yams, ok(Points.validate(Category.Yams, 50))))
    val game  = gameOf(Turn(5, Set.empty, a.id), a -> crossed(4), c -> yams)
    val after = ok(game.extraYams(a.id, c.id, Category.Chance, Entry.CatchUp(Some(3))))
    assertEquals(sheetOf(after, c).extraYams, Some(Category.Chance))
    assertEquals(after.currentPlayer, Some(a))
    assertEquals(owed(after, c), Some(2))

  test("a catch-up that fills the current player's last box passes the turn"):
    val game  = gameOf(Turn(14, Set.empty, c.id), a -> crossed(11), c -> crossed(12))
    val after = ok(game.score(c.id, c.id, Category.Chance, 20, Entry.CatchUp(Some(1))))
    assertEquals(after.currentPlayer, Some(a))

  test("a catch-up that fills the last box of the game finishes it without moving the turn"):
    val game = gameOf(Turn(14, Set.empty, c.id), a -> crossed(13), c -> crossed(12))
    ok(game.score(c.id, c.id, Category.Chance, 20, Entry.CatchUp(Some(1)))) match
      case g: Game.Finished => assertEquals(g.play.board.turn, Turn(14, Set.empty, c.id))
      case other            => fail(s"expected Finished, got $other")

  property("outside their turn, exactly the players who owe can score"):
    val filled = Gen.choose(0, Boxes - 1)
    forAll(Gen.choose(1, Boxes), filled, filled): (round, ofA, ofB) =>
      val game  = gameOf(Turn(round, Set.empty, a.id), a -> crossed(ofA), b -> crossed(ofB))
      val box   = crossed(ofB).emptyCategories.lastOption.getOrElse(Category.Chance)
      val owes  = round - 1 > ofB
      val score = game.score(a.id, b.id, box, 0, Entry.CatchUp(None))
      val turn  = game.score(a.id, b.id, box, 0, Entry.Turn(None))
      score.isRight == owes && turn == Left(DomainError.StaleTurn)
end CatchUpSuite
