package yams.core

import java.util.UUID
import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TurnSuite extends ScalaCheckSuite:

  private def ok[A](e: Either[DomainError, A]): A = e.fold(err => fail(s"unexpected: $err"), identity)

  private def player(n: Int): Player =
    Player(PlayerId(new UUID(0L, n.toLong)), ok(PlayerName.parse(s"P$n")))

  private val gameId = GameId(new UUID(1L, 1L))
  private val code   = ok(JoinCode.parse("K7P2QX"))

  private def lobbyOf(n: Int): Game = (1 until n).foldLeft[Game](Game.create(gameId, code, player(0)))(
    (g, i) => ok(g.join(player(i)))
  )

  private def started(n: Int): Game = ok(lobbyOf(n).start(player(0).id))

  private val a = player(0)
  private val b = player(1)
  private val c = player(2)

  private def pts(cat: Category, n: Int): Points = ok(Points.validate(cat, n))

  private def sheetOf(entries: (Category, Int)*): ScoreSheet =
    entries.foldLeft(ScoreSheet.empty)((s, e) => ok(s.fill(e._1, pts(e._1, e._2))))

  private def sheetOf(total: Int): ScoreSheet = total match
    case 120 => sheetOf(Category.Yams -> 50, Category.Chance -> 30, Category.LargeStraight -> 40)
    case 150 =>
      sheetOf(
        Category.Yams          -> 50,
        Category.Chance        -> 30,
        Category.LargeStraight -> 40,
        Category.SmallStraight -> 30,
      )
    case _ => sheetOf(Category.Yams -> 50, Category.LargeStraight -> 40)

  private def finishedWith(totals: List[Int]): Game =
    val players = totals.zipWithIndex.map((_, i) => player(i)).toVector
    Game.Finished(
      gameId,
      code,
      a.id,
      players,
      players.zip(totals).map((p, t) => p.id -> sheetOf(t)).toMap,
      None,
    )

  private def sheetOf(game: Game, p: Player): ScoreSheet = game match
    case g: Game.InProgress                => g.sheets.getOrElse(p.id, ScoreSheet.empty)
    case g: Game.Finished                  => g.sheets.getOrElse(p.id, ScoreSheet.empty)
    case _: Game.Lobby | _: Game.Cancelled => ScoreSheet.empty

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

  test("lastAction records who entered it"):
    val after = ok(started(3).score(c.id, a.id, Category.Sixes, 18))
    after match
      case g: Game.InProgress =>
        val last = g.lastAction.getOrElse(fail("no lastAction"))
        assertEquals(last.enteredBy, c.id)
        assertEquals(last.player, a.id)
        assertEquals(last.action, Action.Scored(Category.Sixes, pts(Category.Sixes, 18)))
        assertEquals(last.before.lastAction, None)
        assertEquals(last.before.current, 0)
        assertEquals(last.before.sheets.get(a.id), Some(ScoreSheet.empty))
      case other => fail(s"expected InProgress, got $other")

  test("the turn wraps around to the first player"):
    val g1 = ok(started(2).score(a.id, a.id, Category.Ones, 1))
    val g2 = ok(g1.score(b.id, b.id, Category.Ones, 2))
    assertEquals(g2.currentPlayer, Some(a))

  test("currentPlayer is None outside InProgress"):
    assertEquals(lobbyOf(2).currentPlayer, None)
    assertEquals(finishedWith(List(120, 150)).currentPlayer, None)

  private def playOut(n: Int, choices: List[Int]): (Game, Int) =
    choices.grouped(2).foldLeft((started(n), 0)):
      case ((g, count), pair) =>
        g.currentPlayer.fold((g, count)): cur =>
          val empty = sheetOf(g, cur).emptyCategories
          val cat   = empty.lift(pair.headOption.getOrElse(0) % empty.size.max(1)).getOrElse(Category.Chance)
          val vals  = Points.allowed(cat).toList.sorted
          val value = vals.lift(pair.lastOption.getOrElse(0) % vals.size).getOrElse(0)
          (ok(g.score(cur.id, cur.id, cat, value)), count + 1)

  property("a game finishes after exactly 13 actions per player"):
    forAll(Gen.choose(1, 4), Gen.listOfN(13 * 4 * 2, Gen.choose(0, 1000))): (n, choices) =>
      val (game, count) = playOut(n, choices.take(13 * n * 2))
      count == 13 * n &&
      (game match
        case _: Game.Finished                                       => true
        case _: Game.InProgress | _: Game.Lobby | _: Game.Cancelled => false)

  test("a 2-player game finishes after exactly 26 actions"):
    val (game, count) = playOut(2, List.fill(52)(0))
    assertEquals(count, 26)
    game match
      case _: Game.Finished                                       => ()
      case _: Game.InProgress | _: Game.Lobby | _: Game.Cancelled => fail("expected Finished")

  test("the last action finishes the game and keeps lastAction for undo"):
    val (game, _) = playOut(1, List.fill(26)(0))
    game match
      case g: Game.Finished => assert(g.lastAction.isDefined)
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
