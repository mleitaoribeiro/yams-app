package yams.server

import yams.core.*

import cats.effect.IO
import cats.effect.Ref

import java.util.UUID

/** Deterministic ids for tests: every call draws the next number from one shared counter. */
object TestIdSource:

  /** A fresh source whose counter starts at 1. */
  def make: IO[IdSource] = Ref[IO].of(0L).map(counter => Counted(counter))

  final private class Counted(counter: Ref[IO, Long]) extends IdSource:
    private val next: IO[Long] = counter.updateAndGet(_ + 1)

    def gameId: IO[GameId]     = next.map(n => GameId(new UUID(1L, n)))
    def playerId: IO[PlayerId] = next.map(n => PlayerId(new UUID(2L, n)))
    def token: IO[PlayerToken] = next.map(n => PlayerToken(s"token-$n"))
    def joinCode: IO[JoinCode] =
      next.flatMap(n =>
        IO.fromEither(JoinCode.parse(codeFor(n)).left.map(e => IllegalStateException(e.toString)))
      )

    // Writes n in base 32 over the join-code alphabet, padded to the code length.
    private def codeFor(n: Long): String =
      val base   = JoinCode.Alphabet.length.toLong
      val digits = (0 until JoinCode.Length).map(i =>
        JoinCode.Alphabet((n / math.pow(base.toDouble, i.toDouble).toLong % base).toInt)
      )
      digits.reverse.mkString
