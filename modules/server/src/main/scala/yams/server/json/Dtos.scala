package yams.server.json

import yams.core.*

import java.util.UUID

/*
 * Wire shapes of the REST API. They are deliberately separate from the domain types: the JSON contract can
 * only change on purpose. They form one cohesive boundary set, hence one file.
 */

/** `POST /games`. */
final case class CreateGameRequest(playerName: String)

/** `POST /games/join`. */
final case class JoinGameRequest(joinCode: String, playerName: String)

/** `POST /games/{id}/scores`; `playerId` is the player whose turn the sender sees. */
final case class ScoreRequest(playerId: PlayerId, category: Category, points: Int)

/** `POST /games/{id}/extra-yams`; `playerId` is the player whose turn the sender sees. */
final case class ExtraYamsRequest(playerId: PlayerId, crossOut: Category)

/** `POST /games/{id}/undo`; `playerId` is the player whose action the sender sees as the most recent. */
final case class UndoRequest(playerId: PlayerId)

/** What creating or joining returns; `playerToken` is the secret for every later call. */
final case class JoinedResponse(gameId: UUID, joinCode: String, playerId: UUID, playerToken: String)

/** `{ "code": "...", "details": {...} }`: the body of every error. */
final case class ErrorBody(code: String, details: io.circe.Json)

/** A player as listed in a game. */
final case class PlayerView(id: UUID, name: String)

/** The extra Yams of a sheet: the box it crossed out. */
final case class ExtraYamsView(crossOut: Category)

/** One player's column; `boxes` lists the filled boxes only, in sheet order. */
final case class SheetView(
    playerId: UUID,
    boxes: List[(Category, Int)],
    extraYams: Option[ExtraYamsView],
    upperTotal: Int,
    bonus: Int,
    lowerTotal: Int,
    total: Int,
)

/** The most recent score or extra Yams; only the fields of its `type` are present. */
final case class LastActionView(
    `type`: String,
    playerId: UUID,
    enteredBy: UUID,
    category: Option[Category],
    points: Option[Int],
    crossOut: Option[Category],
)

/** The full snapshot of a game, as every player sees it. Never contains tokens. */
final case class GameView(
    id: UUID,
    joinCode: String,
    status: String,
    hostId: UUID,
    players: List[PlayerView],
    currentPlayerId: Option[UUID],
    sheets: List[SheetView],
    lastAction: Option[LastActionView],
)

object GameView:

  /** Maps a game to its wire snapshot; sheets follow turn order. */
  def from(game: Game): GameView = game match
    case g: Game.Lobby      => view(g, "LOBBY", g.hostId)
    case g: Game.InProgress => view(g, "IN_PROGRESS", g.hostId)
    case g: Game.Finished   => view(g, "FINISHED", g.hostId)
    case g: Game.Cancelled  => view(g, "CANCELLED", g.hostId)

  private def view(game: Game, status: String, host: PlayerId): GameView =
    GameView(
      id = game.id.value,
      joinCode = game.joinCode.value,
      status = status,
      hostId = host.value,
      players = game.players.toList.map(p => PlayerView(p.id.value, p.name.value)),
      currentPlayerId = game.currentPlayer.map(_.id.value),
      sheets = game.play.toList.flatMap(sheetViews),
      lastAction = game.play.flatMap(_.latest).flatMap(lastView),
    )

  private def sheetViews(play: Play): List[SheetView] =
    play.players.toList.map(p => sheetView(p.id, play.board.sheetOf(p.id)))

  private def sheetView(id: PlayerId, sheet: ScoreSheet): SheetView =
    SheetView(
      playerId = id.value,
      boxes = Category.values.toList.flatMap(c => sheet.get(c).map(p => (c, p.value))),
      extraYams = sheet.extraYams.map(ExtraYamsView(_)),
      upperTotal = sheet.upperTotal,
      bonus = sheet.bonus,
      lowerTotal = sheet.lowerTotal,
      total = sheet.total,
    )

  /** `None` for a correction, which apps that read `lastAction` cannot describe. */
  private def lastView(last: Move): Option[LastActionView] =
    last.action match
      case Action.Scored(category, points) =>
        Some(
          LastActionView(
            "SCORED",
            last.player.value,
            last.enteredBy.value,
            Some(category),
            Some(points.value),
            None,
          )
        )
      case Action.ExtraYams(crossOut) =>
        Some(
          LastActionView("EXTRA_YAMS", last.player.value, last.enteredBy.value, None, None, Some(crossOut))
        )
      case _: Action.Corrected => None
end GameView

/** One line of the final ranking; tied players share a `place`. */
final case class StandingView(place: Int, playerId: UUID, name: String, total: Int)

/** `GET /games/{id}/result` as JSON: the ranking and every sheet, in turn order. */
final case class ResultResponse(standings: List[StandingView], sheets: List[SheetView])

object ResultResponse:

  /** Maps a finished game and its ranking to the wire result. */
  def from(game: Game.Finished, standings: List[Standing]): ResultResponse =
    ResultResponse(
      standings.map(s => StandingView(s.place, s.player.id.value, s.player.name.value, s.total)),
      GameView.from(game).sheets,
    )
