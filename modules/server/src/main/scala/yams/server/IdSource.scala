package yams.server

import yams.core.*

import cats.effect.IO
import cats.effect.std.SecureRandom
import cats.effect.std.UUIDGen
import cats.syntax.all.*

import java.util.Base64

/** Produces fresh identifiers and secrets; injected so tests can be deterministic. */
trait IdSource:
  def gameId: IO[GameId]
  def playerId: IO[PlayerId]
  def joinCode: IO[JoinCode]
  def token: IO[PlayerToken]

object IdSource:

  private val TokenBytes = 32

  /** Cryptographically random codes and tokens, random UUIDs for ids. */
  val live: IO[IdSource] = SecureRandom.javaSecuritySecureRandom[IO].map(Live(_))

  final private class Live(random: SecureRandom[IO]) extends IdSource:
    private val uuids: UUIDGen[IO] =
      given SecureRandom[IO] = random
      UUIDGen.fromSecureRandom[IO]

    def gameId: IO[GameId]     = uuids.randomUUID.map(GameId(_))
    def playerId: IO[PlayerId] = uuids.randomUUID.map(PlayerId(_))

    def joinCode: IO[JoinCode] =
      Vector
        .fill(JoinCode.Length)(random.nextIntBounded(JoinCode.Alphabet.length).map(JoinCode.Alphabet(_)))
        .sequence
        .flatMap(chars =>
          // Unreachable: every character comes from the alphabet and the length is fixed.
          IO.fromEither(JoinCode.parse(chars.mkString).leftMap(e => IllegalStateException(e.toString)))
        )

    def token: IO[PlayerToken] =
      random.nextBytes(TokenBytes).map(b =>
        PlayerToken(Base64.getUrlEncoder.withoutPadding.encodeToString(b))
      )
