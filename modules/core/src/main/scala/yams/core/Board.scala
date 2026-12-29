package yams.core

/** Everything a move changes, and so everything undoing it restores: the sheets and the turn. */
final case class Board(sheets: Map[PlayerId, ScoreSheet], turn: Turn):

  /** The sheet of `p`; empty when `p` has none yet. */
  def sheetOf(p: PlayerId): ScoreSheet = sheets.getOrElse(p, ScoreSheet.empty)

  /** True once every listed player's sheet is full. */
  def isComplete(players: Vector[Player]): Boolean = players.forall(p => sheetOf(p.id).isComplete)

  /** How many turns have gone by for `p`, this round's included once taken; never more than the boxes. */
  def turnsGone(p: PlayerId): Int =
    val inThisRound = if turn.played.contains(p) then 1 else 0
    Category.values.length.min(turn.round - 1 + inThisRound)

  /** How many boxes `p` is behind: turns gone by without a box filled for them. */
  def owed(p: PlayerId): Int = 0.max(turnsGone(p) - sheetOf(p).filled)

  /** Records that `p` has taken their turn in this round. */
  def markPlayed(p: PlayerId): Board = copy(turn = turn.copy(played = turn.played + p))

  /**
   * Gives the turn to the first player of `order` (the seats to try, nearest first) who has an empty box and
   * has not played this round. When there is none, a new round starts with the first who has an empty box.
   * When every sheet is full, which only a removal can lead to, the first of `order` is current, so that the
   * turn is never left with someone who is gone.
   */
  def passTurn(order: Vector[PlayerId]): Board =
    val open = order.filterNot(sheetOf(_).isComplete)
    open.find(p => !turn.played.contains(p)) match
      case Some(next) => copy(turn = turn.copy(current = next))
      case None       =>
        // Everyone left has played: a new round starts from the same place at the table.
        open.headOption match
          case Some(next) => copy(turn = Turn(turn.round + 1, Set.empty, next))
          case None       => order.headOption.fold(this)(next => copy(turn = turn.copy(current = next)))

  /**
   * Passes the turn on from the current seat, but only if the current player's sheet is full and another
   * player's is not.
   */
  def settle(players: Vector[Player]): Board =
    if sheetOf(turn.current).isComplete && !isComplete(players) then
      passTurn(Board.seatsAfter(players, turn.current))
    else this

  /**
   * Takes `p` out: their sheet goes and, if it was their turn, it passes on from their seat. `players` is the
   * table with `p` still at it.
   */
  def remove(p: PlayerId, players: Vector[Player]): Board =
    val left = Board(sheets.removed(p), turn.copy(played = turn.played - p))
    if turn.current == p then left.passTurn(Board.seatsAfter(players, p).filterNot(_ == p)) else left
end Board

object Board:

  /** Every seat, starting with the one after `p` and ending with `p`'s own. */
  private[core] def seatsAfter(players: Vector[Player], p: PlayerId): Vector[PlayerId] =
    val ids  = players.map(_.id)
    val seat = ids.indexOf(p)
    ids.drop(seat + 1) ++ ids.take(seat + 1)
