package yams.server.routes

import yams.core.*
import yams.server.*
import yams.server.json.*
import yams.server.json.Codecs.given

import cats.effect.IO
import fs2.Pipe
import fs2.Stream
import io.circe.syntax.*
import org.http4s.*
import org.http4s.dsl.io.*
import org.http4s.server.websocket.WebSocketBuilder2
import org.http4s.websocket.WebSocketFrame

import java.util.UUID
import scala.util.Try

/** Live game updates over WebSocket, mounted under `/api/v1`. */
object LiveRoutes:

  /**
   * `GET /api/v1/games/{id}/live?token=...`. The token is a query parameter because browsers cannot set
   * headers on WebSocket requests. Unknown game or token is refused with the usual error body before the
   * upgrade. Each frame is a `GameView` as JSON text; frames from the client are ignored.
   */
  def apply(service: GameService, ws: WebSocketBuilder2[IO]): HttpRoutes[IO] =
    HttpRoutes.of[IO]:
      case GET -> Root / "api" / "v1" / "games" / id / "live" :? TokenParam(token) =>
        val gameId = Try(UUID.fromString(id)).toOption.map(GameId(_))
        (gameId, token) match
          case (None, _)          => IO.pure(ErrorMapping.toResponse(AppError.UnknownGame))
          case (_, None)          => IO.pure(ErrorMapping.toResponse(AppError.Unauthorized))
          case (Some(g), Some(t)) =>
            service.live(g, PlayerToken(t)).flatMap:
              case Left(e)       => IO.pure(ErrorMapping.toResponse(e))
              case Right(stream) => ws.build(frames(stream), ignoreIncoming)

  private object TokenParam extends OptionalQueryParamDecoderMatcher[String]("token")

  private def frames(games: Stream[IO, Game]): Stream[IO, WebSocketFrame] =
    games.map(g => WebSocketFrame.Text(GameView.from(g).asJson.noSpaces))

  private val ignoreIncoming: Pipe[IO, WebSocketFrame, Unit] = _.drain
end LiveRoutes
