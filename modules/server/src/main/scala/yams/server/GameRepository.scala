package yams.server

import yams.core.*

import cats.effect.IO

import java.time.Instant
import scala.concurrent.duration.FiniteDuration

/** Where games live. Writes to one game are serialized; different games do not contend. */
trait GameRepository:

  /** Stores a new game and indexes its join code. */
  def insert(g: StoredGame): IO[Unit]

  def get(id: GameId): IO[Option[StoredGame]]

  def idFor(code: JoinCode): IO[Option[GameId]]

  /**
   * Atomically replaces the game with the first result of `f`; `f` runs while holding that game's lock, so
   * effects in it (publishing) happen in write order. Once started it is not cancelable, so a cancelled
   * caller can never leave an effect of `f` (a published state) without the matching stored state. `None`
   * when the game does not exist.
   */
  def modify[A](id: GameId)(f: StoredGame => IO[(StoredGame, A)]): IO[Option[A]]

  /** Removes every game last touched more than `maxIdle` before `now`; returns the removed ids. */
  def evictIdle(now: Instant, maxIdle: FiniteDuration): IO[List[GameId]]
