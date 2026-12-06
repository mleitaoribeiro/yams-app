package yams.server.json

import yams.core.*

import io.circe.*

/** Circe codecs of the wire types; they live here so `core` stays free of JSON. */
object Codecs:

  /** `ThreeOfAKind` is written `THREE_OF_A_KIND`. */
  def categoryName(c: Category): String =
    c.toString.replaceAll("(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", "_").toUpperCase

  /** A category as its JSON string. */
  def categoryJson(c: Category): Json = Json.fromString(categoryName(c))

  private val byName: Map[String, Category] = Category.values.toList.map(c => categoryName(c) -> c).toMap

  given Encoder[Category] = Encoder.encodeString.contramap(categoryName)
  given Decoder[Category] =
    Decoder.decodeString.emap(s => byName.get(s).toRight(s"Unknown category"))

  given Decoder[PlayerId] = Decoder.decodeUUID.map(PlayerId(_))

  given Decoder[CreateGameRequest] = Decoder.forProduct1("playerName")(CreateGameRequest.apply)
  given Decoder[JoinGameRequest]   = Decoder.forProduct2("joinCode", "playerName")(JoinGameRequest.apply)
  given Decoder[ScoreRequest]      = Decoder.forProduct3("playerId", "category", "points")(ScoreRequest.apply)
  given Decoder[ExtraYamsRequest]  = Decoder.forProduct2("playerId", "crossOut")(ExtraYamsRequest.apply)
  given Decoder[UndoRequest]       = Decoder.forProduct1("playerId")(UndoRequest.apply)

  given Encoder[JoinedResponse] = Encoder.AsObject.derived
  given Encoder[ErrorBody]      = Encoder.AsObject.derived
  given Encoder[PlayerView]     = Encoder.AsObject.derived
  given Encoder[ExtraYamsView]  = Encoder.AsObject.derived

  given Encoder[SheetView] = Encoder.AsObject.instance(s =>
    JsonObject(
      "playerId"   -> Encoder[java.util.UUID].apply(s.playerId),
      "boxes"      -> Json.fromFields(s.boxes.map((c, p) => categoryName(c) -> Json.fromInt(p))),
      "extraYams"  -> Encoder[Option[ExtraYamsView]].apply(s.extraYams),
      "upperTotal" -> Json.fromInt(s.upperTotal),
      "bonus"      -> Json.fromInt(s.bonus),
      "lowerTotal" -> Json.fromInt(s.lowerTotal),
      "total"      -> Json.fromInt(s.total),
    )
  )

  // Only the fields that apply to the action's type are written.
  given Encoder[LastActionView] =
    Encoder.AsObject.derived[LastActionView].mapJsonObject(_.filter((_, v) => !v.isNull))

  given Encoder[GameView] = Encoder.AsObject.derived

  given Encoder[StandingView]   = Encoder.AsObject.derived
  given Encoder[ResultResponse] = Encoder.AsObject.derived
end Codecs
