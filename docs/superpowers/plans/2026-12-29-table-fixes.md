# Table Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a table fix any score, rewind moves, change seats, play with people who have no phone, and keep the screen on.

**Architecture:** `core` replaces the turn index and one-level undo with a `Play` value: seats, a `Board` (sheets + turn state) and a history of moves, each holding the board from before it. The server exposes the new operations additively. The frontend's offline engine is a port of the same rules, and both modes feed the same screens through one `GameActions` interface.

**Tech Stack:** Scala 3.9 / cats-core / http4s / circe; React 19, TypeScript 7, Vitest, fast-check. No new dependencies.

**Spec:** [2026-12-29-table-fixes-design.md](../specs/2026-12-29-table-fixes-design.md). Read it with this plan; its Rules section decides anything not repeated here.

## Global Constraints

- Work on branch `feature/table-fixes`. `AGENTS.md` applies in full (total functions, no `var`/`null`/`throw`, no wildcard over enums, Scaladoc on public `core`, methods ≲ 20 lines, files ≲ 300).
- Every commit passes `sbt check`; commits touching `frontend/` also pass `npm test`, `npm run lint` and `npm run build` there. `sbt` needs `source "$HOME/.sdkman/bin/sdkman-init.sh"` first; Node is in `~/.local/node`.
- `core` depends on cats-core only. No Portuguese in the backend. Every frontend text exists in `pt.ts` and `en.ts`.
- The API is additive: existing paths, fields and request bodies keep working for an old cached app.
- 13 boxes per sheet; 1–20 players; names of 1–20 characters, unique ignoring case.
- New codes: `CORRECTION_NOT_ALLOWED` 422, `STALE_PLAYERS` 409, `PLAYER_NOT_REMOVABLE` 409.
- Any player may correct, rewind, reorder, add and remove. Only starting and cancelling stay with the host.
- Tap targets are at least 44px tall. Colours come from the existing `theme.css` variables.

## Review Focus

1. **A correction request without `points`** (client bug, truncated body): must be `400`, never a silent delete. Test in Task 6.
2. **Tapping an arrow twice quickly:** one seat moved, no error message, because the buttons are disabled while a command is pending. Test in Task 11.
3. **Leaving the sheet before the phone grants the wake lock:** the late lock is released, so the screen does not stay on over the start screen. Test in Task 13.
4. **A duplicate or too long name typed in ＋:** the message appears in the sheet and the typed name stays. Test in Task 11.
5. **An offline game saved mid-round by the current version:** opens with the same scores, the same player's turn and one undoable move. Test in Task 8.

## File Structure

| File | Responsibility |
|------|----------------|
| `core/Turn.scala`, `core/Board.scala` (new) | Round, who has played, current player; sheets + turn, owed boxes, passing the turn |
| `core/Move.scala` (new, replaces `LastAction.scala`) | One numbered move and the board before it |
| `core/Play.scala` (new) | Every rule on a started game: score, catch up, correct, rewind, seats, players |
| `core/Entry.scala` (new) | Whether a score is a turn or a catch-up, and what the sender saw |
| `core/Game.scala` | Lifecycle and status checks only; delegates to `Play` |
| `server/json/*`, `server/routes/GameRoutes.scala`, `server/GameService.scala` | New fields and routes |
| `frontend/src/offline/{board,engine,view,save}.ts` | Port of `Board`; of `Play`; snapshot and ranking; load, validate, convert |
| `frontend/src/game/{actions,moves,seats}.ts` | Command interface; text of a move; pure seat arithmetic |
| `frontend/src/components/{CorrectionSheet,MoveList,SeatSheet,AddPlayerSheet,PlayerList}.tsx` | One bottom sheet or list each |
| `frontend/src/components/useWakeLock.ts` | Screen Wake Lock |

---

### Task 1: Replace the turn index with a board and a move history

Behaviour stays the same, except that undo can now go further back when repeated.

**Files:**
- Create: `modules/core/src/main/scala/yams/core/{Turn,Board,Move,Play}.scala`, `modules/core/src/test/scala/yams/core/{GameFixtures,BoardSuite}.scala`
- Modify: `core/Game.scala`, `core/ScoreSheet.scala`, `server/json/Dtos.scala`, `server/ResultText.scala`
- Delete: `core/LastAction.scala`
- Test: `TurnSuite`, `UndoSuite`, `CancelSuite`, `LobbySuite`, server suites that build a `Game`

**Interfaces (produces):**

