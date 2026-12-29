package yams.server.json

import yams.core.*

import io.circe.*

import java.util.UUID
import scala.util.Try

/** Circe codecs of the wire types; they live here so `core` stays free of JSON. */
object Codecs:

  /**
   * `ThreeOfAKind` is written `THREE_OF_A_KIND`. Spelled out rather than derived from the case name, so
   * renaming a case cannot silently change the API and the JVM's locale plays no part.
   */
  def categoryName(c: Category): String = c match
    case Category.Ones          => "ONES"
    case Category.Twos          => "TWOS"
    case Category.Threes        => "THREES"
    case Category.Fours         => "FOURS"
    case Category.Fives         => "FIVES"
    case Category.Sixes         => "SIXES"
    case Category.ThreeOfAKind  => "THREE_OF_A_KIND"
    case Category.FourOfAKind   => "FOUR_OF_A_KIND"
    case Category.FullHouse     => "FULL_HOUSE"
    case Category.SmallStraight => "SMALL_STRAIGHT"
    case Category.LargeStraight => "LARGE_STRAIGHT"
    case Category.Yams          => "YAMS"
    case Category.Chance        => "CHANCE"

  /** A category as its JSON string. */
  def categoryJson(c: Category): Json = Json.fromString(categoryName(c))

  private val byName: Map[String, Category] = Category.values.toList.map(c => categoryName(c) -> c).toMap

  given Encoder[Category] = Encoder.encodeString.contramap(categoryName)
  given Decoder[Category] =
    Decoder.decodeString.emap(s => byName.get(s).toRight(s"Unknown category"))

  given Decoder[PlayerId] = Decoder.decodeUUID.map(PlayerId(_))

  // No player has the nil UUID: the ids handed out are random ones.
  private val nobody = PlayerId(new UUID(0L, 0L))

  /**
   * The id of the player a command is about. A malformed one reads as an id nobody has, so the rules answer
   * it like any other player who is not in the game, after the same checks.
   */
  def targetId(raw: String): PlayerId = Try(UUID.fromString(raw)).fold(_ => nobody, PlayerId(_))

  given Decoder[ReorderRequest] = Decoder.forProduct2("playerIds", "seen")(
    (order: Vector[String], seen: Vector[String]) => ReorderRequest(order.map(targetId), seen.map(targetId))
  )

  given Decoder[AddPlayerRequest] = Decoder.forProduct1("playerName")(AddPlayerRequest.apply)

  given Decoder[CreateGameRequest] = Decoder.forProduct1("playerName")(CreateGameRequest.apply)
  given Decoder[JoinGameRequest]   = Decoder.forProduct2("joinCode", "playerName")(JoinGameRequest.apply)
  given Decoder[UndoRequest]       = Decoder.forProduct1("playerId")(UndoRequest.apply)
  given Decoder[RewindRequest]     = Decoder.forProduct2("to", "latest")(RewindRequest.apply)

  // Flat fields of a score's body. Apps from before catching up send none of them: a turn, unchecked.
  private val entry: Decoder[Entry] =
    Decoder.forProduct3("catchUp", "round", "owed")(
      (catchUp: Option[Boolean], round: Option[Int], owed: Option[Int]) =>
        if catchUp.contains(true) then Entry.CatchUp(owed) else Entry.Turn(round)
    )

  given Decoder[ScoreRequest] = Decoder.instance: c =>
    for
      playerId <- c.get[PlayerId]("playerId")
      category <- c.get[Category]("category")
      points   <- c.get[Int]("points")
      as       <- entry(c)
    yield ScoreRequest(playerId, category, points, as)

  given Decoder[ExtraYamsRequest] = Decoder.instance: c =>
    for
      playerId <- c.get[PlayerId]("playerId")
      crossOut <- c.get[Category]("crossOut")
      as       <- entry(c)
    yield ExtraYamsRequest(playerId, crossOut, as)

  given Decoder[CorrectionRequest] = Decoder.instance: c =>
    for
      playerId <- c.get[PlayerId]("playerId")
      category <- c.get[Category]("category")
      seen     <- c.get[Int]("seen")
      points   <- present[Option[Int]](c, "points")
    yield CorrectionRequest(playerId, category, seen, points)

  /** Circe reads an absent field as `None`, which for a correction would mean "delete". */
  private def present[A: Decoder](c: HCursor, field: String): Decoder.Result[A] =
    val at = c.downField(field)
    if at.succeeded then at.as[A] else Left(DecodingFailure("Missing required field", at.history))

  given Encoder[JoinedResponse] = Encoder.AsObject.derived
  given Encoder[ErrorBody]      = Encoder.AsObject.derived
  given Encoder[PlayerView]     = Encoder.AsObject.derived
  given Encoder[ExtraYamsView]  = Encoder.AsObject.derived

  given Encoder[SheetView] = Encoder.AsObject.instance(s =>
    JsonObject(
      "playerId"   -> Encoder[UUID].apply(s.playerId),
      "boxes"      -> Json.fromFields(s.boxes.map((c, p) => categoryName(c) -> Json.fromInt(p))),
      "extraYams"  -> Encoder[Option[ExtraYamsView]].apply(s.extraYams),
      "upperTotal" -> Json.fromInt(s.upperTotal),
      "bonus"      -> Json.fromInt(s.bonus),
      "lowerTotal" -> Json.fromInt(s.lowerTotal),
      "total"      -> Json.fromInt(s.total),
      "owed"       -> Json.fromInt(s.owed),
    )
  )

  // Only the fields that apply to the action's type are written.
  given Encoder[LastActionView] = withoutNulls(Encoder.AsObject.derived[LastActionView])
  given Encoder[MoveView]       = withoutNulls(Encoder.AsObject.derived[MoveView])

  given Encoder[GameView] = Encoder.AsObject.derived

  given Encoder[StandingView]   = Encoder.AsObject.derived
  given Encoder[ResultResponse] = Encoder.AsObject.derived

  private def withoutNulls[A](encoder: Encoder.AsObject[A]): Encoder.AsObject[A] =
    encoder.mapJsonObject(_.filter((_, v) => !v.isNull))
end Codecs
