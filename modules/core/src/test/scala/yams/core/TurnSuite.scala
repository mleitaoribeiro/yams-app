package yams.core

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TurnSuite extends ScalaCheckSuite, GameFixtures:

  private def pts(cat: Category, n: Int): Points = ok(Points.validate(cat, n))

  private def sheetWith(entries: (Category, Int)*): ScoreSheet =
    entries.foldLeft(ScoreSheet.empty)((s, e) => ok(s.fill(e._1, pts(e._1, e._2))))

  private def sheetWorth(total: Int): ScoreSheet = total match
    case 120 => sheetWith(Category.Yams -> 50, Category.Chance -> 30, Category.LargeStraight -> 40)
    case 150 =>
      sheetWith(
        Category.Yams          -> 50,
        Category.Chance        -> 30,
        Category.LargeStraight -> 40,
        Category.SmallStraight -> 30,
      )
    case _ => sheetWith(Category.Yams -> 50, Category.LargeStraight -> 40)

  private def finishedWith(totals: List[Int]): Game =
    val players = totals.zipWithIndex.map((_, i) => player(i)).toVector
    val sheets  = players.zip(totals).map((p, t) => p.id -> sheetWorth(t)).toMap
    val board   = Board(sheets, Turn(13, players.map(_.id).toSet, a.id))
    Game.Finished(gameId, code, a.id, Play(players, board, Vector.empty, 1))

  test("any player may enter the current player's score"):
    val game  = started(3)
    val after = ok(game.score(b.id, a.id, Category.Sixes, 18))
    assertEquals(sheetOf(after, a).get(Category.Sixes).map(_.value), Some(18))
    assertEquals(after.currentPlayer, Some(b))

  test("entering for a player who is not current fails with StaleTurn"):
    assertEquals(started(3).score(a.id, b.id, Category.Sixes, 18), Left(DomainError.StaleTurn))
    assertEquals(started(3).extraYams(a.id, b.id, Category.Chance), Left(DomainError.StaleTurn))

  test("scoring in Lobby fails with GameNotStarted"):
    assertEquals(lobbyOf(2).score(a.id, a.id, Category.Sixes, 18), Left(DomainError.GameNotStarted))
    assertEquals(lobbyOf(2).extraYams(a.id, a.id, Category.Chance), Left(DomainError.GameNotStarted))

  test("scoring or extra Yams on a finished game fails with GameFinished"):
    val done = finishedWith(List(120, 150))
    assertEquals(done.score(a.id, a.id, Category.Sixes, 18), Left(DomainError.GameFinished))
    assertEquals(done.extraYams(a.id, a.id, Category.Chance), Left(DomainError.GameFinished))

  test("join and start on a finished game fail with GameAlreadyStarted"):
    val done = finishedWith(List(120, 150))
    assertEquals(done.join(player(7)), Left(DomainError.GameAlreadyStarted))
    assertEquals(done.start(a.id), Left(DomainError.GameAlreadyStarted))

  test("a stranger's id fails with UnknownPlayer"):
    val stranger = player(9).id
    assertEquals(started(2).score(stranger, a.id, Category.Sixes, 18), Left(DomainError.UnknownPlayer))
    assertEquals(started(2).extraYams(stranger, a.id, Category.Chance), Left(DomainError.UnknownPlayer))

  test("a stranger is reported before a stale turn"):
    assertEquals(
      started(2).score(player(9).id, b.id, Category.Sixes, 18),
      Left(DomainError.UnknownPlayer),
    )

  test("invalid points fail with InvalidPoints and leave the game unchanged"):
    val game = started(2)
    assertEquals(
      game.score(a.id, a.id, Category.Sixes, 7),
      Left(DomainError.InvalidPoints(Category.Sixes, 7)),
    )
    assertEquals(game.currentPlayer, Some(a))

  test("scoring a filled box fails with CategoryAlreadyFilled"):
    val twoPlayers =
      ok(ok(started(2).score(a.id, a.id, Category.Sixes, 18)).score(b.id, b.id, Category.Ones, 1))
    assertEquals(
      twoPlayers.score(a.id, a.id, Category.Sixes, 12),
      Left(DomainError.CategoryAlreadyFilled(Category.Sixes)),
    )

  test("extra Yams without a Yams fails with ExtraYamsNotAllowed"):
    assertEquals(started(2).extraYams(a.id, a.id, Category.Chance), Left(DomainError.ExtraYamsNotAllowed))

  test("extra Yams for the current player adds 50 and passes the turn"):
    val g1    = ok(started(2).score(a.id, a.id, Category.Yams, 50))
    val g2    = ok(g1.score(b.id, b.id, Category.Ones, 1))
    val after = ok(g2.extraYams(b.id, a.id, Category.Chance))
    assertEquals(sheetOf(after, a).total, 50 + 50)
    assertEquals(sheetOf(after, a).get(Category.Chance).map(_.value), Some(0))
    assertEquals(after.currentPlayer, Some(b))

  test("a move records who entered it and the board before it"):
    val before = started(3)
    val after  = ok(before.score(c.id, a.id, Category.Sixes, 18))
    val move   = after.play.flatMap(_.latest).getOrElse(fail("no move"))
    assertEquals(move.number, 1)
    assertEquals(move.enteredBy, c.id)
    assertEquals(move.player, a.id)
    assertEquals(move.action, Action.Scored(Category.Sixes, pts(Category.Sixes, 18)))
    assertEquals(Some(move.before), before.play.map(_.board))

  test("the turn wraps around to the first player"):
    val g1 = ok(started(2).score(a.id, a.id, Category.Ones, 1))
    val g2 = ok(g1.score(b.id, b.id, Category.Ones, 2))
    assertEquals(g2.currentPlayer, Some(a))
    assertEquals(g2.play.map(_.board.turn), Some(Turn(2, Set.empty, a.id)))

  test("currentPlayer is None outside InProgress"):
    assertEquals(lobbyOf(2).currentPlayer, None)
    assertEquals(finishedWith(List(120, 150)).currentPlayer, None)

  // The last value says whether every turn went round the table in seat order, round after round.
  private def playOut(n: Int, choices: List[Int]): (Game, Int, Boolean) =
    choices.grouped(2).foldLeft((started(n), 0, true)):
      case ((g, count, inOrder), pair) =>
        g.currentPlayer.fold((g, count, inOrder)): cur =>
          val empty = sheetOf(g, cur).emptyCategories
          val cat   = empty.lift(pair.headOption.getOrElse(0) % empty.size.max(1)).getOrElse(Category.Chance)
          val vals  = Points.allowed(cat).toList.sorted
          val value = vals.lift(pair.lastOption.getOrElse(0) % vals.size).getOrElse(0)
          val turn  = g.play.map(_.board.turn)
          val due   = cur == player(count % n) && turn.map(_.round).contains(count / n + 1)
          (ok(g.score(cur.id, cur.id, cat, value)), count + 1, inOrder && due)

  property("a game finishes after exactly 13 actions per player"):
    forAll(Gen.choose(1, 4), Gen.listOfN(13 * 4 * 2, Gen.choose(0, 1000))): (n, choices) =>
      val (game, count, inOrder) = playOut(n, choices.take(13 * n * 2))
      inOrder && count == 13 * n &&
      (game match
        case _: Game.Finished                                       => true
        case _: Game.InProgress | _: Game.Lobby | _: Game.Cancelled => false)

  test("a 2-player game finishes after exactly 26 actions"):
    val (game, count, _) = playOut(2, List.fill(52)(0))
    assertEquals(count, 26)
    game match
      case _: Game.Finished                                       => ()
      case _: Game.InProgress | _: Game.Lobby | _: Game.Cancelled => fail("expected Finished")

  test("a finished game keeps the last scorer as the current player"):
    playFull(started(2)) match
      case g: Game.Finished => assertEquals(g.play.board.turn.current, b.id)
      case other            => fail(s"expected Finished, got $other")

  test("the last action finishes the game and keeps every move for undo"):
    playFull(started(1)) match
      case g: Game.Finished => assertEquals(g.play.moves.size, 13)
      case other            => fail(s"expected Finished, got $other")

  test("ranking orders by total with shared places"):
    val ranking = ok(finishedWith(List(120, 150, 120)).ranking)
    assertEquals(
      ranking.map(s => (s.place, s.player.id, s.total)),
      List((1, b.id, 150), (2, a.id, 120), (2, c.id, 120)),
    )

  test("ranking skips after a tie"):
    val ranking = ok(finishedWith(List(150, 150, 90)).ranking)
    assertEquals(ranking.map(_.place), List(1, 1, 3))
    assertEquals(ranking.map(_.player.id), List(a.id, b.id, c.id))

  test("ranking before the end fails with GameNotFinished"):
    assertEquals(started(2).ranking, Left(DomainError.GameNotFinished))
    assertEquals(lobbyOf(2).ranking, Left(DomainError.GameNotFinished))
end TurnSuite
