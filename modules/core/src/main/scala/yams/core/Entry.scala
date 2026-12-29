package yams.core

/**
 * What a score counts as, with what its sender saw, so that a command from an out-of-date screen is refused.
 * The number is `None` from an old app, and is then not checked.
 */
enum Entry:
  /** The turn of the player scored for, in the round the sender saw. It passes the turn. */
  case Turn(round: Option[Int])

  /** A box the player is behind on, with the number of boxes the sender saw owed. It passes no turn. */
  case CatchUp(owed: Option[Int])
