package yams.server

import yams.core.*
import yams.server.json.*
import yams.server.json.Codecs.given

import cats.effect.IO
import io.circe.Json
import org.http4s.Response
import org.http4s.Status
import org.http4s.circe.CirceEntityEncoder.*

/** Turns every refusal into a status and a stable machine code; no message text ever reaches a client. */
object ErrorMapping:

  /** The HTTP response for a refused service call. */
  def toResponse(e: AppError): Response[IO] = e match
    case AppError.Domain(d)    => domain(d)
    case AppError.UnknownGame  => reply(Status.NotFound, "UNKNOWN_GAME")
    case AppError.Unauthorized => reply(Status.Unauthorized, "UNAUTHORIZED")

  /** A 400 whose `details` say which part of the request was wrong. */
  def invalidRequest(details: Json): Response[IO] = reply(Status.BadRequest, "INVALID_REQUEST", details)

  /** No route matches the request's method and path. */
  def notFound: Response[IO] = reply(Status.NotFound, "NOT_FOUND")

  /** The request body is longer than `maxBytes`. */
  def payloadTooLarge(maxBytes: Long): Response[IO] =
    reply(Status.PayloadTooLarge, "PAYLOAD_TOO_LARGE", Json.obj("maxBytes" -> Json.fromLong(maxBytes)))

  /** The generic 500 for bugs and infrastructure failures. */
  def internalError: Response[IO] = reply(Status.InternalServerError, "INTERNAL_ERROR")

  private def reply(status: Status, code: String, details: Json = Json.obj()): Response[IO] =
    Response[IO](status).withEntity(ErrorBody(code, details))

  private def domain(e: DomainError): Response[IO] = e match
    case DomainError.InvalidPoints(category, value) =>
      reply(
        Status.UnprocessableContent,
        "INVALID_POINTS",
        Json.obj("category" -> Codecs.categoryJson(category), "value" -> Json.fromInt(value)),
      )
    case DomainError.CategoryAlreadyFilled(category) =>
      reply(Status.Conflict, "CATEGORY_ALREADY_FILLED", Json.obj("category" -> Codecs.categoryJson(category)))
    case DomainError.ExtraYamsNotAllowed  => reply(Status.UnprocessableContent, "EXTRA_YAMS_NOT_ALLOWED")
    case DomainError.InvalidPlayerName(_) => reply(Status.BadRequest, "INVALID_PLAYER_NAME")
    case DomainError.InvalidJoinCode(_)   => reply(Status.BadRequest, "INVALID_JOIN_CODE")
    case DomainError.NameTaken(_)         => reply(Status.Conflict, "NAME_TAKEN")
    case DomainError.GameFull             => reply(Status.Conflict, "GAME_FULL")
    case DomainError.GameAlreadyStarted   => reply(Status.Conflict, "GAME_ALREADY_STARTED")
    case DomainError.NotHost              => reply(Status.Forbidden, "NOT_HOST")
    case DomainError.GameNotStarted       => reply(Status.Conflict, "GAME_NOT_STARTED")
    case DomainError.GameFinished         => reply(Status.Conflict, "GAME_FINISHED")
    case DomainError.GameCancelled        => reply(Status.Conflict, "GAME_CANCELLED")
    case DomainError.GameNotFinished      => reply(Status.Conflict, "GAME_NOT_FINISHED")
    case DomainError.StaleTurn            => reply(Status.Conflict, "STALE_TURN")
    case DomainError.UnknownPlayer        => reply(Status.Unauthorized, "UNKNOWN_PLAYER")
    case DomainError.NothingToUndo        => reply(Status.Conflict, "NOTHING_TO_UNDO")
    case DomainError.StalePlayers         => reply(Status.Conflict, "STALE_PLAYERS")
    case DomainError.PlayerNotRemovable   => reply(Status.Conflict, "PLAYER_NOT_REMOVABLE")
    case DomainError.CorrectionNotAllowed(category) =>
      reply(
        Status.UnprocessableContent,
        "CORRECTION_NOT_ALLOWED",
        Json.obj("category" -> Codecs.categoryJson(category)),
      )
end ErrorMapping
