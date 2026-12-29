package yams.server.routes

import yams.core.*

import cats.effect.IO
import cats.syntax.all.*
import io.circe.Json
import org.http4s.*

import munit.CatsEffectSuite

/** Changing the seat order, and adding and removing players without a phone. */
class SeatRoutesSuite extends CatsEffectSuite, RouteFixtures:

  // Sent by Bea, a guest: seats and players are anyone's to change.
  private def send(p: Players, method: Method, path: String, body: Option[String]): IO[(Status, Json)] =
    p.app.call(method, s"/games/${p.gameId}$path", Some(p.bea._2), body.map(json))

  private def add(p: Players, name: String) =
    send(p, Method.POST, "/players", Some(s"""{"playerName":"$name"}"""))

  private def remove(p: Players, player: String) = send(p, Method.DELETE, s"/players/$player", None)

  private def reorder(p: Players, order: List[String], seen: List[String]) =
    def array(ids: List[String]) = ids.map(id => s""""$id"""").mkString("[", ",", "]")
    send(p, Method.PUT, "/order", Some(s"""{"playerIds":${array(order)},"seen":${array(seen)}}"""))

  private def players(game: Json): List[Json] =
    game.hcursor.get[List[Json]]("players").getOrElse(fail(s"no players in $game"))

  private def ids(game: Json): List[String]   = players(game).map(str(_, "id"))
  private def names(game: Json): List[String] = players(game).map(str(_, "name"))

  private def sheetOwners(game: Json): List[String] =
    game.hcursor.get[List[Json]]("sheets").getOrElse(Nil).map(str(_, "playerId"))

  /** Adds Cid and returns his id. */
  private def addCid(p: Players): IO[String] = add(p, "Cid").map(r => ids(r._2)(2))

  private def scoreAll(p: Players): IO[Unit] =
    Category.values.toList.traverse_(c =>
      List(p.ana, p.bea).traverse_(who => score(p, p.ana._2, who._1, catName(c), Json.fromInt(0)))
    )

  private val stalePlayers = (Status.Conflict, "STALE_PLAYERS")
  private val notRemovable = (Status.Conflict, "PLAYER_NOT_REMOVABLE")

  /** The three commands of this suite, each valid on a two-player game. */
  private def everyCommand(p: Players): IO[List[(Status, Json)]] =
    val seats = List(p.ana._1, p.bea._1)
    List(reorder(p, seats.reverse, seats), add(p, "Dee"), remove(p, p.ana._1)).sequence

  List("a lobby" -> lobby, "a game in progress" -> started).foreach: (where, setUp) =>
    test(s"a guest adds, seats and removes a player without a phone in $where"):
      for
        p     <- setUp
        added <- add(p, "Cid")
        cid   = ids(added._2)(2)
        order = List(cid, p.ana._1, p.bea._1)
        moved   <- reorder(p, order, ids(added._2))
        removed <- remove(p, cid)
      yield
        assertEquals(List(added._1, moved._1, removed._1), List(Status.Ok, Status.Ok, Status.Ok))
        assertEquals(names(added._2), List("Ana", "Bea", "Cid"))
        assertEquals(players(added._2)(2).hcursor.get[Boolean]("hasPhone"), Right(false))
        assert(!added._2.noSpaces.contains("token"), added._2.noSpaces)
        assertEquals(ids(moved._2), order)
        assertEquals(ids(removed._2), List(p.ana._1, p.bea._1))

  test("seats and new players leave the turn alone, and sheets follow the seats"):
    for
      p     <- started
      cid   <- addCid(p)
      moved <- reorder(p, List(cid, p.bea._1, p.ana._1), List(p.ana._1, p.bea._1, cid))
    yield
      assertEquals(sheetOwners(moved._2), List(cid, p.bea._1, p.ana._1))
      assertEquals(str(moved._2, "currentPlayerId"), p.ana._1)

  test("adding a player: NAME_TAKEN ignoring case, and INVALID_PLAYER_NAME"):
    for
      p     <- lobby
      taken <- add(p, "ANA")
      blank <- add(p, "  ")
    yield
      assertEquals(code(taken), (Status.Conflict, "NAME_TAKEN"))
      assertEquals(code(blank), (Status.BadRequest, "INVALID_PLAYER_NAME"))

  test("adding a 21st player is GAME_FULL"):
    for
      p     <- lobby
      added <- (3 to Game.MaxPlayers).toList.traverse(n => add(p, s"P$n"))
      full  <- add(p, "Zed")
    yield
      assert(added.forall(_._1 == Status.Ok))
      assertEquals(code(full), (Status.Conflict, "GAME_FULL"))

  test("a player with a phone is PLAYER_NOT_REMOVABLE"):
    for
      p <- lobby
      r <- remove(p, p.ana._1)
    yield assertEquals(code(r), notRemovable)

  test("a player who has a move is PLAYER_NOT_REMOVABLE"):
    for
      p   <- started
      cid <- addCid(p)
      _   <- List(p.ana._1, p.bea._1, cid).traverse_(score(p, p.ana._2, _, "CHANCE", Json.fromInt(9)))
      r   <- remove(p, cid)
    yield assertEquals(code(r), notRemovable)

  test("an order seen that is no longer the order, or one with other players, is STALE_PLAYERS"):
    for
      p <- lobby
      seats = List(p.ana._1, p.bea._1)
      behind  <- reorder(p, seats, seats.reverse)
      missing <- reorder(p, seats.take(1), seats)
      twice   <- reorder(p, List(p.ana._1, p.ana._1), seats)
    yield List(behind, missing, twice).foreach(r => assertEquals(code(r), stalePlayers))

  // Never UNKNOWN_PLAYER, which tells a phone that its own player is gone.
  test("a player id that is unknown or malformed is STALE_PLAYERS"):
    for
      p <- lobby
      seats = List(p.ana._1, p.bea._1)
      order     <- reorder(p, List(p.ana._1, "nope"), seats)
      seen      <- reorder(p, seats, List(p.ana._1, "nope"))
      unknown   <- remove(p, "00000000-0000-0000-0000-000000000009")
      malformed <- remove(p, "nope")
    yield List(order, seen, unknown, malformed).foreach(r => assertEquals(code(r), stalePlayers))

  test("a malformed player id does not get round authentication"):
    for
      p <- lobby
      r <- p.app.call(Method.DELETE, s"/games/${p.gameId}/players/nope", Some("wrong"))
    yield assertEquals(code(r), (Status.Unauthorized, "UNAUTHORIZED"))

  test("a wrong token cannot change the order or add a player"):
    for
      p <- lobby
      seats = List(p.ana._1, p.bea._1)
      wrong = p.copy(bea = (p.bea._1, "wrong"))
      order  <- reorder(wrong, seats.reverse, seats)
      player <- add(wrong, "Cid")
    yield List(order, player).foreach(r => assertEquals(code(r), (Status.Unauthorized, "UNAUTHORIZED")))

  test("INVALID_REQUEST 400 when an order or a name is missing"):
    for
      p     <- lobby
      order <- send(p, Method.PUT, "/order", Some(s"""{"playerIds":["${p.ana._1}"]}"""))
      name  <- send(p, Method.POST, "/players", Some("{}"))
    yield List(order -> "seen", name -> "playerName").foreach: (r, field) =>
      assertEquals(code(r), (Status.BadRequest, "INVALID_REQUEST"))
      assertEquals(r._2.hcursor.downField("details").get[String]("field"), Right(field))

  test("a finished game refuses every change of seats with GAME_FINISHED"):
    for
      p       <- started
      _       <- scoreAll(p)
      results <- everyCommand(p)
    yield results.foreach(r => assertEquals(code(r), (Status.Conflict, "GAME_FINISHED")))

  test("a cancelled game refuses every change of seats with GAME_CANCELLED"):
    for
      p       <- started
      _       <- p.app.call(Method.POST, s"/games/${p.gameId}/cancel", Some(p.ana._2))
      results <- everyCommand(p)
    yield results.foreach(r => assertEquals(code(r), (Status.Conflict, "GAME_CANCELLED")))
end SeatRoutesSuite
