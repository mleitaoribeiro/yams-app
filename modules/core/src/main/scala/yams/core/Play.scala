package yams.core

/**
 * A started game: who sits where, the board, and the moves that led to it. It holds the rules of play;
 * whether a command is accepted in the game's current state is decided by [[Game]].
 *
 * @param players
 *   in seat order
 * @param moves
 *   every move not undone, oldest first
 * @param nextMove
 *   the number the next move gets
 */
final case class Play(players: Vector[Player], board: Board, moves: Vector[Move], nextMove: Int):

  /** The most recent move, if any. */
  def latest: Option[Move] = moves.lastOption

  private[core] def score(
      by: PlayerId,
      forPlayer: PlayerId,
      category: Category,
      points: Int,
      as: Entry,
  ): Either[DomainError, Play] =
    enter(by, forPlayer, as): sheet =>
      for
        valid <- Points.validate(category, points)
        next  <- sheet.fill(category, valid)
      yield (Action.Scored(category, valid), next)

  private[core] def extraYams(
      by: PlayerId,
      forPlayer: PlayerId,
      crossOut: Category,
      as: Entry,
  ): Either[DomainError, Play] =
    enter(by, forPlayer, as): sheet =>
      sheet.applyExtraYams(crossOut).map(next => (Action.ExtraYams(crossOut), next))

  private[core] def undo(by: PlayerId, expected: PlayerId): Either[DomainError, Play] =
    for
      _    <- member(by)
      last <- latest.toRight(DomainError.NothingToUndo)
      _    <- Either.cond(last.player == expected, (), DomainError.StaleTurn)
    yield copy(board = last.before, moves = moves.dropRight(1))

  private def member(p: PlayerId): Either[DomainError, Unit] =
    Either.cond(players.exists(_.id == p), (), DomainError.UnknownPlayer)

  private def enter(by: PlayerId, forPlayer: PlayerId, as: Entry)(
      change: ScoreSheet => Either[DomainError, (Action, ScoreSheet)]
  ): Either[DomainError, Play] =
    for
      _      <- member(by)
      _      <- Either.cond(players.exists(_.id == forPlayer), (), DomainError.StalePlayers)
      _      <- Either.cond(isDue(forPlayer, as), (), DomainError.StaleTurn)
      result <- change(board.sheetOf(forPlayer))
    yield record(Move(nextMove, result._1, forPlayer, by, board), result._2, as)

  private def isDue(p: PlayerId, as: Entry): Boolean = as match
    case Entry.Turn(round)   => board.turn.current == p && round.forall(_ == board.turn.round)
    case Entry.CatchUp(seen) => board.owed(p) > 0 && seen.forall(_ == board.owed(p))

  private def record(move: Move, sheet: ScoreSheet, as: Entry): Play =
    val filled = board.copy(sheets = board.sheets.updated(move.player, sheet))
    val next   = as match
      case Entry.Turn(_)    => endTurn(filled, move.player)
      case Entry.CatchUp(_) => filled.settle(players)
    copy(board = next, moves = moves :+ move, nextMove = nextMove + 1)

  private def endTurn(filled: Board, p: PlayerId): Board =
    val taken = filled.markPlayed(p)
    if taken.isComplete(players) then taken else taken.passTurn(Board.seatsAfter(players, p))
end Play

object Play:

  /** A game about to be played: round 1, `first` to play, every sheet empty. */
  def start(players: Vector[Player], first: PlayerId): Play =
    val sheets = players.map(_.id -> ScoreSheet.empty).toMap
    Play(players, Board(sheets, Turn(1, Set.empty, first)), Vector.empty, nextMove = 1)
