package yams.server

import yams.core.*

import cats.effect.Deferred
import cats.effect.IO
import cats.effect.Ref
import cats.syntax.all.*
import fs2.Stream
import fs2.concurrent.SignallingRef

/** Fans out each game's latest state to its live subscribers. */
trait GameHub:

  /** Makes `g` the latest state of game `id`; never waits for subscribers. */
  def publish(id: GameId, g: Game): IO[Unit]

  /**
   * The latest published state first, then each later one. A subscriber that falls behind skips intermediate
   * states and gets the newest. Empty if nothing was published for `id`; ends when `id` is removed.
   */
  def subscribe(id: GameId): Stream[IO, Game]

  /** Forgets game `id` and ends its subscriptions. */
  def remove(id: GameId): IO[Unit]

object GameHub:

  /** A hub with no games. */
  val make: IO[GameHub] = Ref[IO].of(Map.empty[GameId, Channel]).map(Signalling(_))

  /*
   * One SignallingRef per game rather than a Topic: a Topic blocks publishers when any subscriber's queue
   * is full, so one stalled phone would stall scoring for everyone. Every update is a full snapshot, so
   * keeping only the latest per subscriber loses nothing a client needs, and `discrete` emits the current
   * value on subscription, which closes the read-then-subscribe gap.
   */
  final private case class Channel(latest: SignallingRef[IO, Option[Game]], closed: Deferred[IO, Unit])

  final private class Signalling(channels: Ref[IO, Map[GameId, Channel]]) extends GameHub:

    def publish(id: GameId, g: Game): IO[Unit] = channel(id).flatMap(_.latest.set(Some(g)))

    def subscribe(id: GameId): Stream[IO, Game] =
      Stream.eval(channels.get.map(_.get(id))).flatMap {
        case Some(ch) => ch.latest.discrete.unNone.interruptWhen(ch.closed.get.attempt)
        case None     => Stream.empty
      }

    def remove(id: GameId): IO[Unit] =
      channels.modify(m => (m.removed(id), m.get(id))).flatMap(_.traverse_(_.closed.complete(()).void))

    private def channel(id: GameId): IO[Channel] =
      channels.get.map(_.get(id)).flatMap(_.fold(open(id))(IO.pure))

    // Two first publishes may race; the loser's fresh channel is discarded.
    private def open(id: GameId): IO[Channel] =
      (SignallingRef[IO].of(Option.empty[Game]), Deferred[IO, Unit]).mapN(Channel(_, _)).flatMap(fresh =>
        channels.modify(m => m.get(id).fold((m.updated(id, fresh), fresh))(existing => (m, existing)))
      )
end GameHub
