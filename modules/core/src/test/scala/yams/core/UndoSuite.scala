package yams.core

import java.util.UUID
import munit.FunSuite

class UndoSuite extends FunSuite:

  private def ok[A](e: Either[DomainError, A]): A = e.fold(err => fail(s"unexpected: $err"), identity)

  private def player(n: Int): Player =
    Player(PlayerId(new UUID(0L, n.toLong)), ok(PlayerName.parse(s"P$n")))

  private val gameId = GameId(new UUID(1L, 1L))
  private val code   = ok(JoinCode.parse("K7P2QX"))

  private val a = player(0)
  private val b = player(1)

  private def started(n: Int): Game =
    val lobby = (1 until n).foldLeft[Game](Game.create(gameId, code, a))((g, i) => ok(g.join(player(i))))
    ok(lobby.start(a.id))

  private def sheetOf(game: Game, p: Player): ScoreSheet = game match
    case g: Game.InProgress                => g.sheets.getOrElse(p.id, ScoreSheet.empty)
    case g: Game.Finished                  => g.sheets.getOrElse(p.id, ScoreSheet.empty)
    case _: Game.Lobby | _: Game.Cancelled => ScoreSheet.empty

  /** A solo game where `a` has filled every box but `last`, with a Yams scored. */
  private def soloOneBoxLeft(last: Category): Game =
    val others = Category.values.toList.filterNot(c => c == last || c == Category.Yams)
    (Category.Yams :: others).foldLeft(started(1)): (g, cat) =>
      ok(g.score(a.id, a.id, cat, if cat == Category.Yams then 50 else 0))

  private def lastActionOf(game: Game): Option[LastAction] = game match
    case g: Game.InProgress                => g.lastAction
    case g: Game.Finished                  => g.lastAction
    case _: Game.Lobby | _: Game.Cancelled => None

  /** The game as undo restores it: same state, but only one level of undo, so no `lastAction`. */
  private def withoutLast(game: Game): Game = game match
    case g: Game.InProgress => g.copy(lastAction = None)
    case g: Game.Finished   => g.copy(lastAction = None)
    case g: Game.Lobby      => g
    case g: Game.Cancelled  => g

  test("undo restores the previous sheet and turn"):
    val before = started(2)
    val after  = ok(before.score(a.id, a.id, Category.Sixes, 18))
    val undone = ok(after.undo(a.id, a.id))
    assertEquals(undone, before)
    assertEquals(undone.currentPlayer, Some(a))
    assertEquals(sheetOf(undone, a), ScoreSheet.empty)

  test("any player may undo"):
    val before = started(3)
    val after  = ok(before.score(a.id, a.id, Category.Sixes, 18))
    assertEquals(after.undo(b.id, a.id), Right(before))

  test("a second undo in a row fails with NothingToUndo"):
    val undone = ok(ok(started(2).score(a.id, a.id, Category.Sixes, 18)).undo(a.id, a.id))
    assertEquals(undone.undo(a.id, a.id), Left(DomainError.NothingToUndo))

  test("undo with no action yet fails with NothingToUndo"):
    assertEquals(started(2).undo(a.id, a.id), Left(DomainError.NothingToUndo))

  test("undo in a lobby fails with GameNotStarted, before checking the player"):
    val lobby = Game.create(gameId, code, a)
    assertEquals(lobby.undo(a.id, a.id), Left(DomainError.GameNotStarted))
    assertEquals(lobby.undo(player(9).id, a.id), Left(DomainError.GameNotStarted))

  test("undo by a stranger fails with UnknownPlayer, before NothingToUndo"):
    val stranger = player(9).id
    assertEquals(started(2).undo(stranger, a.id), Left(DomainError.UnknownPlayer))
    val after = ok(started(2).score(a.id, a.id, Category.Sixes, 18))
    assertEquals(after.undo(stranger, a.id), Left(DomainError.UnknownPlayer))

  test("the final action finishes the game and records who did what"):
    val almost = soloOneBoxLeft(Category.Chance)
    val done   = ok(almost.score(a.id, a.id, Category.Chance, 0))
    done match
      case g: Game.Finished =>
        val last = g.lastAction.getOrElse(fail("no lastAction"))
        assertEquals(last.player, a.id)
        assertEquals(last.enteredBy, a.id)
        assertEquals(last.action, Action.Scored(Category.Chance, ok(Points.validate(Category.Chance, 0))))
      case other => fail(s"expected Finished, got $other")

  test("undo after the final action reopens the game"):
    val almost = soloOneBoxLeft(Category.Chance)
    val done   = ok(almost.score(a.id, a.id, Category.Chance, 0))
    assert(lastActionOf(done).isDefined)
    val reopened = ok(done.undo(a.id, a.id))
    assertEquals(reopened, withoutLast(almost))
    reopened match
      case g: Game.InProgress =>
        assertEquals(g.currentPlayer, Some(a))
        assertEquals(sheetOf(g, a).get(Category.Chance), None)
      case other => fail(s"expected InProgress, got $other")

  test("undo of extra Yams clears both the 50 and the cross-out"):
    val g1 = ok(started(1).score(a.id, a.id, Category.Yams, 50))
    val g2 = ok(g1.extraYams(a.id, a.id, Category.Chance))
    assertEquals(sheetOf(g2, a).total, 100)
    val undone = ok(g2.undo(a.id, a.id))
    assertEquals(undone, withoutLast(g1))
    assertEquals(sheetOf(undone, a).total, 50)
    assertEquals(sheetOf(undone, a).get(Category.Chance), None)

  test("undoing an extra Yams that completed the game reopens it"):
    val almost = soloOneBoxLeft(Category.Chance)
    val done   = ok(almost.extraYams(a.id, a.id, Category.Chance))
    done match
      case g: Game.Finished =>
        val last = g.lastAction.getOrElse(fail("no lastAction"))
        assertEquals(last.action, Action.ExtraYams(Category.Chance))
        assertEquals(last.player, a.id)
        assertEquals(last.enteredBy, a.id)
      case other => fail(s"expected Finished, got $other")
    assertEquals(ok(done.undo(a.id, a.id)), withoutLast(almost))
  test("undo after two actions reverts only the last one"):
    val afterA = ok(started(2).score(a.id, a.id, Category.Sixes, 18))
    val afterB = ok(afterA.score(b.id, b.id, Category.Fives, 15))
    val undone = ok(afterB.undo(a.id, b.id))
    assertEquals(undone.currentPlayer, Some(b))
    assertEquals(sheetOf(undone, a).get(Category.Sixes).map(_.value), Some(18))
    assertEquals(sheetOf(undone, b).get(Category.Fives), None)
    assertEquals(undone, withoutLast(afterA))

  test("undo naming a player other than the last action's fails with StaleTurn"):
    val afterA = ok(started(2).score(a.id, a.id, Category.Sixes, 18))
    val afterB = ok(afterA.score(b.id, b.id, Category.Fives, 15))
    // A phone that still shows A's score as the latest must not revert B's.
    assertEquals(afterB.undo(a.id, a.id), Left(DomainError.StaleTurn))
    assertEquals(sheetOf(afterB, b).get(Category.Fives).map(_.value), Some(15))

  test("StaleTurn is checked after UnknownPlayer and NothingToUndo"):
    assertEquals(started(2).undo(a.id, b.id), Left(DomainError.NothingToUndo))
    val after = ok(started(2).score(a.id, a.id, Category.Sixes, 18))
    assertEquals(after.undo(player(9).id, b.id), Left(DomainError.UnknownPlayer))
end UndoSuite
