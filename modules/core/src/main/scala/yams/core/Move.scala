package yams.core

/**
 * One entry of a game's history, kept so it can be undone.
 *
 * @param number
 *   its place in the history; never reused within a game, even after an undo
 * @param player
 *   whose sheet changed
 * @param enteredBy
 *   who entered it (a player may enter on behalf of another)
 * @param before
 *   the board as it was before the move
 */
final case class Move(number: Int, action: Action, player: PlayerId, enteredBy: PlayerId, before: Board)
