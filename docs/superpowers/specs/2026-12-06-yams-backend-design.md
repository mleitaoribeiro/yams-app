# Yams backend — design

## Context

The repo (`yams-app`) is empty apart from a README and the new `AGENTS.md`. The goal is a Scala
backend that replaces the paper Yams score sheet: real dice are still rolled at the table, but
each player follows a **shared game on their own phone**, entering scores and seeing everyone's
sheet update live. Focus now is the backend and its business rules; the Portuguese frontend comes
later. Stack is fixed in `AGENTS.md`: Scala 3.9 LTS, sbt 1.13.1, Typelevel (cats-effect, http4s
0.23, circe, fs2), munit + scalacheck. Tooling is **not** installed yet — the user will install
Java/sbt with SDKMAN; nothing gets installed by me.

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
- **Turns**: strict rotation. Each action writes to the **current player's** sheet only, but
  **any player in the game** may enter it (e.g. a friend types it in for them). One action
  (score / extra Yams) per turn, then the turn passes.
- **Totals**: upper subtotal, bonus, lower subtotal (incl. extra Yams), grand total.
- **End**: game finishes when every sheet has all 13 boxes filled. Ranking by grand total; ties
  share a place.

## Game flow and API

Lifecycle: `Lobby` → `InProgress` → `Finished`. The host can end a game early, from `Lobby` or
`InProgress`, by cancelling it: `Cancelled` is a final state.

- Creating a game returns a short **join code** (6 chars, e.g. `K7P2QX`). Others join with code +
  name while in `Lobby`. 1–20 players. Names unique within a game.
- The creator (host) starts the game. **Turn order = join order.**
- No accounts. Joining returns a secret **player token**; actions send it in `X-Player-Token`.
  The token only proves you belong to the game; any member may enter the current player's score.
  Each action records **who entered it** (shown in the snapshot) so mistakes are traceable.
- **Undo**: any player may undo the **most recent** action until the next action is entered
  (fixes typos without reopening older turns). The turn goes back to that player. The request
  sends the `playerId` of the action the sender sees as the most recent; if a later action was
  entered meanwhile, the undo is rejected with `STALE_TURN` instead of reverting it.
- **Cancel**: only the host can cancel, from `Lobby` or `InProgress`. The checks, in order: the game is
  not `Finished` (`GAME_FINISHED`) nor already `Cancelled` (`GAME_CANCELLED`), the sender is in the game
  (`UNKNOWN_PLAYER`), the sender is the host (`NOT_HOST`). A cancelled game keeps its id, code, host and
  players (so the snapshot can still be shown) and accepts no other command: join, start, score,
  extra Yams, undo and result all fail with `GAME_CANCELLED`. Reading it (`GET`, live) still works, so
  every phone learns of the cancel; the game is then evicted like any other when idle for 24 h.
- Disconnects don't matter: reopening the game with the token resumes. Idle games are removed
  from memory after 24 h; everything is lost on server restart (accepted).
- **Print the result**: `GET …/result` returns the final sheets, totals and ranking once the game
  is `Finished`, in JSON (for the frontend to render/print) and as `text/plain` via
  `Accept: text/plain` — a printable score table that works without the frontend.

Endpoints (`/api/v1`):

| Method | Path                         | Who            | Does                               |
|--------|------------------------------|----------------|------------------------------------|
| POST   | `/games`                     | anyone         | create game + host player          |
| POST   | `/games/join`                | anyone         | join by code (Lobby only)          |
| POST   | `/games/{id}/start`          | host           | Lobby → InProgress                 |
| POST   | `/games/{id}/cancel`         | host           | Lobby / InProgress → Cancelled     |
| GET    | `/games/{id}`                | any player     | full snapshot                      |
| POST   | `/games/{id}/scores`         | any player     | `{category, points}` → current player's sheet |
| POST   | `/games/{id}/extra-yams`     | any player     | `{crossOut: category}` → current player's sheet |
| POST   | `/games/{id}/undo`           | any player     | `{playerId}` → revert most recent action |
| GET    | `/games/{id}/result`         | any player     | final result (Finished only)       |
| WS     | `/games/{id}/live`           | any player     | pushes snapshot after every change |

Because several phones can enter the same turn, `scores`/`extra-yams` also send the
`playerId` whose turn the sender sees; if the turn already moved on, the request is rejected
with `STALE_TURN` instead of landing on the next player's sheet. `undo` likewise sends the
`playerId` of the most recent action the sender sees, so it never reverts a later one.

Errors: `{ "code": "CATEGORY_ALREADY_FILLED", "details": {...} }` with codes such as
`INVALID_POINTS`, `STALE_TURN`, `CATEGORY_ALREADY_FILLED`, `EXTRA_YAMS_NOT_ALLOWED`,
`GAME_NOT_STARTED`, `GAME_FINISHED`, `GAME_CANCELLED`, `GAME_FULL`, `NAME_TAKEN`, `NOTHING_TO_UNDO`,
`UNKNOWN_GAME`, `UNAUTHORIZED`. Every response from the edge uses the same body: an unmatched
path is `404 NOT_FOUND`, a request body over 16 KiB is `413 PAYLOAD_TOO_LARGE` (with
`details.maxBytes`), and any unexpected failure is logged once and becomes
`500 INTERNAL_ERROR` with empty `details`.

## Code structure

`modules/core/src/main/scala/yams/core/`
- `Category.scala` — enum of 13 boxes + `Section` (Upper/Lower).
- `Points.scala` — opaque type; `Points.validate(category, n): Either[DomainError, Points]`
  implementing the table above.
- `ScoreSheet.scala` — filled boxes `Map[Category, Points]`, `extraYams: Boolean`; `fill`,
  `applyExtraYams`, derived `upperTotal`, `bonus`, `lowerTotal`, `total`, `isComplete`.
- `Ids.scala` — `GameId`, `PlayerId`, `JoinCode`, `PlayerName` as opaque types.
- `Game.scala` — `enum Game { Lobby, InProgress, Finished, Cancelled }`; pure transitions `join`, `start`,
  `cancel`, `score`, `extraYams`, `undo`; `currentPlayer`; `ranking`.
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
- Random join codes / tokens via cats-effect `Random`/`SecureRandom` (injected, seedable in tests).

## Next steps

1. Write this design to `docs/superpowers/specs/2026-12-06-yams-backend-design.md` and update
   `AGENTS.md` (keep `LargeStraight`; glossary display names → Full House / Small straight /
   Large straight per user; add extra-Yams, cross-out and undo vocabulary). Commit.
2. Invoke `superpowers:writing-plans` to produce the step-by-step implementation plan, then build
   test-first: build files (`build.sbt`, `project/*`, `.scalafmt.conf`, `.scalafix.conf`) →
   `core` rules → `core` game state machine → `server` repository/service → routes → WebSocket →
   result printing.

## Verification

Requires the user to have run `sdk install java 21.0.13.0+9-zulu` and `sdk install sbt 1.13.1` first.
- `sbt check` (format check, scalafix check, all tests, warnings as errors).
- `core`: example test for every row of the rules table, every `DomainError`; scalacheck
  properties (valid points always accepted / anything else rejected; bonus iff upper ≥ 63; total
  = sum of parts; a complete game of N players always finishes after 13×N actions).
- `server`: in-memory route tests for each endpoint and error code; WebSocket test with two
  subscribers receiving the same snapshot; concurrent score submissions on one game stay
  consistent.
- Manual: `sbt server/run`, then play a 2-player game with `curl` + `websocat` and fetch the
  printable result.
