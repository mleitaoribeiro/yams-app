package yams.core

/**
 * The most recent action of a game, kept so it can be undone.
 *
 * @param player
 *   whose sheet changed
 * @param enteredBy
 *   who entered it (a player may enter on behalf of another)
 * @param before
 *   the game as it was before the action
 */
final case class LastAction(action: Action, player: PlayerId, enteredBy: PlayerId, before: Game.InProgress)
