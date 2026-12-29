package yams.core

import munit.FunSuite

class BoardSuite extends FunSuite, GameFixtures:

  private val full: ScoreSheet =
    Category.values.toList.foldLeft(ScoreSheet.empty)((s, box) => ok(s.fill(box, Points.Zero)))

  private val players = Vector(a, b, c)

  test("the turn passes to the next seat that has not played"):
    val board = Board(Map.empty, Turn(1, Set(a.id), a.id))
    assertEquals(board.passTurn(Vector(b.id, c.id, a.id)).turn, Turn(1, Set(a.id), b.id))

  test("a player who already played this round is skipped"):
    val board = Board(Map.empty, Turn(1, Set(a.id, b.id), b.id))
    assertEquals(board.passTurn(Vector(a.id, c.id, b.id)).turn.current, c.id)

  test("when all have played, a new round starts at the next seat"):
    val board = Board(Map.empty, Turn(1, Set(a.id, b.id, c.id), c.id))
    assertEquals(board.passTurn(Vector(a.id, b.id, c.id)).turn, Turn(2, Set.empty, a.id))

  test("a full sheet is skipped, and its owner alone can go again"):
    val board = Board(Map(a.id -> full, b.id -> full), Turn(13, Set(a.id, b.id, c.id), c.id))
    assertEquals(board.passTurn(Vector(a.id, b.id, c.id)).turn, Turn(14, Set.empty, c.id))

  test("removing the current player when every other sheet is full gives the turn to the next seat"):
    val board = Board(Map(a.id -> full, c.id -> full), Turn(13, Set(a.id), b.id))
    val left  = board.remove(b.id, players)
    assertEquals(left, Board(Map(a.id -> full, c.id -> full), Turn(13, Set(a.id), c.id)))

  test("removing a player who is not current leaves the turn where it is"):
    val board = Board(Map(a.id -> full, b.id -> full), Turn(2, Set(a.id), c.id))
    assertEquals(board.remove(a.id, players), Board(Map(b.id -> full), Turn(2, Set.empty, c.id)))

  test("an absent sheet is empty"):
    assertEquals(Board(Map.empty, Turn(1, Set.empty, a.id)).sheetOf(a.id), ScoreSheet.empty)

  test("a board is complete only when every listed player's sheet is full"):
    val board = Board(Map(a.id -> full, b.id -> full), Turn(13, Set.empty, a.id))
    assert(board.isComplete(Vector(a, b)))
    assert(!board.isComplete(players))

  test("markPlayed adds the player to the round"):
    val board = Board(Map.empty, Turn(3, Set(a.id), b.id))
    assertEquals(board.markPlayed(b.id).turn, Turn(3, Set(a.id, b.id), b.id))

  test("settle leaves the turn with a current player who has an empty box"):
    val board = Board(Map(a.id -> full), Turn(1, Set.empty, b.id))
    assertEquals(board.settle(players), board)

  test("settle passes a full current player's turn on from their seat"):
    val board = Board(Map(b.id -> full), Turn(1, Set(a.id), b.id))
    assertEquals(board.settle(players).turn, Turn(1, Set(a.id), c.id))

  test("settle leaves the turn where it is once every sheet is full"):
    val board = Board(players.map(_.id -> full).toMap, Turn(13, Set.empty, b.id))
    assertEquals(board.settle(players), board)
end BoardSuite
