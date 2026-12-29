package yams.core

import java.util.UUID
import scala.annotation.tailrec

/** Players and games shared by the suites that play through a game. */
trait GameFixtures:
  this: munit.FunSuite =>

  protected def ok[A](e: Either[DomainError, A]): A = e.fold(err => fail(s"unexpected: $err"), identity)

  protected def player(n: Int): Player =
    Player(PlayerId(new UUID(0L, n.toLong)), ok(PlayerName.parse(s"P$n")))

  protected val a: Player = player(0)
  protected val b: Player = player(1)
  protected val c: Player = player(2)

  /** The same player, added by name instead of joining from a phone. */
  protected def withoutPhone(p: Player): Player = p.copy(hasPhone = false)

  protected val gameId: GameId = GameId(new UUID(1L, 1L))
  protected val code: JoinCode = ok(JoinCode.parse("K7P2QX"))

  protected def lobbyOf(n: Int): Game = (1 until n).foldLeft[Game](Game.create(gameId, code, a))((g, i) =>
    ok(g.join(player(i)))
  )

  protected def started(n: Int): Game = ok(lobbyOf(n).start(a.id))

  protected def sheetOf(game: Game, p: Player): ScoreSheet =
    game.play.fold(ScoreSheet.empty)(_.board.sheetOf(p.id))

  /** Scores 0 in the first empty box of whoever is current until no one is. */
  @tailrec
  final protected def playFull(game: Game): Game =
    game.currentPlayer.flatMap(p => sheetOf(game, p).emptyCategories.headOption.map((p, _))) match
      case Some((p, box)) => playFull(ok(game.score(p.id, p.id, box, 0)))
      case None           => game
end GameFixtures
