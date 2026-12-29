package yams.server

import yams.core.*

import cats.effect.Clock
import cats.effect.IO
import cats.syntax.all.*
import fs2.Stream

import org.typelevel.log4cats.Logger
import scala.concurrent.duration.FiniteDuration

/**
 * Every use case of a game: validates raw input, authorizes the token, applies the `core` transition under
 * the game's lock, and publishes the result to live subscribers in write order.
 */
final class GameService(repo: GameRepository, hub: GameHub, ids: IdSource, clock: Clock[IO])(using
    log: Logger[IO]
):

  /** Opens a new lobby hosted by a player called `name`. */
  def create(name: String): IO[Either[AppError, Joined]] =
    PlayerName.parse(name).leftMap(AppError.Domain(_)).traverse(open)

  /** Adds a player called `name` to the lobby whose join code is `code`. */
  def join(code: String, name: String): IO[Either[AppError, Joined]] =
    (JoinCode.parse(code), PlayerName.parse(name)).tupled.leftMap(AppError.Domain(_)) match
      case Left(e)                => IO.pure(Left(e))
      case Right((joinCode, who)) =>
        repo.idFor(joinCode).flatMap {
          case Some(id) => enter(id, who)
          case None     => IO.pure(Left(AppError.UnknownGame))
        }

  /** Starts the game; only the host may. */
  def start(id: GameId, token: PlayerToken): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.start(by))

  /** Cancels the game for everyone; only the host may, and not once it is finished. */
  def cancel(id: GameId, token: PlayerToken): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.cancel(by))

  /** The game as the player holding `token` sees it. */
  def view(id: GameId, token: PlayerToken): IO[Either[AppError, Game]] =
    repo.get(id).map(_.toRight(AppError.UnknownGame).flatMap(s => authorize(s, token).as(s.game)))

  /** Enters `points` in `category` for `forPlayer`, as their turn or as a box they owe. */
  def score(
      id: GameId,
      token: PlayerToken,
      forPlayer: PlayerId,
      category: Category,
      points: Int,
      as: Entry = Entry.Turn(None),
  ): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.score(by, forPlayer, category, points, as))

  /** Records a second Yams for `forPlayer`, crossing out `crossOut`. */
  def extraYams(
      id: GameId,
      token: PlayerToken,
      forPlayer: PlayerId,
      crossOut: Category,
      as: Entry = Entry.Turn(None),
  ): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.extraYams(by, forPlayer, crossOut, as))

  /** Replaces the `seen` points of a box of `player`'s sheet, or empties it when `points` is `None`. */
  def correct(
      id: GameId,
      token: PlayerToken,
      player: PlayerId,
      category: Category,
      seen: Int,
      points: Option[Int],
  ): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.correct(by, player, category, seen, points))

  /** Reverts move `to` and every later one; `latest` is the most recent move the sender sees. */
  def rewind(id: GameId, token: PlayerToken, to: Int, latest: Int): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.rewind(by, to, latest))

  /** Reverts the most recent action, which must be `expected`'s (the one the sender sees as latest). */
  def undo(id: GameId, token: PlayerToken, expected: PlayerId): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.undo(by, expected))

  /** Seats the players in `order`; `seen` is the order the sender sees. */
  def reorder(
      id: GameId,
      token: PlayerToken,
      order: Vector[PlayerId],
      seen: Vector[PlayerId],
  ): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.reorder(by, order, seen))

  /** Adds a player called `name` who has no phone, and so gets no token: nobody can act as them. */
  def addPlayer(id: GameId, token: PlayerToken, name: String): IO[Either[AppError, Game]] =
    PlayerName.parse(name) match
      case Left(e)    => IO.pure(Left(AppError.Domain(e)))
      case Right(who) =>
        ids.playerId.flatMap(added => write(id, token)((game, by) => game.addPlayer(by, Player(added, who))))

  /** Removes `player`, who has no phone and has not played. */
  def removePlayer(id: GameId, token: PlayerToken, player: PlayerId): IO[Either[AppError, Game]] =
    write(id, token)((game, by) => game.removePlayer(by, player))

  /** The finished game with its ranking. */
  def result(id: GameId, token: PlayerToken): IO[Either[AppError, (Game, List[Standing])]] =
    view(id, token).map(_.flatMap(g => g.ranking.bimap(AppError.Domain(_), (g, _))))

  /**
   * The current game, then every later state, until the game is evicted. The hub emits its latest state on
   * subscription, so no update between authorization and subscription is lost.
   */
  def live(id: GameId, token: PlayerToken): IO[Either[AppError, Stream[IO, Game]]] =
    view(id, token).map(_.as(hub.subscribe(id)))

  /**
   * Every `every`, removes games nobody wrote to for longer than `maxIdle` and ends their live streams. A
   * failed round is logged and the loop carries on, so one failure never stops eviction for good.
   */
  def evictLoop(every: FiniteDuration, maxIdle: FiniteDuration): Stream[IO, Unit] =
    Stream.awakeEvery[IO](every).evalMap(_ => evictIdle(maxIdle).handleErrorWith(evictionFailed))

  // The loop runs in the background with nobody to report to, so it is its own edge: log once, keep going.
  private def evictionFailed(t: Throwable): IO[Unit] =
    log.error(t)("Idle game eviction failed; retrying at the next interval")

  private def evictIdle(maxIdle: FiniteDuration): IO[Unit] =
    for
      now     <- clock.realTimeInstant
      evicted <- repo.evictIdle(now, maxIdle)
      _       <- evicted.traverse_(hub.remove)
      _       <- evicted.traverse_(id => log.info(s"Game evicted gameId=${id.value}"))
    yield ()

  private def open(host: PlayerName): IO[Joined] =
    for
      id       <- ids.gameId
      playerId <- ids.playerId
      code     <- freeJoinCode
      token    <- ids.token
      now      <- clock.realTimeInstant
      game = Game.create(id, code, Player(playerId, host))
      _ <- repo.insert(StoredGame(game, Map(token -> playerId), now))
      _ <- hub.publish(id, game)
      _ <- log.info(s"Game created gameId=${id.value}")
    yield Joined(id, code, playerId, token)

  // Collisions are rare (32^6 codes), so simply draw again.
  private def freeJoinCode: IO[JoinCode] =
    ids.joinCode.flatMap(code => repo.idFor(code).flatMap(_.fold(IO.pure(code))(_ => freeJoinCode)))

  private def enter(id: GameId, who: PlayerName): IO[Either[AppError, Joined]] =
    (ids.playerId, ids.token).tupled.flatMap((playerId, token) =>
      transact(id) { stored =>
        stored.game
          .join(Player(playerId, who))
          .bimap(
            AppError.Domain(_),
            g =>
              (
                stored.copy(game = g, tokens = stored.tokens.updated(token, playerId)),
                Joined(id, g.joinCode, playerId, token),
              ),
          )
      }
    )

  private def write(id: GameId, token: PlayerToken)(
      transition: (Game, PlayerId) => Either[DomainError, Game]
  ): IO[Either[AppError, Game]] =
    transact(id) { stored =>
      for
        by   <- authorize(stored, token)
        next <- transition(stored.game, by).leftMap(AppError.Domain(_))
      yield (stored.copy(game = next), (stored.game, next))
    }.flatTap(_.traverse_(logLifecycle(id))).map(_.map(_._2))

  /**
   * Runs `step` under the game's lock. On success the new state is stamped, published and stored; on failure
   * nothing changes, not even `lastTouched`.
   */
  private def transact[A](id: GameId)(
      step: StoredGame => Either[AppError, (StoredGame, A)]
  ): IO[Either[AppError, A]] =
    repo
      .modify(id) { stored =>
        step(stored) match
          case Left(e)          => IO.pure((stored, Left(e)))
          case Right((next, a)) =>
            (clock.realTimeInstant, hub.publish(id, next.game)).mapN((now, _) =>
              (next.copy(lastTouched = now), Right(a))
            )
      }
      .map(_.getOrElse(Left(AppError.UnknownGame)))

  private def authorize(stored: StoredGame, token: PlayerToken): Either[AppError, PlayerId] =
    stored.tokens.get(token).toRight(AppError.Unauthorized)

  private def logLifecycle(id: GameId)(before: Game, after: Game): IO[Unit] =
    // Only forward moves are lifecycle events; undoing out of Finished is not.
    val forward = before.ordinal < after.ordinal
    after match
      case _: Game.Lobby      => IO.unit
      case _: Game.InProgress => IO.whenA(forward)(log.info(s"Game started gameId=${id.value}"))
      case _: Game.Finished   => IO.whenA(forward)(log.info(s"Game finished gameId=${id.value}"))
      case _: Game.Cancelled  => IO.whenA(forward)(log.info(s"Game cancelled gameId=${id.value}"))
end GameService
