package yams.server

/**
 * Secret proving that the bearer is a player of one game. Any string is a well-formed token: one that is not
 * on record is simply unauthorized, so there is nothing to validate at construction.
 */
opaque type PlayerToken = String

object PlayerToken:

  /** Wraps a token as received from a client or produced by an [[IdSource]]. */
  def apply(raw: String): PlayerToken = raw

  extension (token: PlayerToken)
    /** The raw token; never log it. */
    def value: String = token