```scala
final case class Turn(round: Int, played: Set[PlayerId], current: PlayerId)

final case class Board(sheets: Map[PlayerId, ScoreSheet], turn: Turn):
  def sheetOf(p: PlayerId): ScoreSheet                 // empty when absent
  def isComplete(players: Vector[Player]): Boolean     // every listed player's sheet is full
  def markPlayed(p: PlayerId): Board
  def passTurn(order: Vector[PlayerId]): Board         // `order`: seats to try, nearest first
  def settle(players: Vector[Player]): Board           // passes the turn only if current is full

final case class Move(number: Int, action: Action, player: PlayerId, enteredBy: PlayerId, before: Board)

final case class Play(players: Vector[Player], board: Board, moves: Vector[Move], nextMove: Int):
  def latest: Option[Move]
object Play:
  def start(players: Vector[Player], first: PlayerId): Play   // round 1, nobody played, nextMove 1

enum Game:
  case Lobby(id: GameId, joinCode: JoinCode, hostId: PlayerId, players: Vector[Player])
  case InProgress(id: GameId, joinCode: JoinCode, hostId: PlayerId, play: Play)
  case Finished(id: GameId, joinCode: JoinCode, hostId: PlayerId, play: Play)
  case Cancelled(id: GameId, joinCode: JoinCode, hostId: PlayerId, players: Vector[Player])

extension (game: Game) def play: Option[Play]          // InProgress and Finished
```

`score`, `extraYams`, `undo`, `start`, `join`, `cancel`, `ranking`, `currentPlayer` keep their signatures. `ScoreSheet` gains `def filled: Int`.

`passTurn` is the one algorithm the tests do not fully determine:

```scala
def passTurn(order: Vector[PlayerId]): Board =
  val open = order.filterNot(sheetOf(_).isComplete)
  open.find(p => !turn.played.contains(p)) match
    case Some(next) => copy(turn = turn.copy(current = next))
    case None       =>
      // Everyone left has played: a new round starts from the same place at the table.
      open.headOption.orElse(order.headOption).fold(this): next =>
        if open.isEmpty then copy(turn = turn.copy(current = next))
        else copy(turn = Turn(turn.round + 1, Set.empty, next))
```

From a current player at seat `i`, `order` is `ids.drop(i + 1) ++ ids.take(i + 1)`, so it ends with that player.

- [ ] **Step 1: Write `GameFixtures`**, a trait with the helpers `UndoSuite` and `TurnSuite` repeat today (`ok`, `player(n)`, `a`, `b`, `c`, `gameId`, `code`, `lobbyOf(n)`, `started(n)`, `sheetOf(game, p)`), and `playFull(game): Game`, which scores 0 in the first empty box of the current player until the game finishes.

- [ ] **Step 2: Write failing tests in `BoardSuite`** (players `a`, `b`, `c`; empty sheets unless said):

```scala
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
```

  In `UndoSuite`, replace "a second undo in a row fails with NothingToUndo" with "undo can be repeated back to the start": after a scores and b scores, `undo(a, b)` then `undo(a, a)` gives the starting board, and a third fails with `NothingToUndo`. Compare `play.map(p => (p.board, p.moves))`, not whole games: `nextMove` keeps growing. Add "a move number is never reused": score, undo, score gives a latest number of 2.

- [ ] **Step 3: Run `sbt core/test`.** Expected: does not compile (`Board` not found).

- [ ] **Step 4: Implement the types above.** After a score: record the move, fill the sheet, `markPlayed(current)`, then finish if `isComplete`, else `passTurn`. `Finished` keeps the board, with the last scorer still `current`. Undo restores `move.before`, drops that move and derives the status from `isComplete`.

- [ ] **Step 5: Adapt the server.** `Dtos.scala` derives `lastAction` from `play.latest`; the JSON does not change. Update suites that construct `Game.Finished` or `Game.Lobby` directly.

- [ ] **Step 6: Run `sbt check`.** Expected: success, including the unchanged property "a game finishes after exactly 13 actions per player".

- [ ] **Step 7: Commit** `Keep rounds and a move history instead of a turn index`

---

### Task 2: Owed boxes and catching up

**Files:** Create `core/Entry.scala`, `core/src/test/.../CatchUpSuite.scala`. Modify `Board.scala`, `Play.scala`, `Game.scala`, `DomainError.scala`, `server/ErrorMapping.scala`, `TurnSuite`.

**Interfaces (produces):**

```scala
/** What a score counts as; the number is what the sender saw, None from an old app. */
enum Entry:
  case Turn(round: Option[Int])
  case CatchUp(owed: Option[Int])

// Board
def turnsGone(p: PlayerId): Int   // min(13, round - 1 + (1 if p has played this round))
def owed(p: PlayerId): Int        // max(0, turnsGone - filled)

// Game: both gain a last parameter `as: Entry = Entry.Turn(None)`
def score(by, forPlayer, category, points, as): Either[DomainError, Game]
def extraYams(by, forPlayer, crossOut, as): Either[DomainError, Game]

// DomainError
case StalePlayers      // → 409 STALE_PLAYERS
```

Check order: game state, sender (`UnknownPlayer`), `forPlayer` in the game (`StalePlayers`), entry (`StaleTurn`), points, box.

- [ ] **Step 1: Write failing tests.** Boards that owe are built directly with `Game.InProgress` and a `Play`, since nothing can delete yet. `round5` has a, b at 4 boxes, c at 0, `Turn(5, Set.empty, a.id)`:

