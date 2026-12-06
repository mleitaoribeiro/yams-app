# Yams Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Scala backend for a shared, multi-phone Yams score sheet: pure rules in `core`, an
http4s REST + WebSocket server in `server`, games kept in memory.

**Architecture:** `core` holds the scoring rules and an immutable game state machine
(`Lobby → InProgress → Finished`) as pure functions returning `Either[DomainError, _]`.
`server` keeps each game in its own `AtomicCell` (serialized writes), maps player tokens to
players, applies `core` transitions, and publishes every new state to a per-game fs2 `Topic`
that WebSocket clients subscribe to.

**Tech Stack:** Scala 3.9.0, sbt 1.13.1, cats 2.13.0, cats-effect 3.7.1, fs2 3.16.0,
http4s 0.23.39 (ember, dsl, circe), circe 0.14.17, ciris 3.15.2, log4cats 2.8.0,
logback 1.6.8, munit 1.3.6, munit-cats-effect 2.2.1, munit-scalacheck 1.3.1.

**Spec:** `docs/superpowers/specs/2026-12-06-yams-backend-design.md`. Project rules:
`AGENTS.md` (read both before starting).

## Global Constraints

- **Prerequisite:** the user installs tooling with SDKMAN (`sdk install java 21.0.13.0+9-zulu`,
  `sdk install sbt 1.13.1`). Never install tools yourself. If `sbt` is missing, stop and say so.
- Every version pinned in `project/Dependencies.scala`; stable releases only.
- `core` depends on cats-core only. No cats-effect, http4s or circe in `core`.
- Base package `yams`; `core` in `yams.core`, `server` in `yams.server`.
- Everything in English; the backend never returns Portuguese text, only stable codes.
- All code obeys `AGENTS.md` §8 (no `null`, `throw`, `var`, `return`, `.get`, wildcard `case _`
  on enums; opaque types with smart constructors; braceless Scala 3 syntax).
- `sbt check` passes with zero warnings at the end of every task.
- Rules (verbatim from spec): upper bonus **+35** when Ones…Sixes total **≥ 63**; extra Yams
  **+50**, once per player, only if the player's Yams box holds **50**, and another **empty**
  box is set to 0; **1–20** players; join code **6 chars**; idle games removed after **24 h**.
- Valid points: `Ones…Sixes` = {0, n, 2n, …, 5n}; `ThreeOfAKind` = {0, 3, 6, …, 18};
  `FourOfAKind` = {0, 4, 8, …, 24}; `FullHouse` = {0, 25}; `SmallStraight` = {0, 30};
  `LargeStraight` = {0, 40}; `Yams` = {0, 50}; `Chance` = {0} ∪ [5, 30].

## Review Focus

1. **Two phones submit the same turn at the same moment** → exactly one lands; the other gets
   `STALE_TURN`, never a write on the next player's sheet. (Task 6 test
   `concurrent submissions for one turn: one succeeds, one is STALE_TURN`.)
2. **Join code typed in lowercase or with spaces** (`" k7p2qx "`) → joins the game.
   (Task 3 test `JoinCode.parse normalizes case and whitespace`.)
3. **Same name with different case/spacing** (`"Ana"` then `" ana "`) → `NAME_TAKEN`.
   (Task 3 test `join rejects a name equal ignoring case and surrounding spaces`.)
4. **Typo on the very last box of the game** → undo still works and the game goes back to
   `InProgress` on that player's turn. (Task 5 test `undo after the final action reopens the game`.)
5. **Phone opens the live connection mid-game** → receives the current snapshot immediately,
   not only future changes. (Task 8 test `late subscriber receives current snapshot first`.)

---

### Task 1: Build skeleton, categories and points validation

**Files:**
- Create: `build.sbt`, `project/build.properties`, `project/plugins.sbt`,
  `project/Dependencies.scala`, `.scalafmt.conf`, `.scalafix.conf`
- Modify: `.gitignore` (add `target/`, `.bsp/`, `.metals/`, `.bloop/`, `.idea/`, `.vscode/`, `metals.sbt`)
- Create: `modules/core/src/main/scala/yams/core/Category.scala`,
  `modules/core/src/main/scala/yams/core/Points.scala`,
  `modules/core/src/main/scala/yams/core/DomainError.scala`
