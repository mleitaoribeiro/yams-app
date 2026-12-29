package yams.core

/** Everything a move changes, and so everything undoing it restores: the sheets and the turn. */
final case class Board(sheets: Map[PlayerId, ScoreSheet], turn: Turn):

  /** The sheet of `p`; empty when `p` has none yet. */
  def sheetOf(p: PlayerId): ScoreSheet = sheets.getOrElse(p, ScoreSheet.empty)

  /** True once every listed player's sheet is full. */
  def isComplete(players: Vector[Player]): Boolean = players.forall(p => sheetOf(p.id).isComplete)

  /** Records that `p` has taken their turn in this round. */
  def markPlayed(p: PlayerId): Board = copy(turn = turn.copy(played = turn.played + p))

  /**
   * Gives the turn to the first player of `order` (the seats to try, nearest first) who has an empty box and
   * has not played this round. When there is none, a new round starts with the first who has an empty box.
   */
  def passTurn(order: Vector[PlayerId]): Board =
    val open = order.filterNot(sheetOf(_).isComplete)
    open.find(p => !turn.played.contains(p)) match
      case Some(next) => copy(turn = turn.copy(current = next))
      case None       =>
        // Everyone left has played: a new round starts from the same place at the table.
        open.headOption
          .orElse(order.headOption)
          .fold(this): next =>
            if open.isEmpty then copy(turn = turn.copy(current = next))
            else copy(turn = Turn(turn.round + 1, Set.empty, next))

  /** Passes the turn on from the current seat, but only if the current player's sheet is full. */
  def settle(players: Vector[Player]): Board =
    if sheetOf(turn.current).isComplete then passTurn(Board.seatsAfter(players, turn.current)) else this
end Board

object Board:

  /** Every seat, starting with the one after `p` and ending with `p`'s own. */
  private[core] def seatsAfter(players: Vector[Player], p: PlayerId): Vector[PlayerId] =
    val ids  = players.map(_.id)
    val seat = ids.indexOf(p)
    ids.drop(seat + 1) ++ ids.take(seat + 1)