```scala
test("a player owes the turns that have gone by minus the boxes filled"):
  assertEquals(List(a, b, c).map(p => round5.board.owed(p.id)), List(0, 0, 4))

test("a catch-up fills a box and does not pass the turn"):
  val after = ok(round5Game.score(a.id, c.id, Category.Chance, 20, Entry.CatchUp(Some(4))))
  assertEquals(after.currentPlayer, Some(a))
  assertEquals(after.play.map(_.board.owed(c.id)), Some(3))

test("a catch-up still does not pass the turn when it has become that player's turn"):
  // same board with c current: Entry.CatchUp(Some(4)) for c → c is still current, owed 3

test("a player who owes nothing cannot score outside their turn"):
  assertEquals(round5Game.score(a.id, b.id, Category.Chance, 20, Entry.CatchUp(None)), Left(DomainError.StaleTurn))

test("a score on the player's own turn passes it even when they owe boxes")
  // c current and owing 4 → score with Entry.Turn(Some(5)) → current is no longer c, owed still 4

test("a turn score from an earlier round is stale")      // Entry.Turn(Some(4)) for a → StaleTurn
test("a catch-up seen with another count is stale")      // Entry.CatchUp(Some(3)) for c → StaleTurn
test("a late player alone at the end takes turns in a row, one phone each")
  // only c open, round 14: Entry.Turn(Some(14)) accepted, the same again → StaleTurn
test("scoring for someone who is not in the game fails with StalePlayers")
test("an extra Yams can be a catch-up")
test("a catch-up that fills the current player's last box passes the turn")
```

- [ ] **Step 2: Run `sbt core/test`.** Expected: does not compile (`Entry` not found).
- [ ] **Step 3: Implement.** A catch-up records a move and calls `settle` instead of `markPlayed` + `passTurn`. Map `StalePlayers` in `ErrorMapping`.
- [ ] **Step 4: Run `sbt check`.** Expected: success.
- [ ] **Step 5: Commit** `Let a player who is behind catch up outside their turn`

---

### Task 3: Corrections

**Files:** Create `core/src/test/.../CorrectionSuite.scala`. Modify `Action.scala`, `ScoreSheet.scala`, `Play.scala`, `Game.scala`, `DomainError.scala`, `ErrorMapping.scala`, `Dtos.scala`, `ScoreSheetSuite`.

**Interfaces (produces):**

```scala
// Action
case Corrected(category: Category, before: Points, after: Option[Points])   // None: deleted

// ScoreSheet
def correct(c: Category, points: Option[Points]): Either[DomainError, ScoreSheet]

// Game
def correct(by: PlayerId, player: PlayerId, category: Category, seen: Int, points: Option[Int]): Either[DomainError, Game]

// DomainError
case CorrectionNotAllowed(category: Category)   // → 422 CORRECTION_NOT_ALLOWED, details.category
```

Check order: game state (`GameNotStarted`, `GameCancelled`), sender, `StalePlayers`, `seen` (`StaleTurn`, also for an empty box), `CorrectionNotAllowed`, `InvalidPoints`.

- [ ] **Step 1: Write failing tests:**

```scala
test("a score entered in the wrong box can be moved without using a turn"):
  // a: 18 in FourOfAKind, then b and c score; a is current in round 2, then a scores, b is current
  val deleted = ok(game.correct(c.id, a.id, Category.FourOfAKind, seen = 18, points = None))
  assertEquals(deleted.currentPlayer, Some(b))
  val moved = ok(deleted.score(c.id, a.id, Category.ThreeOfAKind, 18, Entry.CatchUp(Some(1))))
  assertEquals(sheetOf(moved, a).get(Category.FourOfAKind), None)
  assertEquals(sheetOf(moved, a).get(Category.ThreeOfAKind).map(_.value), Some(18))
  assertEquals(moved.currentPlayer, Some(b))

test("replacing a score updates the totals and the bonus")          // upper 63 → 60 loses the 35
test("a correction seen with another value is stale")
test("correcting an empty box is stale")
test("a value the box does not accept fails with InvalidPoints")
test("deleting the extra Yams cross-out takes away its 50, and it can be entered again")
test("replacing the extra Yams cross-out fails with CorrectionNotAllowed")
test("the Yams box cannot be replaced or deleted while there is an extra Yams")
test("a replacement on a finished game keeps it finished with a new ranking")
test("a delete on a finished game reopens it on that player's turn")
test("two deletes on a finished game can both be refilled and finish it")
test("a correction in a lobby or a cancelled game is refused")
property("deleting a box then entering the same value gives the same totals")
```

- [ ] **Step 2: Run `sbt core/test`.** Expected: does not compile.
- [ ] **Step 3: Implement.** Record the move, replace the sheet, then the shared end step: finished if complete, else in progress with `settle`. `Dtos.lastAction` is `None` when the latest action is `Corrected`.
- [ ] **Step 4: Run `sbt check`.** Expected: success.
- [ ] **Step 5: Commit** `Let any filled box be corrected or emptied`

---

