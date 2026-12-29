package yams.server

import yams.core.*
import yams.server.json.GameView

import io.circe.Json
import io.circe.syntax.*
import org.http4s.Status
import org.http4s.circe.CirceEntityDecoder.*

import java.util.UUID
import munit.CatsEffectSuite

/** How corrections look on the wire. */
class CorrectionWireSuite extends CatsEffectSuite:

  private def ok[A](e: Either[DomainError, A]): A = e.fold(err => fail(s"unexpected: $err"), identity)

  test("CORRECTION_NOT_ALLOWED is a 422 naming the box"):
    val refused  = AppError.Domain(DomainError.CorrectionNotAllowed(Category.FourOfAKind))
    val response = ErrorMapping.toResponse(refused)
    response
      .as[Json]
      .map: body =>
        val details = Json.obj("category" -> "FOUR_OF_A_KIND".asJson)
        assertEquals(response.status, Status.UnprocessableContent)
        assertEquals(body, Json.obj("code" -> "CORRECTION_NOT_ALLOWED".asJson, "details" -> details))

  test("PLAYER_NOT_REMOVABLE is a 409"):
    val response = ErrorMapping.toResponse(AppError.Domain(DomainError.PlayerNotRemovable))
    response
      .as[Json]
      .map: body =>
        assertEquals(response.status, Status.Conflict)
        assertEquals(body, Json.obj("code" -> "PLAYER_NOT_REMOVABLE".asJson, "details" -> Json.obj()))

  test("lastAction is null while the latest move is a correction"):
    val host      = Player(PlayerId(new UUID(0L, 1L)), ok(PlayerName.parse("Ana")))
    val lobby     = Game.create(GameId(new UUID(1L, 1L)), ok(JoinCode.parse("K7P2QX")), host)
    val scored    = ok(ok(lobby.start(host.id)).score(host.id, host.id, Category.Sixes, 18))
    val corrected = ok(scored.correct(host.id, host.id, Category.Sixes, 18, Some(12)))
    assertEquals(GameView.from(scored).lastAction.map(_.`type`), Some("SCORED"))
    assertEquals(GameView.from(corrected).lastAction, None)
end CorrectionWireSuite
