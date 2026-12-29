# Yams backend — design

## Context

This is the backend that replaces the paper Yams score sheet: real dice are rolled at the table, and
players follow a **shared game on their phones**, entering scores and seeing everyone's sheet update
live. The phone app is described in [the frontend design](2026-12-12-yams-frontend-design.md). Turns,
catching up, corrections, rewind, seat order and players without a phone are detailed in
[the table fixes design](2026-12-29-table-fixes-design.md). The stack is fixed in `AGENTS.md`.

## Approach

One sensible way given the decisions already made: two sbt modules.
- `core` — pure rules and game state machine (cats-core only). All business rules live here.
- `server` — http4s REST for commands/queries + one WebSocket per game for live snapshots;
  in-memory store behind a `GameRepository` trait so a database can be added later.

Rejected: a single module (mixes rules with HTTP, against AGENTS.md); a database now (user chose
in-memory); polling instead of WebSockets (user wants live updates).

## Game rules (decided by the user)

Players enter **the score for a box**, not the dice. The backend checks the number is possible.
0 (cross-out) is allowed in **every** box, on any turn.

| Category (code)  | Valid points                                   |
|------------------|------------------------------------------------|
| `Ones`…`Sixes`   | 0, n, 2n, … 5n (n = face)                      |
| `ThreeOfAKind` (Triângulo) | 0 or 5…30 (sum of all five dice)     |
| `FourOfAKind` (Quadrado)   | 0 or 5…30 (sum of all five dice)     |
| `FullHouse`      | 0 or 25                                        |
| `SmallStraight`  | 0 or 30 (4 in a row)                           |
| `LargeStraight`  | 0 or 40 (5 in a row)                           |
| `Yams`           | 0 or 50                                        |
| `Chance`         | 0 or 5…30                                      |

- **Upper bonus**: +35 when Ones…Sixes total ≥ 63. Derived, never entered.
- **Extra Yams**: allowed **once per player** (max 2 Yams per game), only when that player's Yams
  box already holds 50. It is that player's whole turn: +50, and they choose another **empty**
  box which is set to 0. Not allowed if no other empty box remains.
- **Order**: any empty box, player's choice.
- **Turns**: the players take turns in seat order, round after round; a full sheet is skipped. A turn
  is one score or extra Yams on the current player's sheet, then it passes. **Any player in the game**
  may enter it (e.g. a friend types it in for them).
- **Owed boxes**: a player with fewer filled boxes than turns gone by for them (a box was deleted, or
  they joined late) **owes** the difference and may **catch up**: fill any empty box, in or out of
  turn, without passing the turn. Nobody else scores outside their turn.
- **Corrections**: any player may replace or delete any filled box of any player, in progress or
  finished. The turn does not change. The box crossed out by an extra Yams can only be deleted (which
  takes the +50 back), and the Yams box cannot change while there is an extra Yams. A deletion reopens
  a finished game, on that player's turn.
- **Rewind**: any player may revert a move (score, extra Yams or correction) and every move after it,
  back to the start. Seats and the player list are not moves.
- **Seats**: any player may reorder the seats, and add or remove players without a phone, until the
  game is finished. Only a player without a phone who has no move in the history, and is not the last
  one, can be removed.
- **Totals**: upper subtotal, bonus, lower subtotal (incl. extra Yams), grand total.
- **End**: game finishes when every sheet has all 13 boxes filled. Ranking by grand total; ties
  share a place.

## Game flow and API

Lifecycle: `Lobby` → `InProgress` → `Finished`; a correction or a rewind that empties a box takes a
finished game back to `InProgress`. The host can end a game early, from `Lobby` or `InProgress`, by
cancelling it: `Cancelled` is a final state.

- Creating a game returns a short **join code** (6 chars, e.g. `K7P2QX`). Others join with code +
  name while in `Lobby`. 1–20 players, players without a phone included. Names are 1–20 characters,
  unique within a game ignoring case.
- The creator (host) starts the game. **Turn order is seat order**: the order players joined or were
  added in, until someone changes it. The first seat plays first, host or not.
- No accounts. Joining returns a secret **player token**; requests send it in `X-Player-Token`.
  The token only proves you belong to the game. Each move records **who entered it** (shown in the
  snapshot) so mistakes are traceable. A player without a phone has no token.