### Task 4: Rewind

**Files:** Create `core/src/test/.../RewindSuite.scala`. Modify `Play.scala`, `Game.scala`, `UndoSuite`.

**Interfaces (produces):** `def rewind(by: PlayerId, to: Int, latest: Int): Either[DomainError, Game]`. `undo` keeps its signature and is the old app's rewind of one.

- [ ] **Step 1: Write failing tests:**

```scala
test("rewinding to a move reverts it and every move after it"):
  // moves 1..5 by a, b, c, a, b
  val back = ok(game.rewind(c.id, to = 3, latest = 5))
  assertEquals(back.play.map(_.moves.map(_.number)), Some(Vector(1, 2)))
  assertEquals(back.currentPlayer, Some(c))

test("rewinding the first move gives an empty sheet for everyone")
test("a rewind seen with another latest move is stale")           // latest = 4 → StaleTurn
test("rewinding to a move that is gone is stale")                 // to = 9 → StaleTurn
test("rewinding with no moves fails with NothingToUndo")
test("a rewind can revert a correction")
test("rewinding the last score reopens a finished game")
test("rewinding a replacement made after the end leaves the game finished")
test("a rewind in a lobby or a cancelled game is refused, and a stranger is UnknownPlayer")
// UndoSuite
test("the old undo refuses to revert a correction with StaleTurn")
property("rewinding to move n restores the board from before move n")
```

- [ ] **Step 2: Run `sbt core/test`.** Expected: does not compile.
- [ ] **Step 3: Implement** in `Play`; `undo` checks the player and that the latest action is not `Corrected`, then shares the code.
- [ ] **Step 4: Run `sbt check`.** Expected: success.
- [ ] **Step 5: Commit** `Let players rewind any number of moves`

---

### Task 5: Seats and players without a phone

**Files:** Create `core/src/test/.../SeatSuite.scala`, `core/src/test/.../PlayableSuite.scala`. Modify `Player.scala`, `Play.scala`, `Game.scala`, `DomainError.scala`, `ErrorMapping.scala`, `LobbySuite`.

**Interfaces (produces):**

```scala
final case class Player(id: PlayerId, name: PlayerName, hasPhone: Boolean = true)

def reorder(by: PlayerId, order: Vector[PlayerId], seen: Vector[PlayerId]): Either[DomainError, Game]
def addPlayer(by: PlayerId, p: Player): Either[DomainError, Game]
def removePlayer(by: PlayerId, player: PlayerId): Either[DomainError, Game]

case PlayerNotRemovable   // → 409 PLAYER_NOT_REMOVABLE
```

All three: `GameFinished`, `GameCancelled`, then `UnknownPlayer` for the sender. `removePlayer`: `StalePlayers` if gone, then `PlayerNotRemovable` if they have a phone, are the player of any move, or are the last player.

- [ ] **Step 1: Write failing tests in `SeatSuite`:**

```scala
test("the first seat plays first even if it is not the host"):
  val lobby = ok(lobbyOf(3).reorder(b.id, Vector(c.id, a.id, b.id), Vector(a.id, b.id, c.id)))
  assertEquals(ok(lobby.start(a.id)).currentPlayer, Some(c))

test("reordering keeps whose turn it is and lets nobody play twice in a round"):
  // a has played, b is current, order becomes b, a, c → b scores → c is current → c scores → round 2, b
test("reordering with another order seen, a missing or a repeated player fails with StalePlayers")
test("a player added in round 5 takes the last seat and owes four boxes")
test("adding a taken name fails with NameTaken and a 21st player with GameFull")
test("a new player can be removed, and the turn passes on if it was theirs")
test("removing the only player with empty boxes finishes the game")
test("a player with a phone, or with a move, cannot be removed")
test("a rewind keeps players added later, with an empty sheet")
test("rewinding to the turn of a removed player passes it on"):
  // a scores, b scores, a's box is corrected during c's turn, c (no phone, no moves) is removed
  // → rewind to the correction → current is a
test("a finished game refuses reorder, add and remove")
```

  In `PlayableSuite`, one property: from `started(n)` with `n` in 1–4, apply 0–80 random operations (score, catch-up, replace, delete, rewind, reorder, add, remove; each picks its arguments by index from what is legal in the current state, and is skipped when nothing is). After each one:

```scala
players.nonEmpty && (game match
  case g: Game.InProgress => g.currentPlayer.exists(p => !g.play.board.sheetOf(p.id).isComplete)
  case g: Game.Finished   => g.play.board.isComplete(g.play.players)
  case _: Game.Lobby | _: Game.Cancelled => false)
```

  Then `playFull` must reach `Finished`. A second property: a reorder changes neither the sheets nor the current player.

- [ ] **Step 2: Run `sbt core/test`.** Expected: does not compile.
- [ ] **Step 3: Implement.** Removing applies to the current board **and to `before` of every move**: drop the sheet and, if they were current, `passTurn` with the seats after theirs first. After an add, no `settle` is needed; after a remove, the shared end step runs.
- [ ] **Step 4: Run `sbt check`.** Expected: success.
- [ ] **Step 5: Commit** `Add seat order and players without a phone`

