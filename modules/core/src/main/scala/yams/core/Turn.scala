package yams.core

/**
 * Where the game stands in the rotation. The current player is held by id, not by seat, so that a change of
 * seats cannot change whose turn it is.
 *
 * @param round
 *   the round being played, starting at 1
 * @param played
 *   who has already taken their turn in this round
 * @param current
 *   whose turn it is; once the game is finished nobody is to play, and this only keeps naming a player who is
 *   still in the game
 */
final case class Turn(round: Int, played: Set[PlayerId], current: PlayerId)
