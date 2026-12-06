package yams.server

import yams.core.*

/** What a player receives on creating or joining a game; `token` authorizes every later call. */
final case class Joined(gameId: GameId, joinCode: JoinCode, playerId: PlayerId, token: PlayerToken)