---

### Task 6: API for catching up, corrections and rewind

**Files:** Modify `server/json/{Dtos,Codecs}.scala`, `server/GameService.scala`, `server/routes/GameRoutes.scala`, `README.md` (API and error tables), `GameRoutesSuite`, `GameServiceSuite`.

**Interfaces (produces), wire format:**

```
POST /games/{id}/scores       {playerId, category, points, catchUp?, round?, owed?}
POST /games/{id}/extra-yams   {playerId, crossOut, catchUp?, round?, owed?}
POST /games/{id}/corrections  {playerId, category, seen, points}     points: null deletes
POST /games/{id}/rewind       {to, latest}

GameView: players[].hasPhone, sheets[].owed, round (null outside a started game), moves[]
move: {number, type: SCORED|EXTRA_YAMS|CORRECTED, playerId, enteredBy, category, points?, before?}
```

For `EXTRA_YAMS`, `category` is the crossed-out box and `points` is absent. Service methods: `score` and `extraYams` take an `Entry`; new `correct(id, token, player, category, seen, points: Option[Int])` and `rewind(id, token, to, latest)`.

- [ ] **Step 1: Write failing route tests:** each new route succeeds and returns the snapshot; a score without the new fields still works (old app); `catchUp: true` for someone who owes nothing is `STALE_TURN`; `CORRECTION_NOT_ALLOWED` is 422 with `details.category`; `STALE_PLAYERS` is 409; both new commands are refused with `GAME_CANCELLED`; `lastAction` is null after a correction while `moves` ends with a `CORRECTED` entry. Update the exact-JSON test with the new fields. And:

```scala
test("a correction without points is INVALID_REQUEST, not a delete"):
  // body {playerId, category, seen} → 400, details.field "points"; the box still holds its score
```

  In `GameServiceSuite`: two phones correcting the same box at once (`parTupled`), and two phones entering the same roll in different boxes: exactly one succeeds, the other gets `StaleTurn`.

- [ ] **Step 2: Run `sbt server/test`.** Expected: the new tests fail with 404.
- [ ] **Step 3: Implement.** The corrections decoder reads `points` with `downField("points")` and fails when the key is missing.
- [ ] **Step 4: Run `sbt check`.** Expected: success.
- [ ] **Step 5: Commit** `Expose corrections, catch-ups and rewind in the API`

---

### Task 7: API for seats and players

**Files:** As Task 6, except `Codecs`' view encoders.

**Interfaces (produces):**

```
PUT    /games/{id}/order               {playerIds: [..], seen: [..]}
POST   /games/{id}/players             {playerName}        → 200 snapshot
DELETE /games/{id}/players/{playerId}                      → 200 snapshot; a malformed id is STALE_PLAYERS
```

Service: `reorder(id, token, order, seen)`, `addPlayer(id, token, name)`, `removePlayer(id, token, player)`. The added player gets an id from `IdSource`, `hasPhone = false` and **no token**.

- [ ] **Step 1: Write failing tests:** each route succeeds for a guest, in the lobby and in progress; `hasPhone` is false for the added player; the response holds no token; `NAME_TAKEN`, `GAME_FULL`, `INVALID_PLAYER_NAME`, `PLAYER_NOT_REMOVABLE`, `STALE_PLAYERS`, `GAME_FINISHED` and `GAME_CANCELLED` are returned where the spec says; two phones moving players at once: one succeeds, the other gets `StalePlayers`; a live subscriber sees an added player.
- [ ] **Step 2: Run `sbt server/test`.** Expected: the new tests fail with 404.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `sbt check`.** Expected: success.
- [ ] **Step 5: Commit** `Expose seat order and players without a phone in the API`

---

### Task 8: Port the rules to the offline engine

**Files:** Create `frontend/src/offline/{board,view,save}.ts` and `save.test.ts`. Modify `offline/engine.ts`, `offline/useOfflineGame.ts`, `game/types.ts`, `test/fixtures.ts`, and their tests.

**Interfaces (produces):**

