package yams.core

import cats.Eq

import java.util.UUID

/** Identifies one shared game. */
opaque type GameId = UUID

object GameId:

  /** Wraps an already generated UUID. */
  def apply(uuid: UUID): GameId = uuid

  given Eq[GameId] = Eq.fromUniversalEquals

  extension (id: GameId)
    /** The underlying UUID. */
    def value: UUID = id

/** Identifies one player inside a game. */
opaque type PlayerId = UUID

object PlayerId:

  /** Wraps an already generated UUID. */
  def apply(uuid: UUID): PlayerId = uuid

  given Eq[PlayerId] = Eq.fromUniversalEquals

  extension (id: PlayerId)
    /** The underlying UUID. */
    def value: UUID = id

/** The short code players type to join a game; always upper case and drawn from [[JoinCode.Alphabet]]. */
opaque type JoinCode = String

object JoinCode:

  /** Characters a code may contain; visually ambiguous ones (0, O, 1, I) are left out. */
  val Alphabet: String = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

  /** Number of characters in a code. */
  val Length: Int = 6

  /** Trims and upper-cases `raw`, then checks length and alphabet; the error carries `raw` unchanged. */
  def parse(raw: String): Either[DomainError, JoinCode] =
    val normalized = raw.trim.toUpperCase(java.util.Locale.ROOT)
    Either.cond(
      normalized.length == Length && normalized.forall(Alphabet.contains(_)),
      normalized,
      DomainError.InvalidJoinCode(raw),
    )

  given Eq[JoinCode] = Eq.fromUniversalEquals

  extension (code: JoinCode)
    /** The normalized code. */
    def value: String = code

/**
 * A player's display name, trimmed, 1 to [[PlayerName.MaxLength]] characters long and free of control
 * characters (they would break the printed result table).
 */
opaque type PlayerName = String

object PlayerName:

  /** Longest accepted name. */
  val MaxLength: Int = 20

  /** Trims `raw` and checks its length and characters; the error carries `raw` unchanged. */
  def parse(raw: String): Either[DomainError, PlayerName] =
    val trimmed = raw.trim
    Either.cond(
      trimmed.nonEmpty && trimmed.length <= MaxLength && !trimmed.exists(Character.isISOControl),
      trimmed,
      DomainError.InvalidPlayerName(raw),
    )

  given Eq[PlayerName] = Eq.fromUniversalEquals

  extension (name: PlayerName)
    /** The trimmed name. */
    def value: String = name

    /** True when both names are equal ignoring case; names must be unique this way within a game. */
    def sameAs(other: PlayerName): Boolean = name.equalsIgnoreCase(other)
