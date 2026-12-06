package yams.server.routes

import yams.core.*
import yams.server.*
import yams.server.json.*
import yams.server.json.Codecs.given

import cats.effect.IO
import cats.syntax.all.*
import io.circe.CursorOp
import io.circe.Decoder
import io.circe.DecodingFailure
import io.circe.Json
import io.circe.parser
import org.http4s.*
import org.http4s.circe.CirceEntityEncoder.*
import org.http4s.dsl.io.*

import java.util.UUID
import org.typelevel.ci.*
import org.typelevel.log4cats.Logger
import scala.util.Try

/** The REST endpoints of a game, mounted under `/api/v1`. Live updates are served elsewhere. */
object GameRoutes:

  private val TokenHeader = ci"X-Player-Token"

  /** Routes over `service`; any unexpected failure is logged once and becomes a generic 500. */
  def apply(service: GameService)(using log: Logger[IO]): HttpRoutes[IO] =
    HttpRoutes.of[IO](handler(service).andThen(safely))

  private def handler(service: GameService): PartialFunction[Request[IO], IO[Response[IO]]] =
    case req @ POST -> Root / "api" / "v1" / "games" =>
      decode[CreateGameRequest](req).flatMap:
        case Left(bad) => IO.pure(bad)
        case Right(b)  => service.create(b.playerName).map(joined(Status.Created))
    case req @ POST -> Root / "api" / "v1" / "games" / "join" =>
      decode[JoinGameRequest](req).flatMap:
        case Left(bad) => IO.pure(bad)
        case Right(b)  => service.join(b.joinCode, b.playerName).map(joined(Status.Ok))
    case req @ POST -> Root / "api" / "v1" / "games" / id / "start" =>
      member(req, id)((game, token) => service.start(game, token).map(snapshot))
    case req @ GET -> Root / "api" / "v1" / "games" / id =>
      member(req, id)((game, token) => service.view(game, token).map(snapshot))
    case req @ GET -> Root / "api" / "v1" / "games" / id / "result" =>
      member(req, id)((game, token) => service.result(game, token).map(result(wantsText(req))))
    case req @ POST -> Root / "api" / "v1" / "games" / id / "scores" =>
      member(req, id): (game, token) =>
        decode[ScoreRequest](req).flatMap:
          case Left(bad) => IO.pure(bad)
          case Right(b)  => service.score(game, token, b.playerId, b.category, b.points).map(snapshot)
    case req @ POST -> Root / "api" / "v1" / "games" / id / "extra-yams" =>
      member(req, id): (game, token) =>
        decode[ExtraYamsRequest](req).flatMap:
          case Left(bad) => IO.pure(bad)
          case Right(b)  => service.extraYams(game, token, b.playerId, b.crossOut).map(snapshot)
    case req @ POST -> Root / "api" / "v1" / "games" / id / "undo" =>
      member(req, id): (game, token) =>
        decode[UndoRequest](req).flatMap:
          case Left(bad) => IO.pure(bad)
          case Right(b)  => service.undo(game, token, b.playerId).map(snapshot)
  end handler

  /** Resolves the game id and token of a request, answering 404/401 when they are missing or malformed. */
  private def member(req: Request[IO], rawId: String)(
      run: (GameId, PlayerToken) => IO[Response[IO]]
  ): IO[Response[IO]] =
    val gameId = Try(UUID.fromString(rawId)).toOption.map(GameId(_))
    val token  = req.headers.get(TokenHeader).map(h => PlayerToken(h.head.value))
    (gameId, token) match
      case (None, _)          => IO.pure(ErrorMapping.toResponse(AppError.UnknownGame))
      case (_, None)          => IO.pure(ErrorMapping.toResponse(AppError.Unauthorized))
      case (Some(g), Some(t)) => run(g, t)

  private def snapshot(result: Either[AppError, Game]): Response[IO] =
    result.fold(ErrorMapping.toResponse, g => Response[IO](Status.Ok).withEntity(GameView.from(g)))

  /** Only a finished game has a result; the other states cannot come out of a successful `result`. */
  private def result(asText: Boolean)(outcome: Either[AppError, (Game, List[Standing])]): Response[IO] =
    outcome match
      case Left(e)                         => ErrorMapping.toResponse(e)
      case Right((game: Game.Finished, s)) =>
        if asText then
          Response[IO](Status.Ok)
            .withEntity(ResultText.render(game, s))(using EntityEncoder.stringEncoder[IO])
            .withContentType(headers.`Content-Type`(MediaType.text.plain, Charset.`UTF-8`))
        else Response[IO](Status.Ok).withEntity(ResultResponse.from(game, s))
      case Right((_: Game.Lobby | _: Game.InProgress, _)) =>
        ErrorMapping.toResponse(AppError.Domain(DomainError.GameNotFinished))

  /** True when the client asked for `text/plain` (or `text/*`); `*/*` and anything else get JSON. */
  private def wantsText(req: Request[IO]): Boolean =
    req.headers
      .get[headers.Accept]
      .exists(_.values.exists(r =>
        r.mediaRange.mainType == "text" && r.mediaRange.satisfiedBy(MediaType.text.plain)
      ))

  private def joined(status: Status)(result: Either[AppError, Joined]): Response[IO] =
    result.fold(
      ErrorMapping.toResponse,
      j =>
        Response[IO](status).withEntity(
          JoinedResponse(j.gameId.value, j.joinCode.value, j.playerId.value, j.token.value)
        ),
    )

  /** Parses the body; on failure the 400 names the offending field, never an exception message. */
  private def decode[A: Decoder](req: Request[IO]): IO[Either[Response[IO], A]] =
    req.bodyText.compile.string.map: text =>
      parser
        .parse(text)
        .leftMap(_ => ErrorMapping.invalidRequest(Json.obj("reason" -> Json.fromString("MALFORMED_JSON"))))
        .flatMap(_.as[A].leftMap(f => ErrorMapping.invalidRequest(failureDetails(f))))

  private def failureDetails(f: DecodingFailure): Json =
    val field = CursorOp.opsToPath(f.history).stripPrefix(".")
    Json.obj(
      "reason" -> Json.fromString("INVALID_FIELD"),
      "field"  -> Json.fromString(field),
    )

  // The edge: the only place that catches everything, logs it once and hides it from the client.
  private def safely(io: IO[Response[IO]])(using log: Logger[IO]): IO[Response[IO]] =
    io.handleErrorWith(t =>
      log.error(t)("Unexpected failure while handling request").as(ErrorMapping.internalError)
    )
end GameRoutes