```ts
// game/types.ts
export interface Player { id: string; name: string; hasPhone: boolean }
export type Move =
  | { number: number; type: 'SCORED'; playerId: string; enteredBy: string; category: Category; points: number }
  | { number: number; type: 'EXTRA_YAMS'; playerId: string; enteredBy: string; category: Category }
  | { number: number; type: 'CORRECTED'; playerId: string; enteredBy: string; category: Category; before: number; points?: number }
// SheetView gains owed: number; GameView gains round: number | null and moves: Move[]

/** How a score is entered; `seen` is the round for a turn, the owed count for a catch-up. */
export interface Entry { playerId: string; catchUp: boolean; seen: number }

// offline/engine.ts — each returns Outcome
scoreLocal(g, entry: Entry, category, points)      extraYamsLocal(g, entry: Entry, crossOut)
correctLocal(g, playerId, category, seen, points: number | null)
rewindLocal(g, to: number, latest: number)         reorderLocal(g, order: string[], seen: string[])
addPlayerLocal(g, name)                            removePlayerLocal(g, playerId)

// offline/board.ts: the port of Board, with the same function names as in Tasks 1 and 2
export interface Board {
  sheets: Record<string, Sheet>                                  // Sheet as today: { boxes, extraYams }
  turn: { round: number; played: string[]; current: string }
}
// A LocalMove is a Move without `enteredBy` (offline it is the player), plus the board from before it:
export type LocalMove = { move: Omit<Move, 'enteredBy'>; board: Board }

export interface LocalGame {
  version: 2; players: { id: string; name: string }[]; board: Board
  moves: LocalMove[]; nextMove: number; nextPlayer: number      // ids `p${n}` are never reused
}
// offline/save.ts
loadGame(raw: string | null): LocalGame | null
```

`EngineError` gains `STALE_TURN`, `STALE_PLAYERS`, `CORRECTION_NOT_ALLOWED`, `PLAYER_NOT_REMOVABLE`. Offline `hasPhone` is false for everyone.

- [ ] **Step 1: Write failing engine tests** with the same names and values as `CatchUpSuite`, `CorrectionSuite`, `RewindSuite` and `SeatSuite`, plus the playable property with fast-check, "removing p2 of 3 and adding someone gives p4", and "the last player cannot be removed".
- [ ] **Step 2: Write failing save tests** for games saved by the current version, `{players, sheets, current, last}`:

```ts
it('opens a game saved by the previous version', () => {
  // Ana 2 boxes, Rui 1, current: 1, last: Ana's second score
  const g = loadGame(JSON.stringify(oldSave))!
  expect(g.board.turn).toEqual({ round: 2, played: ['p1'], current: 'p2' })
  expect(toView(g).moves).toHaveLength(1)
  expect(toView(must(rewindLocal(g, 1, 1))).currentPlayerId).toBe('p1')
})
it('opens a finished game saved by the previous version')   // FINISHED, same totals, one undoable move
it('ignores a broken save')
```

  Conversion: for `current` index `i`, `round` = filled boxes of `players[i]` + 1 and `played` = the players before `i`. When every sheet is full: round 13, all played, `current` = the last player. `last.before` converts the same way into move 1.

- [ ] **Step 3: Run `npm test`.** Expected: the new tests fail.
- [ ] **Step 4: Implement.** `useOfflineGame` keeps its current actions for now, building `Entry` from the current player and round, and undo from the latest move.
- [ ] **Step 5: Run `npm test && npm run lint && npm run build`.** Expected: all pass.
- [ ] **Step 6: Commit** `Port the new table rules to the offline game`

---

### Task 9: One command interface for both modes

**Files:** Modify `game/actions.ts`, `api/client.ts`, `online/{useOnlineGame,onlineReducer}.ts`, `offline/useOfflineGame.ts`, `i18n/{pt,en,errors}.ts`, `screens/Game.tsx`, `components/UndoControl.tsx`, and their tests.

**Interfaces (produces):**

```ts
export interface GameActions {
  score(entry: Entry, category: Category, points: number): Promise<void>
  extraYams(entry: Entry, crossOut: Category): Promise<void>
  correct(playerId: string, category: Category, seen: number, points: number | null): Promise<void>
  rewind(to: number, latest: number): Promise<void>
  reorder(playerIds: string[], seen: string[]): Promise<void>
  addPlayer(name: string): Promise<void>
  removePlayer(playerId: string): Promise<void>
  pending: boolean
}
```

The screen passes what it showed when the user acted; the hooks send it unchanged. `undo` is gone: `UndoControl` calls `rewind(latest, latest)` until Task 12 replaces it.

`OnlineState` gains `resultFor: number | null`, the latest move number (0 when none) the held result belongs to.

| Key | pt | en |
|-----|----|----|
| `error.CORRECTION_NOT_ALLOWED` | Essa casa não pode ser mudada por causa do Yams extra. | That box cannot be changed because of the extra Yams. |
| `error.STALE_PLAYERS` | Os jogadores mudaram entretanto — a folha foi atualizada. | The players changed meanwhile — the sheet was updated. |
| `error.PLAYER_NOT_REMOVABLE` | Esse jogador já não pode ser removido. | That player can no longer be removed. |

