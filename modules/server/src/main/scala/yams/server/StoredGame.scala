package yams.server

import yams.core.*

import java.time.Instant

/**
 * A game as kept in memory: the domain state, which token belongs to which player, and when it was last
 * written to (for idle eviction).
 */
final case class StoredGame(game: Game, tokens: Map[PlayerToken, PlayerId], lastTouched: Instant)
