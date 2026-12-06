package yams.core

/**
 * One line of the final ranking.
 *
 * @param place
 *   1-based place; tied players share it and the next place is skipped
 * @param total
 *   the player's grand total
 */
final case class Standing(place: Int, player: Player, total: Int)
