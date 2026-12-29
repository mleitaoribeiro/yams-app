package yams.core

/**
 * One shared game, moving from `Lobby` to `InProgress` to `Finished`; the host can end it early, from `Lobby`
 * or `InProgress`, by cancelling it.
 */
enum Game:
  /** Waiting for players; only the host can start it. */
  case Lobby(id: GameId, joinCode: JoinCode, hostId: PlayerId, players: Vector[Player])

  /** Being played. */
  case InProgress(id: GameId, joinCode: JoinCode, hostId: PlayerId, play: Play)

  /** Every sheet is complete. */
  case Finished(id: GameId, joinCode: JoinCode, hostId: PlayerId, play: Play)

  /**
   * Called off by the host before it finished; nothing more can happen, and the players are kept for display.
   */
  case Cancelled(id: GameId, joinCode: JoinCode, hostId: PlayerId, players: Vector[Player])
end Game

object Game:

  /** Most players a game can hold, host included. */
  val MaxPlayers: Int = 20

  /** A new lobby holding only its host. */
  def create(id: GameId, joinCode: JoinCode, host: Player): Lobby =
    Lobby(id, joinCode, host.id, Vector(host))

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

    /** Every player, in seat order: the order they joined in, until someone changes it. */
    def players: Vector[Player] = game match
      case g: Lobby      => g.players
      case g: InProgress => g.play.players
      case g: Finished   => g.play.players
      case g: Cancelled  => g.players

    /** The board and history; `None` in a lobby and once cancelled. */
    def play: Option[Play] = game match
      case g: InProgress           => Some(g.play)
      case g: Finished             => Some(g.play)
      case _: Lobby | _: Cancelled => None

    /**
     * Adds `p` to a lobby. Fails with `GameAlreadyStarted` once play has begun, `GameFull` at [[MaxPlayers]]
     * players, `NameTaken` when another player has the same name ignoring case, and `GameCancelled` once the
     * host has cancelled it.
     */
    def join(p: Player): Either[DomainError, Game] = game match
      case g: Lobby                    => Play.seated(g.players, p).map(next => g.copy(players = next))
      case _: InProgress | _: Finished => Left(DomainError.GameAlreadyStarted)
      case _: Cancelled                => Left(DomainError.GameCancelled)

    /**
     * Starts a lobby on behalf of `by`, giving every player an empty sheet; the first seat plays first, host
     * or not. Fails with `NotHost` for anyone else, `GameAlreadyStarted` if play has begun and
     * `GameCancelled` if the host cancelled.
     */
    def start(by: PlayerId): Either[DomainError, Game] = game match
      case g: Lobby =>
        val first = g.players.headOption.fold(g.hostId)(_.id)
        Either.cond(
          g.hostId == by,
          InProgress(g.id, g.joinCode, g.hostId, Play.start(g.players, first)),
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
      case g: Lobby      => cancelBy(by, g.id, g.joinCode, g.hostId, g.players)
      case g: InProgress => cancelBy(by, g.id, g.joinCode, g.hostId, g.play.players)
      case _: Finished   => Left(DomainError.GameFinished)
      case _: Cancelled  => Left(DomainError.GameCancelled)

    /** Whose turn it is; `None` unless the game is in progress. */
    def currentPlayer: Option[Player] = game match
      case g: InProgress                         => g.play.players.find(_.id == g.play.board.turn.current)
      case _: Lobby | _: Finished | _: Cancelled => None

    /**
     * Enters `points` in `category` of `forPlayer`'s sheet, entered by `by` (any player may enter for
     * another). `as` says whether it is `forPlayer`'s turn or a box they owe. Checks, in order: started, not
     * finished or cancelled, `by` in the game (`UnknownPlayer`), `forPlayer` in the game (`StalePlayers`),
     * the entry (`StaleTurn`: a turn must be `forPlayer`'s, a catch-up needs a box owed, and both must match
     * what the sender saw), points valid, box empty. A turn passes to the next player; a catch-up does not,
     * unless it fills the current player's sheet. Finishes the game when every sheet is complete.
     */
    def score(
        by: PlayerId,
        forPlayer: PlayerId,
        category: Category,
        points: Int,
        as: Entry = Entry.Turn(None),
    ): Either[DomainError, Game] =
      act(_.score(by, forPlayer, category, points, as))

    /**
     * Records a second Yams for `forPlayer`: +50 and `crossOut` set to 0. Same checks and turn handling as
     * [[score]]; fails with `ExtraYamsNotAllowed` when the sheet does not permit it.
     */
    def extraYams(
        by: PlayerId,
        forPlayer: PlayerId,
        crossOut: Category,
        as: Entry = Entry.Turn(None),
    ): Either[DomainError, Game] =
      act(_.extraYams(by, forPlayer, crossOut, as))

    /**
     * Replaces the points in a filled box of `player`'s sheet, or empties it when `points` is `None`, on
     * behalf of any player `by`; works on a finished game too, which a deletion reopens. `seen` is the value
     * the sender sees in the box, so a correction sent from a stale screen changes nothing. Checks, in order:
     * started (`GameNotStarted`), not cancelled (`GameCancelled`), `by` in the game (`UnknownPlayer`),
     * `player` in the game (`StalePlayers`), the box holds `seen` (`StaleTurn`), the box may be changed
     * (`CorrectionNotAllowed`), points valid (`InvalidPoints`). The turn does not change, except on a
     * finished game reopened on another player's sheet, where it becomes theirs.
     */
    def correct(
        by: PlayerId,
        player: PlayerId,
        category: Category,
        seen: Int,
        points: Option[Int],
    ): Either[DomainError, Game] =
      revise(_.correct(by, player, category, seen, points))

    /**
     * Reverts the most recent move, on behalf of any player `by`; works on a finished game too, and can be
     * repeated back to the start. It is a [[rewind]] of one move, kept for older apps. `expected` is the
     * player whose move the sender sees as the most recent, so an undo sent from a stale screen cannot revert
     * a later move. Checks, in order: started (`GameNotStarted`), not cancelled (`GameCancelled`), `by` in
     * the game (`UnknownPlayer`), something to undo (`NothingToUndo`), the move is `expected`'s and not a
     * correction (`StaleTurn`).
     */
    def undo(by: PlayerId, expected: PlayerId): Either[DomainError, Game] =
      revise(_.undo(by, expected))

    /**
     * Reverts the move numbered `to` and every move after it, on behalf of any player `by`; works on a
     * finished game too, which stays finished only if every sheet is still complete. `latest` is the number
     * of the most recent move the sender sees. Checks, in order: started (`GameNotStarted`), not cancelled
     * (`GameCancelled`), `by` in the game (`UnknownPlayer`), something to undo (`NothingToUndo`), `latest`
     * still the most recent and `to` still in the history (`StaleTurn`).
     */
    def rewind(by: PlayerId, to: Int, latest: Int): Either[DomainError, Game] =
      revise(_.rewind(by, to, latest))

    /**
     * Seats the players in `order`, on behalf of any player `by`, in a lobby or a game in progress. It moves
     * neither the turn nor any score. `seen` is the order the sender sees. Checks, in order: not finished
     * (`GameFinished`) or cancelled (`GameCancelled`), `by` in the game (`UnknownPlayer`), `seen` still the
     * order and `order` made of exactly the same players (`StalePlayers`).
     */
    def reorder(by: PlayerId, order: Vector[PlayerId], seen: Vector[PlayerId]): Either[DomainError, Game] =
      seat(by, Play.reordered(_, order, seen), _.reorder(by, order, seen))

    /**
     * Adds `p` as a player without a phone (whatever `p.hasPhone` says) in the last seat, on behalf of any
     * player `by`, in a lobby or a game in progress. Added during a game, they owe a box for every round gone
     * by. Checks, in order: not finished (`GameFinished`) or cancelled (`GameCancelled`), `by` in the game
     * (`UnknownPlayer`), the name free ignoring case (`NameTaken`), fewer than [[MaxPlayers]] players
     * (`GameFull`).
     */
    def addPlayer(by: PlayerId, p: Player): Either[DomainError, Game] =
      val added = p.copy(hasPhone = false)
      seat(by, Play.seated(_, added), _.addPlayer(by, added))

    /**
     * Removes `player`, on behalf of any player `by`, in a lobby or a game in progress. If it was their turn
     * it passes on, and the game finishes if every other sheet is complete. Checks, in order: not finished
     * (`GameFinished`) or cancelled (`GameCancelled`), `by` in the game (`UnknownPlayer`), `player` in the
     * game (`StalePlayers`), and `player` has no phone, no move in the history and is not the last one left
     * (`PlayerNotRemovable`).
     */
    def removePlayer(by: PlayerId, player: PlayerId): Either[DomainError, Game] =
      seat(by, Play.without(_, player), _.removePlayer(by, player))

    /**
     * Final standings, best first; `GameNotFinished` unless the game is `Finished`, `GameCancelled` if
     * cancelled.
     */
    def ranking: Either[DomainError, List[Standing]] = game match
      case g: Finished =>
        val totals = g.play.players.toList
          .map(p => (p, g.play.board.sheetOf(p.id).total))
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
        _ <- Play.member(players, by)
        _ <- Either.cond(by == hostId, (), DomainError.NotHost)
      yield Cancelled(id, joinCode, hostId, players)

    /** A change to what was already played, allowed on a finished game too. */
    private def revise(change: Play => Either[DomainError, Play]): Either[DomainError, Game] = game match
      case _: Lobby      => Left(DomainError.GameNotStarted)
      case g: InProgress => change(g.play).map(settled(g.id, g.joinCode, g.hostId, _))
      case g: Finished   => change(g.play).map(settled(g.id, g.joinCode, g.hostId, _))
      case _: Cancelled  => Left(DomainError.GameCancelled)

    /** A change to who sits where, allowed before and during play; `by` is the sender. */
    private def seat(
        by: PlayerId,
        inLobby: Vector[Player] => Either[DomainError, Vector[Player]],
        inPlay: Play => Either[DomainError, Play],
    ): Either[DomainError, Game] = game match
      case g: Lobby =>
        for
          _    <- Play.member(g.players, by)
          next <- inLobby(g.players)
        yield g.copy(players = next)
      case _: InProgress | _: Finished | _: Cancelled => act(inPlay)

    private def act(move: Play => Either[DomainError, Play]): Either[DomainError, Game] = game match
      case _: Lobby      => Left(DomainError.GameNotStarted)
      case _: Finished   => Left(DomainError.GameFinished)
      case _: Cancelled  => Left(DomainError.GameCancelled)
      case g: InProgress => move(g.play).map(settled(g.id, g.joinCode, g.hostId, _))
  end extension

  /** A started game's status follows from its sheets alone. */
  private def settled(id: GameId, joinCode: JoinCode, hostId: PlayerId, play: Play): Game =
    if play.board.isComplete(play.players) then Finished(id, joinCode, hostId, play)
    else InProgress(id, joinCode, hostId, play)
end Game
