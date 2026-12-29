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
  ): Either[DomainError, Play] =
    takeTurn(by, forPlayer): sheet =>
      for
        valid <- Points.validate(category, points)
        next  <- sheet.fill(category, valid)
      yield (Action.Scored(category, valid), next)

  private[core] def extraYams(
      by: PlayerId,
      forPlayer: PlayerId,
      crossOut: Category,
  ): Either[DomainError, Play] =
    takeTurn(by, forPlayer): sheet =>
      sheet.applyExtraYams(crossOut).map(next => (Action.ExtraYams(crossOut), next))

  private[core] def undo(by: PlayerId, expected: PlayerId): Either[DomainError, Play] =
    for
      _    <- member(by)
      last <- latest.toRight(DomainError.NothingToUndo)
      _    <- Either.cond(last.player == expected, (), DomainError.StaleTurn)
    yield copy(board = last.before, moves = moves.dropRight(1))

  private def member(p: PlayerId): Either[DomainError, Unit] =
    Either.cond(players.exists(_.id == p), (), DomainError.UnknownPlayer)

  private def takeTurn(by: PlayerId, forPlayer: PlayerId)(
      change: ScoreSheet => Either[DomainError, (Action, ScoreSheet)]
  ): Either[DomainError, Play] =
    for
      _      <- member(by)
      _      <- Either.cond(board.turn.current == forPlayer, (), DomainError.StaleTurn)
      result <- change(board.sheetOf(forPlayer))
    yield record(Move(nextMove, result._1, forPlayer, by, board), result._2)

  private def record(move: Move, sheet: ScoreSheet): Play =
    val filled = board.copy(sheets = board.sheets.updated(move.player, sheet)).markPlayed(move.player)
    val next   =
      if filled.isComplete(players) then filled else filled.passTurn(Board.seatsAfter(players, move.player))
    copy(board = next, moves = moves :+ move, nextMove = nextMove + 1)
end Play

object Play:

  /** A game about to be played: round 1, `first` to play, every sheet empty. */
  def start(players: Vector[Player], first: PlayerId): Play =
    val sheets = players.map(_.id -> ScoreSheet.empty).toMap
    Play(players, Board(sheets, Turn(1, Set.empty, first)), Vector.empty, nextMove = 1)