- **Stale screens**: several phones act on one game, so scores, corrections, rewinds and reorders say
  what their sender saw (the round or owed count, the box's value, the latest move, the seat order). If
  that has changed, the request is refused with `STALE_TURN` or `STALE_PLAYERS` and nothing changes.
- **Cancel**: only the host can cancel, from `Lobby` or `InProgress`. The checks, in order: the game is
  not `Finished` (`GAME_FINISHED`) nor already `Cancelled` (`GAME_CANCELLED`), the sender is in the game
  (`UNKNOWN_PLAYER`), the sender is the host (`NOT_HOST`). A cancelled game keeps its id, code, host and
  players (so the snapshot can still be shown) and accepts no other command: each one, and the result,
  fails with `GAME_CANCELLED`. Reading it (`GET`, live) still works, so every phone learns of the cancel;
  the game is then evicted like any other when idle for 24 h.
- Disconnects don't matter: reopening the game with the token resumes. Idle games are removed
  from memory after 24 h; everything is lost on server restart (accepted).
- **Print the result**: `GET …/result` returns the final sheets, totals and ranking once the game
  is `Finished`, in JSON (for the frontend to render/print) and as `text/plain` via
  `Accept: text/plain` — a printable score table that works without the frontend.

Endpoints (`/api/v1`); request bodies and snapshot fields are in [the README](../../../README.md#api):

| Method | Path                         | Who            | Does                               |
|--------|------------------------------|----------------|------------------------------------|
| POST   | `/games`                     | anyone         | create game + host player          |
| POST   | `/games/join`                | anyone         | join by code (Lobby only)          |
| POST   | `/games/{id}/start`          | host           | Lobby → InProgress                 |
| POST   | `/games/{id}/cancel`         | host           | Lobby / InProgress → Cancelled     |
| GET    | `/games/{id}`                | any player     | full snapshot                      |
| POST   | `/games/{id}/scores`         | any player     | score a turn or a catch-up         |
| POST   | `/games/{id}/extra-yams`     | any player     | extra Yams, as a turn or a catch-up |
| POST   | `/games/{id}/corrections`    | any player     | replace or delete a filled box     |
| POST   | `/games/{id}/rewind`         | any player     | revert a move and all after it     |
| POST   | `/games/{id}/undo`           | any player     | revert the latest move (old cached apps) |
| PUT    | `/games/{id}/order`          | any player     | reorder the seats                  |
| POST   | `/games/{id}/players`        | any player     | add a player without a phone       |
| DELETE | `/games/{id}/players/{playerId}` | any player | remove such a player               |
| GET    | `/games/{id}/result`         | any player     | final result (Finished only)       |
| WS     | `/games/{id}/live`           | any player     | pushes snapshot after every change |

Errors: `{ "code": "CATEGORY_ALREADY_FILLED", "details": {...} }`, with one stable code per rule
violation; [the README](../../../README.md#errors) lists them all with their statuses. Every response
from the edge uses the same body: an unmatched path is `404 NOT_FOUND`, a request body over 16 KiB is
`413 PAYLOAD_TOO_LARGE` (with `details.maxBytes`), and any unexpected failure is logged once and
becomes `500 INTERNAL_ERROR` with empty `details`.

## Code structure

`modules/core/src/main/scala/yams/core/`
- `Category.scala` — enum of 13 boxes + `Section` (Upper/Lower).
- `Points.scala` — opaque type; `Points.validate(category, n): Either[DomainError, Points]`
  implementing the table above.
- `ScoreSheet.scala` — filled boxes `Map[Category, Points]`, `extraYams: Option[Category]` (the box
  it crossed out); `fill`, `applyExtraYams`, `correct`, derived `upperTotal`, `bonus`, `lowerTotal`,
  `total`, `isComplete`.
- `Ids.scala` — `GameId`, `PlayerId`, `JoinCode`, `PlayerName` as opaque types.
- `Game.scala` — `enum Game { Lobby, InProgress, Finished, Cancelled }`; which command each state
  accepts: `join`, `start`, `cancel`, `score`, `extraYams`, `correct`, `rewind`, `undo`, `reorder`,
  `addPlayer`, `removePlayer`; `currentPlayer`; `ranking`.
- `Play.scala` — a started game: players in seat order, board, move history; the rules of play.
- `Board.scala`, `Turn.scala` — sheets and rotation (round, who has played it, current player, owed boxes).
- `Move.scala`, `Action.scala`, `Entry.scala` — a history entry, what it did, and turn or catch-up.
- `Player.scala`, `Standing.scala` — a participant (`hasPhone`) and a line of the ranking.
- `DomainError.scala` — sealed enum, one case per rule violation.

`modules/server/src/main/scala/yams/server/`
- `Main.scala` (`IOApp.Simple`, `Resource` wiring), `AppConfig.scala` (ciris).
- `GameRepository.scala` — trait; `InMemoryGameRepository` using a `Ref[Map[GameId,
  AtomicCell]]`, one `AtomicCell` per game (serializes concurrent writes to one game) + idle
  eviction.
- `GameService.scala` — loads game, applies `core` transition, saves, publishes the snapshot
  through `GameHub`.
- `GameHub.scala` — one fs2 `SignallingRef` per game holding the latest snapshot: subscribers get
  the current state first, then each newer one; a slow subscriber skips intermediate snapshots
  instead of blocking writers.
- `routes/GameRoutes.scala`, `routes/LiveRoutes.scala` (WebSocket), `routes/Edge.scala` (body
  limit, 404 and 500 handling for both), `json/Dtos.scala`, `json/Codecs.scala`,
  `ErrorMapping.scala`, `ResultText.scala` (plain-text printable result).
- `routes/StaticRoutes.scala` (serves the built frontend).
- Random join codes / tokens via cats-effect `Random`/`SecureRandom` (injected, seedable in tests).

## Verification

Requires the user to have run `sdk install java 21.0.13.0+9-zulu` and `sdk install sbt 1.13.1` first.
- `sbt check` (format check, scalafix check, all tests, warnings as errors).
- `core`: example test for every row of the rules table, every `DomainError`; scalacheck
  properties (valid points always accepted / anything else rejected; bonus iff upper ≥ 63; total
  = sum of parts; with no corrections, a game of N players finishes after 13×N turns; any mix of moves,
  corrections, rewinds and seat changes can still be played to the end).
- `server`: in-memory route tests for each endpoint and error code; WebSocket test with two
  subscribers receiving the same snapshot; concurrent commands on one game stay consistent.
- Manual: `sbt server/run`, then play a 2-player game with `curl` + `websocat` and fetch the
  printable result.
