package yams.core

/** One shared game, moving from `Lobby` to `InProgress` to `Finished`. */
enum Game:
  /** Waiting for players; only the host can start it. */
  case Lobby(id: GameId, joinCode: JoinCode, host: Player, guests: Vector[Player])

  /** Being played; `current` indexes the player whose turn it is in `players`. */
  case InProgress(
      id: GameId,
      joinCode: JoinCode,
      hostId: PlayerId,
      players: Vector[Player],
      sheets: Map[PlayerId, ScoreSheet],
      current: Int,
      lastAction: Option[LastAction],
  )

  /** Every sheet is complete. */
  case Finished(
      id: GameId,
      joinCode: JoinCode,
      hostId: PlayerId,
      players: Vector[Player],
      sheets: Map[PlayerId, ScoreSheet],
      lastAction: Option[LastAction],
  )
end Game

object Game:

  /** Most players a game can hold, host included. */
  val MaxPlayers: Int = 20

  /** A new lobby holding only its host. */
  def create(id: GameId, joinCode: JoinCode, host: Player): Lobby = Lobby(id, joinCode, host, Vector.empty)

  extension (game: Game)

    /** The game's identifier. */
    def id: GameId = game match
      case g: Lobby      => g.id
      case g: InProgress => g.id
      case g: Finished   => g.id

    /** The code used to join the game. */
    def joinCode: JoinCode = game match
      case g: Lobby      => g.joinCode
      case g: InProgress => g.joinCode
      case g: Finished   => g.joinCode

    /** Every player, host first, then in join order. */
    def players: Vector[Player] = game match
      case g: Lobby      => g.host +: g.guests
      case g: InProgress => g.players
      case g: Finished   => g.players

    /**
     * Adds `p` to a lobby. Fails with `GameAlreadyStarted` once play has begun, `GameFull` at [[MaxPlayers]]
     * players, and `NameTaken` when another player has the same name ignoring case.
     */
    def join(p: Player): Either[DomainError, Game] = game match
      case g: Lobby =>
        if g.players.exists(_.name.sameAs(p.name)) then Left(DomainError.NameTaken(p.name.value))
        else if g.players.sizeIs >= MaxPlayers then Left(DomainError.GameFull)
        else Right(g.copy(guests = g.guests :+ p))
      case _: InProgress | _: Finished => Left(DomainError.GameAlreadyStarted)

    /**
     * Starts a lobby on behalf of `by`, giving every player an empty sheet; the host plays first. Fails with
     * `NotHost` for anyone else and `GameAlreadyStarted` if play has begun.
     */
    def start(by: PlayerId): Either[DomainError, Game] = game match
      case g: Lobby =>
        Either.cond(
          g.host.id == by,
          InProgress(
            g.id,
            g.joinCode,
            g.host.id,
            g.players,
            g.players.map(_.id -> ScoreSheet.empty).toMap,
            current = 0,
            lastAction = None,
          ),
          DomainError.NotHost,
        )
      case _: InProgress | _: Finished => Left(DomainError.GameAlreadyStarted)
  end extension
end Game
