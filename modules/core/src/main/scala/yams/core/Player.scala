package yams.core

/**
 * A participant in a game.
 *
 * @param hasPhone
 *   false for someone added by name, for whom the others enter the scores
 */
final case class Player(id: PlayerId, name: PlayerName, hasPhone: Boolean = true)
