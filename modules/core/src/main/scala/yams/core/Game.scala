package yams.core

/**
 * One shared game, moving from `Lobby` to `InProgress` to `Finished`; the host can end it early, from `Lobby`
 * or `InProgress`, by cancelling it.
 */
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

  /**
   * Called off by the host before it finished; nothing more can happen, and the players are kept for display.
   */
  case Cancelled(id: GameId, joinCode: JoinCode, hostId: PlayerId, players: Vector[Player])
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
      case g: Cancelled  => g.id

    /** The code used to join the game. */
    def joinCode: JoinCode = game match
      case g: Lobby      => g.joinCode
      case g: InProgress => g.joinCode
      case g: Finished   => g.joinCode
      case g: Cancelled  => g.joinCode

    /** Every player, host first, then in join order. */
    def players: Vector[Player] = game match
      case g: Lobby      => g.host +: g.guests
      case g: InProgress => g.players
      case g: Finished   => g.players
      case g: Cancelled  => g.players

    /**
     * Adds `p` to a lobby. Fails with `GameAlreadyStarted` once play has begun, `GameFull` at [[MaxPlayers]]
     * players, `NameTaken` when another player has the same name ignoring case, and `GameCancelled` once the
     * host has cancelled it.
     */
    def join(p: Player): Either[DomainError, Game] = game match
      case g: Lobby =>
        if g.players.exists(_.name.sameAs(p.name)) then Left(DomainError.NameTaken(p.name.value))
        else if g.players.sizeIs >= MaxPlayers then Left(DomainError.GameFull)
        else Right(g.copy(guests = g.guests :+ p))
      case _: InProgress | _: Finished => Left(DomainError.GameAlreadyStarted)
      case _: Cancelled                => Left(DomainError.GameCancelled)

    /**
     * Starts a lobby on behalf of `by`, giving every player an empty sheet; the host plays first. Fails with
     * `NotHost` for anyone else, `GameAlreadyStarted` if play has begun and `GameCancelled` if the host
     * cancelled.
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
      case _: Cancelled                => Left(DomainError.GameCancelled)

    /**
     * Cancels a lobby or a game in progress on behalf of `by`, keeping its players. Checks, in order: the
     * game is neither finished (`GameFinished`) nor already cancelled (`GameCancelled`), `by` is in the game
     * (`UnknownPlayer`), `by` is the host (`NotHost`). A cancelled game accepts no further command.
     */
    def cancel(by: PlayerId): Either[DomainError, Game] = game match
      case g: Lobby      => cancelBy(by, g.id, g.joinCode, g.host.id, g.players)
      case g: InProgress => cancelBy(by, g.id, g.joinCode, g.hostId, g.players)
      case _: Finished   => Left(DomainError.GameFinished)
      case _: Cancelled  => Left(DomainError.GameCancelled)

    /** Whose turn it is; `None` unless the game is in progress. */
    def currentPlayer: Option[Player] = game match
      case g: InProgress                         => g.players.lift(g.current)
      case _: Lobby | _: Finished | _: Cancelled => None

    /**
     * Enters `points` in `category` of `forPlayer`'s sheet, entered by `by` (any player may enter for the
     * current one). Checks, in order: started, not finished or cancelled, `by` in the game, `forPlayer` is
     * current, points valid, box empty. Passes the turn, or finishes the game when every sheet is complete.
     */
    def score(
        by: PlayerId,
        forPlayer: PlayerId,
        category: Category,
        points: Int,
    ): Either[DomainError, Game] =
      act(by, forPlayer): sheet =>
        for
          valid <- Points.validate(category, points)
          next  <- sheet.fill(category, valid)
        yield (Action.Scored(category, valid), next)

    /**
     * Records a second Yams for `forPlayer`: +50 and `crossOut` set to 0. Same checks and turn handling as
     * [[score]]; fails with `ExtraYamsNotAllowed` when the sheet does not permit it.
     */
    def extraYams(by: PlayerId, forPlayer: PlayerId, crossOut: Category): Either[DomainError, Game] =
      act(by, forPlayer): sheet =>
        sheet.applyExtraYams(crossOut).map(next => (Action.ExtraYams(crossOut), next))

    /**
     * Reverts the most recent action, on behalf of any player `by`; works on a finished game too. `expected`
     * is the player whose action the sender sees as the most recent, so an undo sent from a stale screen
     * cannot revert a later action. Checks, in order: started (`GameNotStarted`), not cancelled
     * (`GameCancelled`), `by` in the game (`UnknownPlayer`), something to undo (`NothingToUndo`), the action
     * is `expected`'s (`StaleTurn`). The restored game has no `lastAction`, so only one level of undo exists.
     */
    def undo(by: PlayerId, expected: PlayerId): Either[DomainError, Game] = game match
      case _: Lobby      => Left(DomainError.GameNotStarted)
      case g: InProgress => revert(by, expected, g.players, g.lastAction)
      case g: Finished   => revert(by, expected, g.players, g.lastAction)
      case _: Cancelled  => Left(DomainError.GameCancelled)

    /**
     * Final standings, best first; `GameNotFinished` unless the game is `Finished`, `GameCancelled` if
     * cancelled.
     */
    def ranking: Either[DomainError, List[Standing]] = game match
      case g: Finished =>
        val totals = g.players.toList
          .map(p => (p, g.sheets.get(p.id).fold(0)(_.total)))
          .sortBy((_, total) => -total)
        Right(totals.map((p, total) => Standing(totals.indexWhere(_._2 == total) + 1, p, total)))
      case _: Lobby | _: InProgress => Left(DomainError.GameNotFinished)
      case _: Cancelled             => Left(DomainError.GameCancelled)

    private def cancelBy(
        by: PlayerId,
        id: GameId,
        joinCode: JoinCode,
        hostId: PlayerId,
        players: Vector[Player],
    ): Either[DomainError, Game] =
      for
        _ <- Either.cond(players.exists(_.id == by), (), DomainError.UnknownPlayer)
        _ <- Either.cond(by == hostId, (), DomainError.NotHost)
      yield Cancelled(id, joinCode, hostId, players)

    private def revert(
        by: PlayerId,
        expected: PlayerId,
        players: Vector[Player],
        last: Option[LastAction],
    ): Either[DomainError, Game] =
      for
        _    <- Either.cond(players.exists(_.id == by), (), DomainError.UnknownPlayer)
        last <- last.toRight(DomainError.NothingToUndo)
        _    <- Either.cond(last.player == expected, (), DomainError.StaleTurn)
      yield last.before

    private def act(by: PlayerId, forPlayer: PlayerId)(
        change: ScoreSheet => Either[DomainError, (Action, ScoreSheet)]
    ): Either[DomainError, Game] = game match
      case _: Lobby      => Left(DomainError.GameNotStarted)
      case _: Finished   => Left(DomainError.GameFinished)
      case _: Cancelled  => Left(DomainError.GameCancelled)
      case g: InProgress =>
        for
          _       <- Either.cond(g.players.exists(_.id == by), (), DomainError.UnknownPlayer)
          current <- g.players.lift(g.current).toRight(DomainError.UnknownPlayer)
          _       <- Either.cond(current.id == forPlayer, (), DomainError.StaleTurn)
          sheet   <- g.sheets.get(forPlayer).toRight(DomainError.UnknownPlayer)
          result  <- change(sheet)
        yield advance(g, LastAction(result._1, forPlayer, by, g.copy(lastAction = None)), result._2)

    private def advance(g: InProgress, last: LastAction, sheet: ScoreSheet): Game =
      val sheets = g.sheets.updated(last.player, sheet)
      if g.players.forall(p => sheets.get(p.id).exists(_.isComplete)) then
        Finished(g.id, g.joinCode, g.hostId, g.players, sheets, Some(last))
      else g.copy(sheets = sheets, current = (g.current + 1) % g.players.size, lastAction = Some(last))
  end extension
end Game
