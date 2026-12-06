package yams.server

import yams.core.DomainError

/**
 * Why a service call was refused: a broken game rule, or a request that cannot be matched to a game/player.
 */
enum AppError:
  /** A business rule from `core` was violated. */
  case Domain(e: DomainError)

  /** No game with that id or join code (never existed, or evicted). */
  case UnknownGame

  /** The token does not belong to a player of that game. */
  case Unauthorized