- [ ] **Step 1: Write failing tests:** each client call sends the method, path and body of Tasks 6 and 7 (`points: null` included); the hook reloads the game after `STALE_TURN`, `STALE_PLAYERS`, `PLAYER_NOT_REMOVABLE`, `CATEGORY_ALREADY_FILLED` and `GAME_CANCELLED`; a finished view whose latest move number differs from `resultFor` keeps the old result and fetches again; a view that is no longer finished drops it.
- [ ] **Step 2: Run `npm test`.** Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test && npm run lint && npm run build`.** Expected: all pass.
- [ ] **Step 5: Commit** `Send corrections, rewinds and seat changes from the app`

---

### Task 10: Catch up and correct on the score sheet

**Files:** Create `components/CorrectionSheet.tsx` + test. Modify `components/{ScoreGrid,ScoreEntrySheet}.tsx`, `game/rules.ts`, `screens/{Game,Result}.tsx`, `App.tsx`, `theme.css`, i18n, and tests.

**Interfaces (produces):**

```ts
// ScoreGrid: onPick(playerId, category) for empty boxes; onCorrect?(playerId, category) for filled ones
// ScoreEntrySheet: onExtraYams?(): void — shows the extra button when present
// CorrectionSheet
interface Props {
  playerName: string; category: Category; seen: number
  mode: 'free' | 'deleteOnly' | 'locked'
  pending: boolean; onSave(points: number): void; onDelete(): void; onClose(): void
}
// game/rules.ts
correctionMode(sheet: SheetView, category: Category): 'free' | 'deleteOnly' | 'locked'
```

| Key | pt | en |
|-----|----|----|
| `game.owedOne` / `game.owedMany` | falta 1 / faltam {n} | 1 behind / {n} behind |
| `game.correctLabel` | Corrigir {category} — {name} | Correct {category} — {name} |
| `correct.title` | Corrigir · {name} · {category} | Correct · {name} · {category} |
| `correct.now` | Agora: {points} | Now: {points} |
| `correct.save` / `correct.delete` | Guardar / Apagar | Save / Delete |
| `correct.extraNote` | Apagar também tira os +50 do Yams extra. | Deleting also removes the extra Yams +50. |
| `correct.locked` | Para mudar o Yams, apaga primeiro o Yams extra. | To change the Yams, delete the extra Yams first. |
| `entry.extraYams` | Yams extra (+50, risca esta casa) | Extra Yams (+50, crosses out this box) |

- [ ] **Step 1: Write failing tests:**
  - ＋ shows for the current player and for anyone with `owed > 0`, nobody else; "faltam 2" is under that name.
  - ＋ of the current player sends `{catchUp: false, seen: round}`; ＋ of another sends `{catchUp: true, seen: owed}`.
  - A filled box opens the correction sheet; **Guardar** is disabled for the same or an invalid value; a fixed box shows the other value and **Apagar**; `deleteOnly` shows the note and only **Apagar**; `locked` shows the reason and no action.
  - **Yams extra** in the entry sheet appears only for a catch-up when `canExtraYams(sheet)` and the box is not Yams.
  - An open sheet closes when: the player or round changes (turn); `owed` changes (catch-up); the box's value changes (any); the player leaves the game. It stays open when something else changes.
  - Result: the grid shows `view.sheets`, not `result.sheets`; a box can be corrected; the old ranking stays until the new one arrives.
- [ ] **Step 2: Run `npm test`.** Expected: the new tests fail.
- [ ] **Step 3: Implement.** Replace `Context` in `Game.tsx` with a string key built from what the dialog was opened for, compared on each render.
- [ ] **Step 4: Run `npm test && npm run lint && npm run build`.** Expected: all pass.
- [ ] **Step 5: Commit** `Correct any box and catch up from the score sheet`

---

### Task 11: Seats and players in the app

**Files:** Create `game/seats.ts`, `components/{SeatSheet,AddPlayerSheet,PlayerList}.tsx`, each with a test. Modify `ScoreGrid`, `screens/{Game,Lobby,OfflineSetup}.tsx`, `App.tsx`, `theme.css`, i18n, and tests.

**Interfaces (produces):**

```ts
// game/seats.ts
step(ids: string[], id: string, by: -1 | 1): string[]
moveAfter(ids: string[], id: string, after: string | null): string[]   // null: first seat
canRemove(view: GameView, playerId: string): boolean   // no phone, no moves, not the last player
// PlayerList: used by Lobby and OfflineSetup
interface Props {
  players: { id: string; name: string; note?: string; removable: boolean }[]
  disabled: boolean; onReorder(ids: string[]): void; onRemove(id: string): void
}
// SeatSheet: { players, moving: string, onMove(after: string | null), onClose }
// AddPlayerSheet: { taken: string[], pending, onAdd(name), onClose }
```

| Key | pt | en |
|-----|----|----|
| `seat.title` | Mover {name} | Move {name} |
| `seat.first` / `seat.after` | Primeiro lugar / Depois de {name} | First place / After {name} |
| `seat.left` / `seat.right` | Mover {name} para a esquerda / direita | Move {name} left / right |
| `player.add` | Juntar jogador sem telemóvel | Add a player without a phone |
| `player.addShort` | Juntar | Add |
| `player.noPhone` | (sem telemóvel) | (no phone) |
| `player.removeConfirm` | Remover {name} do jogo? | Remove {name} from the game? |

- [ ] **Step 1: Write failing tests:**
  - `step` and `moveAfter`: first, last and middle seats; `moveAfter(['a','b','c'], 'a', 'c')` is `['b','c','a']`; both always return the same ids (property).
  - Grid header: ← → under each name, first ← and last → disabled, all disabled while pending; ✕ only when `canRemove`, with a confirmation; a ＋ column at the end. None of these on Result.
  - Two quick taps on → send one `reorder`, and it carries the order shown as `seen`.
  - Tapping a name opens the seat sheet with the current place marked; choosing one sends one `reorder`; the sheet stays open when the turn passes and closes when the order changes.
  - `AddPlayerSheet` refuses an empty, over 20 characters or taken name (ignoring case) in the sheet, keeping what was typed.
  - Lobby: a guest can move, add and remove; "(sem telemóvel)" shows online and never offline. Offline setup keeps working through `PlayerList`.
- [ ] **Step 2: Run `npm test`.** Expected: the new tests fail.
- [ ] **Step 3: Implement.** The arrows live inside the same header cell as the name, so the header stays one sticky row. Each is at least 32px by 44px; a long name is still cut with an ellipsis.
- [ ] **Step 4: Run `npm test && npm run lint && npm run build`.** Expected: all pass.
- [ ] **Step 5: Commit** `Move, add and remove players in the app`

---

### Task 12: Anular as a list of moves

**Files:** Create `game/moves.ts`, `components/MoveList.tsx`, each with a test. Delete `components/UndoControl.tsx`. Modify `ScoreGrid`, `screens/{Game,Result}.tsx`, i18n, and tests.

**Interfaces (produces):** `moveText(t, players, move: Move): string` replaces `lastActionText`; `MoveList: { view: GameView; actions: GameActions }` renders the **Anular** button and its sheet.

| Key | pt | en |
|-----|----|----|
| `last.corrected` | {player} · {category}: {before} → {points} | same |
| `last.deleted` | {player} · {category}: {before} apagado | {player} · {category}: {before} deleted |
| `undo.title` | Que jogadas queres anular? | Which moves do you want to undo? |
| `undo.many` | Anular {n} jogadas | Undo {n} moves |

The wording is neutral on purpose, like the existing last-move lines, so it fits any name.

- [ ] **Step 1: Write failing tests:** the button is disabled with no moves; the list is newest first with the newest selected, and **Anular** then sends `rewind(5, 5)`; choosing the third newest marks three rows, the button reads "Anular 3 jogadas" and sends `rewind(3, 5)`; the list closes when `moves` changes; the last-move line and highlight follow the latest move, corrections included; it works from Result.
- [ ] **Step 2: Run `npm test`.** Expected: the new tests fail.
- [ ] **Step 3: Implement.** The list scrolls inside the sheet; the buttons stay visible. Remove `undo.confirm` and any key no longer used.
- [ ] **Step 4: Run `npm test && npm run lint && npm run build`.** Expected: all pass.
- [ ] **Step 5: Commit** `Undo any number of moves from a list`

---

### Task 13: Keep the screen on

**Files:** Create `components/useWakeLock.ts` + test. Modify `screens/Game.tsx`.

**Interfaces (produces):** `useWakeLock(active: boolean): void`. `Game` calls it with `view.status === 'IN_PROGRESS'`.

- [ ] **Step 1: Write failing tests** with a fake `navigator.wakeLock`: requested on mount; requested again on `visibilitychange` to visible; not requested while hidden; released on unmount and when `active` turns false; nothing thrown when it is missing or the request rejects; and **a request that resolves after unmount is released at once**.
- [ ] **Step 2: Run `npm test`.** Expected: fail (module not found).
- [ ] **Step 3: Implement** with one effect and an `active` flag in its cleanup, like the effects in `useOnlineGame.ts`.
- [ ] **Step 4: Run `npm test && npm run lint && npm run build`.** Expected: all pass.
- [ ] **Step 5: Commit** `Keep the screen on during a game`

---

### Task 14: Documents and a full game by hand

**Files:** Modify `AGENTS.md` (vocabulary: `Move`, `Entry`, owed boxes, correct = Corrigir, rewind = Anular, player without a phone), both earlier specs (turns, undo, API, screens), `README.md` (features), `docs/getting-started.md` if a walkthrough step changed.

- [ ] **Step 1: Update the documents.** Search for claims that are now false: `grep -rniE 'most recent|one level|join order|host marked' AGENTS.md README.md docs`.
- [ ] **Step 2: Run everything:** `sbt check`, then `npm test && npm run lint && npm run build` in `frontend/`. Expected: all pass.
- [ ] **Step 3: Play by hand** with `sbt server/run` and `npm run dev`, two browser windows (one private, one at 375px wide): add "Avó" in the waiting room, reorder, start, move a score to another box, catch up, add a player in round 3, move them, rewind three moves, finish, correct a score on the ranking. Then a short offline game. Check at 375px that the header is readable and nothing needs zooming.
- [ ] **Step 4: Commit** `Bring the docs in line with the table fixes`
- [ ] **Step 5: Tell the user what only they can check:** the screen staying on, on a real iPhone and a real Android, on the hosted address after a deploy.