- Test: `modules/core/src/test/scala/yams/core/PointsSuite.scala`

**Interfaces:**
- Produces:
  - `enum Section { Upper, Lower }`
  - `enum Category(val section: Section)` with cases, in sheet order: `Ones, Twos, Threes,
    Fours, Fives, Sixes, ThreeOfAKind, FourOfAKind, FullHouse, SmallStraight, LargeStraight,
    Yams, Chance`; `Category.upper: List[Category]`, `Category.lower: List[Category]`.
  - `opaque type Points = Int`; `object Points { val Zero: Points; def allowed(c: Category):
    Set[Int]; def validate(c: Category, value: Int): Either[DomainError, Points] }`;
    `extension (p: Points) def value: Int`.
  - `enum DomainError` — full case list (later tasks use these, add none without updating
    Task 7's mapping): `InvalidPoints(category: Category, value: Int)`,
    `CategoryAlreadyFilled(category: Category)`, `ExtraYamsNotAllowed`,
    `InvalidPlayerName(value: String)`, `InvalidJoinCode(value: String)`,
    `NameTaken(name: String)`, `GameFull`, `GameAlreadyStarted`, `NotHost`, `GameNotStarted`,
    `GameFinished`, `GameNotFinished`, `StaleTurn`, `UnknownPlayer`, `NothingToUndo`.

- [ ] **Step 1: Build files.** `build.sbt` with root aggregating `core` and `server`
  (`modules/core`, `modules/server`, `server.dependsOn(core)`), `scalaVersion := "3.9.0"`,
  extra `scalacOptions` from AGENTS.md §6, `semanticdbEnabled := true` (scalafix), and
  `addCommandAlias("check", "; scalafmtCheckAll; scalafmtSbtCheck; scalafixAll --check; test")`.
  `project/build.properties`: `sbt.version=1.13.1`. Plugins: sbt-scalafmt 2.6.2,
  sbt-scalafix 0.14.10, sbt-tpolecat 0.5.7, sbt-revolver 0.10.0. `.scalafmt.conf` and
  `.scalafix.conf` copied verbatim from AGENTS.md §7. Core deps: cats-core; test deps: munit,
  munit-scalacheck. Server deps come in Task 6.

- [ ] **Step 2: Write the failing tests** in `PointsSuite` (munit + `ScalaCheckSuite`):

```scala
test("upper boxes accept multiples of the face from 0 to 5×face"):
  assertEquals(Points.allowed(Category.Fours), Set(0, 4, 8, 12, 16, 20))
test("ThreeOfAKind accepts 0 and 3×face"):
  assertEquals(Points.allowed(Category.ThreeOfAKind), Set(0, 3, 6, 9, 12, 15, 18))
test("FourOfAKind accepts 0 and 4×face"):
  assertEquals(Points.allowed(Category.FourOfAKind), Set(0, 4, 8, 12, 16, 20, 24))
test("fixed boxes accept 0 or their value"):
  assertEquals(Points.allowed(Category.FullHouse), Set(0, 25))
  assertEquals(Points.allowed(Category.SmallStraight), Set(0, 30))
  assertEquals(Points.allowed(Category.LargeStraight), Set(0, 40))
  assertEquals(Points.allowed(Category.Yams), Set(0, 50))
test("Chance accepts 0 and 5 to 30"):
  assertEquals(Points.allowed(Category.Chance), Set(0) ++ (5 to 30).toSet)
property("validate accepts exactly the allowed values"):
  forAll(Gen.oneOf(Category.values.toList), Gen.choose(-10, 60)): (c, n) =>
    assertEquals(Points.validate(c, n).isRight, Points.allowed(c).contains(n))
test("validate rejects with InvalidPoints"):
  assertEquals(Points.validate(Category.FullHouse, 24), Left(DomainError.InvalidPoints(Category.FullHouse, 24)))
test("0 (cross-out) is valid in every category"):
  Category.values.foreach(c => assert(Points.validate(c, 0).isRight, c))
```

- [ ] **Step 3: Run** `sbt core/test` → FAIL (does not compile: `Points` not defined).
- [ ] **Step 4: Implement** `Category`, `Points`, `DomainError` per Interfaces, with Scaladoc.
- [ ] **Step 5: Run** `sbt check` → all green, zero warnings.
- [ ] **Step 6: Commit** `Add sbt build, categories and points validation`.

### Task 2: Score sheet and totals

**Files:**
- Create: `modules/core/src/main/scala/yams/core/ScoreSheet.scala`
- Test: `modules/core/src/test/scala/yams/core/ScoreSheetSuite.scala`

**Interfaces:**
- Consumes: `Category`, `Points`, `DomainError` (Task 1).
- Produces: `final case class ScoreSheet private (boxes: Map[Category, Points], extraYams: Option[Category])`
  where `extraYams = Some(crossedOutCategory)` once used. Companion: `val empty`,
  `val UpperBonusThreshold = 63`, `val UpperBonusPoints = 35`, `val ExtraYamsPoints = 50`.
  Methods: `get(c): Option[Points]`, `emptyCategories: List[Category]` (sheet order),
  `fill(c, p): Either[DomainError, ScoreSheet]`, `applyExtraYams(crossOut: Category):
  Either[DomainError, ScoreSheet]`, `upperTotal: Int`, `bonus: Int`, `lowerTotal: Int`
  (includes 50 when `extraYams` is set), `total: Int`, `isComplete: Boolean`.

- [ ] **Step 1: Write the failing tests:**
  - `fill sets an empty box` / `fill rejects a filled box with CategoryAlreadyFilled(c)`.
  - `bonus is 35 when upper total is exactly 63` (3×each face: 3,6,9,12,15,18) and
    `bonus is 0 when upper total is 62`.
  - `extra Yams adds 50 and sets the crossed-out box to 0` (Yams=50, crossOut `Chance`
    → `get(Chance) == Some(Zero)`, `lowerTotal == 100`).
  - `extra Yams rejected` with `ExtraYamsNotAllowed` when: Yams box empty; Yams box is 0;
    already used once; crossOut box already filled; crossOut is `Yams`.
  - `isComplete only when all 13 boxes are filled` (extra Yams cross-out counts as filled).
  - property `total == upperTotal + bonus + lowerTotal` over sheets built from random valid fills.
- [ ] **Step 2: Run** `sbt core/test` → FAIL (`ScoreSheet` not defined).
- [ ] **Step 3: Implement** `ScoreSheet` per Interfaces.
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Commit** `Add score sheet with bonus and extra Yams`.

### Task 3: Game identities and lobby

**Files:**
- Create: `modules/core/src/main/scala/yams/core/Ids.scala` (`GameId`, `PlayerId`, `JoinCode`,
  `PlayerName`), `modules/core/src/main/scala/yams/core/Game.scala`
- Test: `modules/core/src/test/scala/yams/core/IdsSuite.scala`, `.../LobbySuite.scala`

**Interfaces:**
- Produces:
  - `opaque type GameId = java.util.UUID`, `opaque type PlayerId = java.util.UUID`, each with
    `apply(uuid)`, `value: UUID`, `given Eq`.
  - `opaque type JoinCode = String`; `JoinCode.Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"`,
    `JoinCode.Length = 6`; `JoinCode.parse(raw: String): Either[DomainError, JoinCode]`
    (trim + uppercase, then exact length and alphabet, else `InvalidJoinCode(raw)`).
  - `opaque type PlayerName = String`; `PlayerName.parse(raw): Either[DomainError, PlayerName]`
    (trimmed, 1–20 chars, else `InvalidPlayerName(raw)`); `sameAs(other): Boolean` (case-insensitive).
  - `final case class Player(id: PlayerId, name: PlayerName)`.
  - `enum Game` with cases (Task 4–5 fill in the rest):
    `Lobby(id: GameId, joinCode: JoinCode, host: Player, guests: Vector[Player])`,
    `InProgress(id, joinCode, hostId: PlayerId, players: Vector[Player], sheets: Map[PlayerId, ScoreSheet], current: Int, lastAction: Option[LastAction])`,
    `Finished(id, joinCode, hostId: PlayerId, players: Vector[Player], sheets: Map[PlayerId, ScoreSheet], lastAction: Option[LastAction])`.
    `LastAction` is defined in Task 5; in this task declare it as
    `final case class LastAction(action: Action, player: PlayerId, enteredBy: PlayerId, before: Game.InProgress)`
    and `enum Action { Scored(category: Category, points: Points); ExtraYams(crossOut: Category) }`.
  - `object Game { val MaxPlayers = 20; def create(id: GameId, joinCode: JoinCode, host: Player): Lobby }`
  - Extensions on `Game`: `id`, `joinCode`, `players: Vector[Player]` (host first, then join
    order), `join(p: Player): Either[DomainError, Game]`, `start(by: PlayerId): Either[DomainError, Game]`.

- [ ] **Step 1: Write the failing tests:**
  - `JoinCode.parse normalizes case and whitespace` (`" k7p2qx "` → `"K7P2QX"`); rejects
    `"K7P2Q"`, `"K7P2QO"` (O not in alphabet).
  - `PlayerName.parse trims and rejects empty or longer than 20`.
  - `join appends players in order`; `join rejects a name equal ignoring case and surrounding
    spaces` → `NameTaken`; `join rejects the 21st player` → `GameFull`;
    `join after start` → `GameAlreadyStarted`.
  - `start by a non-host` → `NotHost`; `start` creates one empty sheet per player, `current == 0`;
    `start twice` → `GameAlreadyStarted`; a solo game (host only) can start.
- [ ] **Step 2: Run** `sbt core/test` → FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Commit** `Add game ids and lobby transitions`.

### Task 4: Turns, scoring, extra Yams, finish and ranking

**Files:**
- Modify: `modules/core/src/main/scala/yams/core/Game.scala`
- Create: `modules/core/src/main/scala/yams/core/Standing.scala`
- Test: `modules/core/src/test/scala/yams/core/TurnSuite.scala`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces (extensions on `Game`):
  - `currentPlayer: Option[Player]` (only `InProgress`).
  - `score(by: PlayerId, forPlayer: PlayerId, category: Category, points: Int): Either[DomainError, Game]`
  - `extraYams(by: PlayerId, forPlayer: PlayerId, crossOut: Category): Either[DomainError, Game]`
  - `ranking: Either[DomainError, List[Standing]]` (`GameNotFinished` unless `Finished`).
  - `final case class Standing(place: Int, player: Player, total: Int)` — sorted by total desc;
    ties share a place and the next place skips (`1, 1, 3`); tied players keep turn order.
- Check order for `score`/`extraYams` (first failing check wins): `GameNotStarted` (Lobby) /
  `GameFinished` → `UnknownPlayer` (`by` not in game) → `StaleTurn` (`forPlayer` ≠ current) →
  points/extra-Yams validation → `CategoryAlreadyFilled`.
- Each successful action sets `lastAction = Some(LastAction(action, forPlayer, by, before))`
  where `before` is the previous `InProgress` with its own `lastAction = None`, then advances
  `current` to `(current + 1) % players.size`; when every sheet `isComplete`, returns `Finished`.

- [ ] **Step 1: Write the failing tests:**
  - `any player may enter the current player's score` (B enters for A; A's sheet updated, turn → B).
  - `entering for a player who is not current fails with StaleTurn`.
  - `scoring in Lobby fails with GameNotStarted`; `a stranger's id fails with UnknownPlayer`.
  - `invalid points fail with InvalidPoints and leave the game unchanged`.
  - `extra Yams for the current player adds 50 and passes the turn`.
  - `lastAction records who entered it` (`enteredBy == by`, `player == forPlayer`).
  - `a 2-player game finishes after exactly 26 actions` (property over random valid
    category/points choices, 1–4 players → `13 × n` actions).
  - `ranking orders by total with shared places` (players A=120, B=150, C=120 → B place 1,
    A place 2, C place 2, in that order); `ranking skips after a tie` (150, 150, 90 → 1, 1, 3); and `ranking before the end fails with GameNotFinished`.
- [ ] **Step 2: Run** `sbt core/test` → FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Commit** `Add turns, scoring, extra Yams and ranking`.

### Task 5: Undo

**Files:**
- Modify: `modules/core/src/main/scala/yams/core/Game.scala`
- Test: `modules/core/src/test/scala/yams/core/UndoSuite.scala`

**Interfaces:**
- Produces: `undo(by: PlayerId): Either[DomainError, Game]` — restores `lastAction.before`
  (so the turn returns to that player, and the restored state has `lastAction = None`: only one
  level of undo). Errors: `GameNotStarted` (Lobby), `UnknownPlayer`, `NothingToUndo`.
  Works from `Finished` too.

- [ ] **Step 1: Write the failing tests:** `undo restores the previous sheet and turn`;
  `any player may undo`; `a second undo in a row fails with NothingToUndo`;
  `undo after the final action reopens the game` (result is `InProgress`, current = last
  player, their box empty again); `undo of extra Yams clears both the 50 and the cross-out`.
- [ ] **Step 2: Run** `sbt core/test` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Commit** `Add single-step undo`.

### Task 6: In-memory store and game service

**Files:**
- Modify: `project/Dependencies.scala`, `build.sbt` (server deps: cats-effect, fs2, http4s
  ember-server/dsl/circe, circe core/generic/parser, ciris, log4cats-slf4j, logback-classic;
  tests: munit-cats-effect, cats-effect-testkit 3.7.1)
- Create (`modules/server/src/main/scala/yams/server/`): `PlayerToken.scala`, `IdSource.scala`,
  `StoredGame.scala`, `GameRepository.scala`, `InMemoryGameRepository.scala`, `GameHub.scala`,
  `AppError.scala`, `GameService.scala`
- Test: `modules/server/src/test/scala/yams/server/GameServiceSuite.scala`,
  `.../TestIdSource.scala`

**Interfaces:**
- Consumes: all of `core`.
- Produces:
  - `opaque type PlayerToken = String` (32 random bytes, URL-safe base64).
  - `trait IdSource { def gameId: IO[GameId]; def playerId: IO[PlayerId]; def joinCode: IO[JoinCode]; def token: IO[PlayerToken] }`;
    `IdSource.live: IO[IdSource]` (SecureRandom + `UUIDGen`); `TestIdSource` deterministic.
  - `final case class StoredGame(game: Game, tokens: Map[PlayerToken, PlayerId], lastTouched: Instant)`
  - `trait GameRepository { def insert(g: StoredGame): IO[Unit]; def get(id: GameId): IO[Option[StoredGame]];
    def idFor(code: JoinCode): IO[Option[GameId]];
    def modify[A](id: GameId)(f: StoredGame => IO[(StoredGame, A)]): IO[Option[A]];
    def evictIdle(now: Instant, maxIdle: FiniteDuration): IO[Int] }`
    — `InMemoryGameRepository.make: IO[GameRepository]`: `Ref[IO, Map[GameId, AtomicCell[IO, StoredGame]]]`
    plus a `Ref` join-code index; `modify` runs `f` inside that game's `AtomicCell.evalModify`.
  - `trait GameHub { def publish(id: GameId, g: Game): IO[Unit]; def subscribe(id: GameId): Stream[IO, Game]; def remove(id: GameId): IO[Unit] }`
    — one `Topic[IO, Game]` per game; subscriber queue bounded at 16.
  - `enum AppError { Domain(e: DomainError); UnknownGame; Unauthorized }`
  - `final case class Joined(gameId: GameId, joinCode: JoinCode, playerId: PlayerId, token: PlayerToken)`
  - `final class GameService(repo, hub, ids: IdSource, clock: Clock[IO])` with, all returning
    `IO[Either[AppError, _]]`: `create(name: String): Joined`, `join(code: String, name: String): Joined`,
    `start(id, token): Game`, `view(id, token): Game`,
    `score(id, token, forPlayer: PlayerId, category: Category, points: Int): Game`,
    `extraYams(id, token, forPlayer, crossOut: Category): Game`, `undo(id, token): Game`,
    `result(id, token): (Game, List[Standing])`, and
    `live(id, token): IO[Either[AppError, Stream[IO, Game]]]` (emits current game first, then updates).
  - Join code collision: regenerate until `repo.idFor` is empty. Unknown code → `UnknownGame`;
    unknown token → `Unauthorized`. Every successful write updates `lastTouched` and publishes
    the new `Game` **inside** `modify` so publish order matches write order.
  - `GameService.evictLoop(every: FiniteDuration, maxIdle: FiniteDuration): Stream[IO, Unit]`
    (evicts from repo and hub).

- [ ] **Step 1: Write the failing tests** (`CatsEffectSuite`): create + join + start happy path;
  `wrong token is Unauthorized`; `unknown join code is UnknownGame`;
  `concurrent submissions for one turn: one succeeds, one is STALE_TURN`
  (`parTupled` of two `score` calls for the same `forPlayer`);
  `evictIdle removes games idle longer than 24h` (using `TestControl` / fixed clock).
- [ ] **Step 2: Run** `sbt server/test` → FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Commit** `Add in-memory game store and game service`.

### Task 7: REST routes, JSON and error mapping

**Files:**
- Create: `modules/server/src/main/scala/yams/server/json/Dtos.scala`,
  `.../json/Codecs.scala`, `.../ErrorMapping.scala`, `.../routes/GameRoutes.scala`
- Test: `modules/server/src/test/scala/yams/server/routes/GameRoutesSuite.scala`

**Interfaces:**
- Consumes: `GameService`, `AppError`, `DomainError`.
- Produces: `GameRoutes(service: GameService): HttpRoutes[IO]` mounted under `/api/v1`, exactly
  the endpoints in the spec table (except `/live`, Task 8). Token header `X-Player-Token`.
- DTOs (camelCase JSON; enums as `UPPER_SNAKE_CASE`, e.g. `THREE_OF_A_KIND`):
  - Requests: `CreateGameRequest(playerName)`, `JoinGameRequest(joinCode, playerName)`,
    `ScoreRequest(playerId, category, points)`, `ExtraYamsRequest(playerId, crossOut)`.
  - `JoinedResponse(gameId, joinCode, playerId, playerToken)` (201 for create, 200 for join).
  - `GameView(id, joinCode, status: LOBBY|IN_PROGRESS|FINISHED, hostId, players: [{id, name}],
    currentPlayerId: nullable, sheets: [{playerId, boxes: {CATEGORY: points}, extraYams: {crossOut} | null,
    upperTotal, bonus, lowerTotal, total}], lastAction: {type: SCORED|EXTRA_YAMS, playerId, enteredBy,
    category, points | crossOut} | null)` — returned by start, view, scores, extra-yams, undo.
    Never contains tokens.
  - Error body `{ "code": ..., "details": {...} }`.
- Status mapping (`ErrorMapping.toResponse(e: AppError): Response[IO]`):

| Code | Status |
|---|---|
| `INVALID_REQUEST` (malformed JSON / unknown enum / non-integer points) | 400 |
| `INVALID_PLAYER_NAME`, `INVALID_JOIN_CODE` | 400 |
| `UNAUTHORIZED` (missing/unknown token), `UNKNOWN_PLAYER` | 401 |
| `NOT_HOST` | 403 |
| `UNKNOWN_GAME` | 404 |
| `STALE_TURN`, `CATEGORY_ALREADY_FILLED`, `GAME_NOT_STARTED`, `GAME_FINISHED`, `GAME_ALREADY_STARTED`, `GAME_NOT_FINISHED`, `GAME_FULL`, `NAME_TAKEN`, `NOTHING_TO_UNDO` | 409 |
| `INVALID_POINTS`, `EXTRA_YAMS_NOT_ALLOWED` | 422 |

  `details` carries `category`/`value` for `INVALID_POINTS` and `category` for
  `CATEGORY_ALREADY_FILLED`; `{}` otherwise. The match over `DomainError` is exhaustive.

- [ ] **Step 1: Write the failing tests** (routes run in memory via `.orNotFound.run`): one
  happy-path test per endpoint; one test per row of the status table; `points: 3.5` →
  400 `INVALID_REQUEST`; `GameView` JSON for a started 2-player game matches an expected JSON
  literal (fixed ids from `TestIdSource`).
- [ ] **Step 2: Run** `sbt server/test` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Commit** `Add REST routes and error mapping`.

### Task 8: Live updates over WebSocket

**Files:**
- Create: `modules/server/src/main/scala/yams/server/routes/LiveRoutes.scala`
- Test: `modules/server/src/test/scala/yams/server/routes/LiveRoutesSuite.scala`

**Interfaces:**
- Produces: `LiveRoutes(service: GameService, ws: WebSocketBuilder2[IO]): HttpRoutes[IO]` at
  `GET /api/v1/games/{id}/live?token=…` (query param, since browsers cannot set headers on
  WebSocket requests). Each frame is a `GameView` JSON text frame. Unknown game / token → plain
  404 / 401 before upgrade. Incoming frames are ignored.

- [ ] **Step 1: Write the failing tests** against `GameService.live` (the stream the route
  sends): `late subscriber receives current snapshot first`; `two subscribers both receive the
  snapshot after a score`; `a subscriber that never reads does not block scoring` (scoring 20
  times with an unread subscriber completes).
- [ ] **Step 2: Run** `sbt server/test` → FAIL.
- [ ] **Step 3: Implement** `LiveRoutes` (map stream to `WebSocketFrame.Text(GameView JSON)`).
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Commit** `Add live game updates over WebSocket`.

### Task 9: Printable result, config and Main

**Files:**
- Create: `modules/server/src/main/scala/yams/server/ResultText.scala`,
  `.../AppConfig.scala`, `.../Main.scala`, `modules/server/src/main/resources/logback.xml`
- Modify: `.../routes/GameRoutes.scala` (`/result`), `README.md` (how to run)
- Test: `modules/server/src/test/scala/yams/server/ResultTextSuite.scala`, `GameRoutesSuite` (result)

**Interfaces:**
- `GET /games/{id}/result`: JSON `ResultResponse(standings: [{place, playerId, name, total}],
  sheets: [same as GameView.sheets])` by default; `text/plain; charset=UTF-8` when
  `Accept: text/plain`. `GAME_NOT_FINISHED` (409) before the end.
- `ResultText.render(game: Game.Finished, standings: List[Standing]): String` — layout:
  line 1 `YAMS - FINAL RESULT`, line 2 `Game <joinCode>`, blank line, standings table
  (`Place  Player  Total`), blank line, sheet table with one column per player (turn order) and
  rows in sheet order `Ones … Sixes, Upper total, Bonus, Three of a kind, Four of a kind,
  Full house, Small straight, Large straight, Yams, Chance, Extra Yams, Lower total, Total`.
  Columns right-aligned, plain ASCII only.
- `AppConfig(host: Host, port: Port, idleTimeout: FiniteDuration, evictionEvery: FiniteDuration)`
  from env `YAMS_HTTP_HOST` (default `0.0.0.0`), `YAMS_HTTP_PORT` (`8080`),
  `YAMS_GAME_IDLE_TIMEOUT` (`24h`), `YAMS_EVICTION_INTERVAL` (`1h`).
- `Main extends IOApp.Simple`: loads config, builds repo/hub/ids/service, runs Ember server with
  `GameRoutes <+> LiveRoutes` and `GameService.evictLoop` concurrently, logs startup.

- [ ] **Step 1: Write the failing tests:** `ResultText` renders an expected string for a fixed
  finished 2-player game (golden string in the test); result endpoint JSON and text variants;
  `result before the end is 409 GAME_NOT_FINISHED`.
- [ ] **Step 2: Run** `sbt server/test` → FAIL.
- [ ] **Step 3: Implement**; add a "Running" section to `README.md` (SDKMAN install lines,
  `sbt server/run`, env vars).
- [ ] **Step 4: Run** `sbt check` → green.
- [ ] **Step 5: Manual check:** `sbt server/run`; with `curl` create a game, join a second
  player, start, play all 26 actions (script it in a scratch shell loop), watch
  `websocat ws://localhost:8080/api/v1/games/<id>/live?token=<t>` receive each snapshot, then
  `curl -H 'Accept: text/plain' …/result` prints the table.
- [ ] **Step 6: Commit** `Add printable result, config and server entry point`.
