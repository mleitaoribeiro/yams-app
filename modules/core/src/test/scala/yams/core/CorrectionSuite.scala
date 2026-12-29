package yams.core

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CorrectionSuite extends ScalaCheckSuite, GameFixtures:

  private def valueOf(game: Game, p: Player, box: Category): Option[Int] =
    sheetOf(game, p).get(box).map(_.value)

  private def play(game: Game, scores: (Player, Category, Int)*): Game =
    scores.foldLeft(game):
      case (g, (p, box, points)) => ok(g.score(p.id, p.id, box, points))

  /** Two players with every box crossed out; `b` entered the last one. */
  private def finished: Game = playFull(started(2))

  /** `a` alone, with a Yams and an extra Yams that crossed out Chance. */
  private def extraYamsGame: Game =
    ok(play(started(1), (a, Category.Yams, 50)).extraYams(a.id, a.id, Category.Chance))

  test("a score entered in the wrong box can be moved without using a turn"):
    val game = play(
      started(3),
      (a, Category.FourOfAKind, 18),
      (b, Category.Chance, 10),
      (c, Category.Chance, 11),
      (a, Category.Sixes, 12),
    )
    val deleted = ok(game.correct(c.id, a.id, Category.FourOfAKind, seen = 18, points = None))
    assertEquals(deleted.currentPlayer, Some(b))
    val moved = ok(deleted.score(c.id, a.id, Category.ThreeOfAKind, 18, Entry.CatchUp(Some(1))))
    assertEquals(valueOf(moved, a, Category.FourOfAKind), None)
    assertEquals(valueOf(moved, a, Category.ThreeOfAKind), Some(18))
    assertEquals(moved.currentPlayer, Some(b))

  test("a correction is a move recording both values, who entered it and the board before"):
    val game  = play(started(2), (a, Category.Sixes, 18))
    val after = ok(game.correct(b.id, a.id, Category.Sixes, seen = 18, points = Some(12)))
    val move  = after.play.flatMap(_.latest).getOrElse(fail("no move"))
    val was   = ok(Points.validate(Category.Sixes, 18))
    val now   = ok(Points.validate(Category.Sixes, 12))
    assertEquals(move.action, Action.Corrected(Category.Sixes, was, Some(now)))
    assertEquals((move.number, move.player, move.enteredBy), (2, a.id, b.id))
    assertEquals(Some(move.before), game.play.map(_.board))
    assertEquals(after.currentPlayer, Some(b))

  test("replacing a score updates the totals and the bonus"):
    val upper = Category.upper.zip(List(3, 6, 9, 12, 15, 18)).map((box, points) => (a, box, points))
    val game  = play(started(1), upper*)
    assertEquals(sheetOf(game, a).total, 98)
    val after = ok(game.correct(a.id, a.id, Category.Threes, seen = 9, points = Some(6)))
    assertEquals(sheetOf(after, a).bonus, 0)
    assertEquals(sheetOf(after, a).total, 60)

  test("a correction seen with another value is stale"):
    val game = play(started(2), (a, Category.Sixes, 18))
    assertEquals(game.correct(a.id, a.id, Category.Sixes, 12, Some(24)), Left(DomainError.StaleTurn))
    assertEquals(game.correct(a.id, a.id, Category.Sixes, 12, None), Left(DomainError.StaleTurn))

  test("correcting an empty box is stale"):
    assertEquals(started(2).correct(a.id, a.id, Category.Sixes, 0, None), Left(DomainError.StaleTurn))

  test("a value the box does not accept fails with InvalidPoints"):
    val game = play(started(2), (a, Category.Sixes, 18))
    assertEquals(
      game.correct(a.id, a.id, Category.Sixes, 18, Some(7)),
      Left(DomainError.InvalidPoints(Category.Sixes, 7)),
    )

  test("deleting the extra Yams cross-out takes away its 50, and it can be entered again"):
    val game    = extraYamsGame
    val deleted = ok(game.correct(a.id, a.id, Category.Chance, seen = 0, points = None))
    assertEquals(sheetOf(deleted, a).total, 50)
    assertEquals(sheetOf(deleted, a).extraYams, None)
    val again = ok(deleted.extraYams(a.id, a.id, Category.Sixes, Entry.CatchUp(Some(1))))
    assertEquals(sheetOf(again, a).total, 100)

  test("replacing the extra Yams cross-out fails with CorrectionNotAllowed"):
    assertEquals(
      extraYamsGame.correct(a.id, a.id, Category.Chance, 0, Some(20)),
      Left(DomainError.CorrectionNotAllowed(Category.Chance)),
    )

  test("the Yams box cannot be replaced or deleted while there is an extra Yams"):
    List(Some(0), Some(50), None).foreach: points =>
      assertEquals(
        extraYamsGame.correct(a.id, a.id, Category.Yams, 50, points),
        Left(DomainError.CorrectionNotAllowed(Category.Yams)),
      )

  test("a replacement on a finished game keeps it finished with a new ranking"):
    val after = ok(finished.correct(a.id, b.id, Category.Chance, seen = 0, points = Some(20)))
    assertEquals(after.ranking.map(_.map(s => (s.player, s.total))), Right(List((b, 20), (a, 0))))

  test("a delete on a finished game reopens it on that player's turn"):
    List(a, b).foreach: p =>
      val after = ok(finished.correct(a.id, p.id, Category.Chance, seen = 0, points = None))
      assertEquals(after.currentPlayer, Some(p))
      assertEquals(after.play.map(_.board.owed(p.id)), Some(1))

  test("two deletes on a finished game can both be refilled and finish it"):
    List((a, b), (b, a)).foreach: (first, second) =>
      val one = ok(finished.correct(a.id, first.id, Category.Chance, 0, None))
      val two = ok(one.correct(a.id, second.id, Category.Ones, 0, None))
      assertEquals(two.currentPlayer, Some(first))
      val refilled = play(two, (first, Category.Chance, 20))
      assertEquals(refilled.currentPlayer, Some(second))
      play(refilled, (second, Category.Ones, 3)) match
        case _: Game.Finished => ()
        case other            => fail(s"expected Finished, got $other")

  test("after two deletes on a finished game, the player who is not current can refill first"):
    val done = playFull(started(3))
    val one  = ok(done.correct(a.id, a.id, Category.Chance, 0, None))
    assertEquals(one.currentPlayer, Some(a))
    val two = ok(one.correct(a.id, b.id, Category.Ones, 0, None))
    assertEquals(two.currentPlayer, Some(a))
    val caughtUp = ok(two.score(b.id, b.id, Category.Ones, 3, Entry.CatchUp(Some(1))))
    assertEquals(caughtUp.currentPlayer, Some(a))
    play(caughtUp, (a, Category.Chance, 20)) match
      case g: Game.Finished => assertEquals(g.currentPlayer, None)
      case other            => fail(s"expected Finished, got $other")

  test("a correction in a lobby or a cancelled game is refused"):
    val lobby     = lobbyOf(2)
    val cancelled = ok(started(2).cancel(a.id))
    assertEquals(lobby.correct(a.id, a.id, Category.Sixes, 0, None), Left(DomainError.GameNotStarted))
    assertEquals(cancelled.correct(a.id, a.id, Category.Sixes, 0, None), Left(DomainError.GameCancelled))

  test("a refusal reports the sender, then the player, the value seen, the box and the points"):
    val stranger = player(8).id
    val gone     = player(9).id
    val game     = extraYamsGame
    assertEquals(game.correct(stranger, gone, Category.Sixes, 0, None), Left(DomainError.UnknownPlayer))
    assertEquals(game.correct(a.id, gone, Category.Sixes, 0, None), Left(DomainError.StalePlayers))
    assertEquals(game.correct(a.id, a.id, Category.Chance, 5, Some(99)), Left(DomainError.StaleTurn))
    assertEquals(
      game.correct(a.id, a.id, Category.Chance, 0, Some(99)),
      Left(DomainError.CorrectionNotAllowed(Category.Chance)),
    )

  property("deleting a box then entering the same value gives the same totals"):
    val entry = Gen
      .oneOf(Category.values.toList)
      .flatMap(box => Gen.oneOf(Points.allowed(box).toList).map((box, _)))
    val sheet = Gen.nonEmptyListOf(entry).map(_.distinctBy(_._1))
    forAll(sheet, Gen.choose(0, Category.values.length - 1)): (entries, index) =>
      val game = play(started(1), entries.map((box, points) => (a, box, points))*)
      entries.lift(index % entries.size).forall: (box, points) =>
        val deleted  = ok(game.correct(a.id, a.id, box, points, None))
        val refilled = ok(deleted.score(a.id, a.id, box, points, Entry.CatchUp(Some(1))))
        sheetOf(refilled, a) == sheetOf(game, a)
end CorrectionSuite
