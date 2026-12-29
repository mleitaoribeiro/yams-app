package yams.core

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

/** Whatever a table does to a game, someone can always go on playing it to the end. */
class PlayableSuite extends ScalaCheckSuite, GameFixtures:

  private enum Operation:
    case Score, CatchUp, Replace, Delete, Rewind, Reorder, Add, Remove

  /** An operation and the number that picks its arguments. */
  private type Step = (Operation, Int)

  // Mostly scores, so that many games finish and are reopened. Removals are often skipped, since they need a
  // player with no moves, so they are tried often.
  private val operation: Gen[Operation] = Gen.frequency(
    16 -> Operation.Score,
    6  -> Operation.CatchUp,
    1  -> Operation.Replace,
    1  -> Operation.Delete,
    1  -> Operation.Rewind,
    1  -> Operation.Reorder,
    1  -> Operation.Add,
    5  -> Operation.Remove,
  )

  private val steps: Gen[List[Step]] =
    Gen.choose(0, 80).flatMap(Gen.listOfN(_, Gen.zip(operation, Gen.choose(0, 10000))))

  /** Every way to carry out `operation` now; empty when it is not allowed. */
  private def legal(game: Game, operation: Operation, pick: Int): Vector[Either[DomainError, Game]] =
    operation match
      case Operation.Score   => scores(game, game.currentPlayer.toVector, Entry.Turn(None))
      case Operation.CatchUp =>
        val owing = game.players.filter(p => game.play.exists(_.board.owed(p.id) > 0))
        if game.currentPlayer.isEmpty then Vector.empty else scores(game, owing, Entry.CatchUp(None))
      case Operation.Replace => corrections(game, points = Some(0))
      case Operation.Delete  => corrections(game, points = None)
      case Operation.Rewind  => rewinds(game)
      case Operation.Reorder => whilePlaying(game)(reorders(game))
      case Operation.Add     =>
        val newcomer = withoutPhone(player(100 + pick))
        val fits     = game.players.sizeIs < Game.MaxPlayers && !game.players.contains(newcomer)
        whilePlaying(game)(if fits then Vector(game.addPlayer(a.id, newcomer)) else Vector.empty)
      case Operation.Remove =>
        val scored    = game.play.fold(Set.empty[PlayerId])(_.moves.map(_.player).toSet)
        val removable = game.players.filter(p => !p.hasPhone && !scored.contains(p.id))
        whilePlaying(game)(removable.map(p => game.removePlayer(a.id, p.id)))

  private def whilePlaying[A](game: Game)(options: => Vector[A]): Vector[A] =
    if game.currentPlayer.isEmpty then Vector.empty else options

  private def scores(game: Game, players: Vector[Player], as: Entry): Vector[Either[DomainError, Game]] =
    for
      p   <- players
      box <- sheetOf(game, p).emptyCategories
    yield game.score(a.id, p.id, box, 0, as)

  private def corrections(game: Game, points: Option[Int]): Vector[Either[DomainError, Game]] =
    for
      p   <- game.players
      box <- Category.values.toVector
      was <- sheetOf(game, p).get(box)
    yield game.correct(a.id, p.id, box, was.value, points)

  /** A rewind to each move. */
  private def rewinds(game: Game): Vector[Either[DomainError, Game]] =
    val numbers = game.play.fold(Vector.empty[Int])(_.moves.map(_.number))
    numbers.map(game.rewind(a.id, _, numbers.lastOption.getOrElse(0)))

  /** Every move of one player to another seat. */
  private def reorders(game: Game): Vector[Either[DomainError, Game]] =
    val ids = game.players.map(_.id)
    for
      p    <- ids
      seat <- ids.indices.toVector if seat != ids.indexOf(p)
    yield game.reorder(a.id, ids.filterNot(_ == p).patch(seat, Vector(p), 0), ids)

  private def step(game: Game, next: Step): Game =
    val (operation, pick) = next
    val options           = legal(game, operation, pick)
    options.lift(pick % options.size.max(1)).fold(game)(ok)

  private def isPlayable(game: Game): Boolean =
    game.players.nonEmpty &&
      (game match
        case g: Game.InProgress => g.currentPlayer.exists(p => !g.play.board.sheetOf(p.id).isComplete)
        case g: Game.Finished   => g.play.board.isComplete(g.play.players)
        case _: Game.Lobby | _: Game.Cancelled => false)

  private def isFinished(game: Game): Boolean = game match
    case _: Game.Finished                                       => true
    case _: Game.Lobby | _: Game.InProgress | _: Game.Cancelled => false

  property("after any operations, and any rewind from there, somebody can play and the game can be finished"):
    forAll(Gen.choose(1, 4), steps): (size, todo) =>
      val history = todo.scanLeft(started(size))(step)
      history.forall(game => isPlayable(game) && rewinds(game).forall(back => isPlayable(ok(back)))) &&
      history.lastOption.exists(game => isFinished(playFull(game)))

  property("a reorder changes neither the sheets nor the current player"):
    val shuffle = Gen.listOfN(Game.MaxPlayers, Gen.choose(0, 10000))
    forAll(Gen.choose(1, 4), steps, shuffle): (size, todo, keys) =>
      todo.foldLeft(started(size))(step) match
        case g: Game.InProgress =>
          val ids   = g.players.map(_.id)
          val order = ids.zip(keys).sortBy(_._2).map(_._1)
          val next  = ok(g.reorder(a.id, order, ids))
          next.players.map(_.id) == order && next.currentPlayer == g.currentPlayer &&
          next.play.map(p => (p.board, p.moves)) == Some((g.play.board, g.play.moves))
        case _: Game.Finished                  => true
        case _: Game.Lobby | _: Game.Cancelled => false
end PlayableSuite
