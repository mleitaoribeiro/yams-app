# AGENTS.md

Guidance for anyone (human or AI agent) working in this repository. Read it before writing code.
When this file and the code disagree, fix one of them in the same change.

## 1. Project

`yams-app` replaces the paper score sheet of **Yams**, a five-dice game. Players still roll real
dice at the table; the app records scores, enforces the rules, and computes totals.

- Players join a **shared game** from their own phones and see every score update live. Someone
  without a phone is added by name and the others enter their scores; with no internet, one phone
  keeps the sheet for everyone (offline game).
- This repository holds the Scala HTTP + WebSocket backend and, in `frontend/`, the web frontend.
  Code, API, identifiers, logs and docs are in **English**. The frontend is in **Portuguese and
  English**; the backend never returns user-facing text, only stable codes the frontend translates.
- Business rules are the heart of the project. They live in a pure module with no framework
  dependencies and are the most heavily tested code in the repo. The offline game runs a TypeScript
  port of them (`frontend/src/offline/`): a rule change goes into both.

Design specs live in `docs/superpowers/specs/`. The game rules spec is the source of truth for
scoring; this file only fixes the vocabulary.

## 2. Domain vocabulary

Use these names in code. The Portuguese column is what the frontend shows;
the English UI uses plain English names for the same boxes ("Three of a kind", "Small straight").

| Code name        | Score-sheet name (PT) | Meaning                                  |
|------------------|-----------------------|------------------------------------------|
| `Game`           | Jogo                  | One shared session with its players      |
| `Player`         | Jogador               | A participant in a game                  |
| `ScoreSheet`     | Folha                 | One player's column of boxes             |
| `Category`       | Casa                  | One box on the sheet                     |
| `Ones` … `Sixes` | 1 … 6                 | Upper section                            |
| `UpperBonus`     | Bónus                 | Derived, never entered directly          |
| `ThreeOfAKind`   | Triângulo             | Three equal dice; scores all five dice   |
| `FourOfAKind`    | Quadrado              | Four equal dice; scores all five dice    |
| `FullHouse`      | Full House            | Three of a kind + a pair                 |
| `SmallStraight`  | Pequena sequência     | Four consecutive values                  |
| `LargeStraight`  | Grande sequência      | Five consecutive values                  |
| `Yams`           | Yams                  | All five dice the same                   |
| `Chance`         | Chance                | Any dice                                 |
| `ExtraYams`      | Yams extra            | Second Yams: +50, another box set to 0   |
| cross-out        | Riscar                | Entering 0 in any box                    |
| `Turn`           | Vez                   | Current player, round, who has played it |
| `Entry`          | —                     | How a score counts: a turn or a catch-up |
| owed boxes       | faltam 2              | Boxes a player is behind; fillable out of turn (catch-up) |
| `Move`           | Jogada                | One change in the history: score, extra Yams or correction |
| `correct`        | Corrigir              | Replace or delete (Apagar) a filled box  |
| `rewind`         | Anular                | Revert a move and every move after it    |
| `undo`           | —                     | API only: rewind the latest move, for old cached apps |
| `reorder`        | Mover                 | Change the seat order; the first seat starts |
| `hasPhone = false` | (sem telemóvel)     | Player added by name, without a phone    |
| `Cancelled`      | Jogo cancelado        | Game state: the host ended it for everyone |
| leave            | Sair do jogo          | Frontend only: close the screen, stay in the game |
| `JoinCode`       | Código                | Short code used to join a game           |

Exact scoring per category is defined in
`docs/superpowers/specs/2026-12-06-yams-backend-design.md`, not here.

## 3. Stack

| Concern        | Choice                                      | Version   |
|----------------|---------------------------------------------|-----------|
| Language       | Scala 3 (LTS)                               | 3.9.0     |
| Build          | sbt                                         | 1.13.1    |
| JDK            | Azul Zulu (OpenJDK)                         | 21        |
| Effects        | cats-effect                                 | 3.7.1     |
| FP core        | cats                                        | 2.13.0    |
| Streaming      | fs2                                         | 3.16.0    |
| HTTP / WS      | http4s (Ember server + DSL + circe)         | 0.23.39   |
| JSON           | circe                                       | 0.14.17   |
| Config         | ciris                                       | 3.15.2    |
| Logging        | log4cats-slf4j + logback-classic            | 2.8.0 / 1.6.8 |
| Tests          | munit, munit-cats-effect, munit-scalacheck  | 1.3.6 / 2.2.1 / 1.3.1 |
| Test clock     | cats-effect-testkit (`TestControl`)         | 3.7.1     |
| Formatting     | scalafmt (sbt-scalafmt)                     | 3.11.5 (plugin 2.6.2) |
| Linting        | scalafix (sbt-scalafix)                     | 0.14.10   |
| Compiler flags | sbt-tpolecat                                | 0.5.7     |
| Hot restart    | sbt-revolver                                | 0.10.0    |
| Packaging      | sbt-native-packager (`server/stage`)        | 1.11.1    |
| Container      | Docker (Zulu JDK 21 build, Zulu JRE 21 run) | —         |
| Frontend       | Node, Vite, React, TypeScript, Vitest, oxlint (in `frontend/`) | Node 26.14.0 |

Rules:
- Pin every version in `project/Dependencies.scala`. No version ranges, no `latest`.
- Use stable releases only (no `-M`, `-RC`). http4s stays on 0.23.x until 1.0 is final.
- Adding a dependency needs a reason in the commit message. Prefer the Typelevel ecosystem; do
  not mix in ZIO, Akka/Pekko, Play or Java HTTP frameworks.

## 4. Layout

```
build.sbt
project/
  build.properties          # sbt.version
  plugins.sbt
  Dependencies.scala
modules/
  core/                     # pure domain: rules, scoring, game state machine
    src/main/scala/yams/core/...
    src/test/scala/yams/core/...
  server/                   # http4s routes, WebSocket, JSON codecs, config, wiring
    src/main/scala/yams/server/...
    src/main/resources/     # logback.xml, application defaults
    src/test/scala/yams/server/...
frontend/                   # phone web app: Vite, React, TypeScript (pt + en); `npm` commands run here
docs/
  getting-started.md        # local setup and a curl walkthrough
  superpowers/specs/        # design documents
Dockerfile                  # three-stage image: Node builds frontend/, sbt server/stage, then a JRE runtime
compose.yaml                # local run: docker compose up --build
render.yaml                 # Render blueprint: one free Docker web service built from the Dockerfile
```

Dependency direction is one-way: `server` → `core`. `core` depends on **cats-core only**
(no cats-effect, no http4s, no circe). If something in `core` wants `IO`, it belongs in `server`.

Base package: `yams`. One top-level public type per file, file named after it. Two deliberate
exceptions group a cohesive set: `core/Ids.scala` holds the opaque id types (`GameId`,
`PlayerId`, `JoinCode`, `PlayerName`) and `server/json/Dtos.scala` holds the wire DTOs, each
companion object right after its type. Do not add other grouping files.

## 5. Commands

Tooling is installed with [SDKMAN!](https://sdkman.io) (`sdk install java 21.0.13.0+9-zulu`,
`sdk install sbt 1.13.1`). Scala itself is fetched by sbt; no separate install is needed.

```bash
sbt compile                 # compile everything
sbt test                    # all tests
sbt core/test               # domain tests only (fast)
sbt "server/run"            # start the server
sbt "~server/reStart"       # hot restart on change (sbt-revolver)
sbt server/stage            # runnable app in modules/server/target/universal/stage
docker compose up --build   # build the image and run it on localhost:8080
sbt scalafmtAll scalafmtSbt # format code and build files
sbt "scalafixAll"           # apply lint rewrites
sbt check                   # CI gate: format check + scalafix --check + test (alias in build.sbt)

# Frontend (needs Node 26.14.0, see docs/getting-started.md)
cd frontend
npm install                 # install dependencies
npm run dev                 # dev server on :5173, proxies /api to :8080
npm test                    # unit and component tests
npm run lint                # lint
npm run build               # type-check and build
```

Run `sbt check` before every commit. It must pass with zero warnings. A change under `frontend/` must
also pass `npm test`, `npm run lint` and `npm run build`, run in `frontend/`.

## 6. Compiler settings

- `sbt-tpolecat` sets strict `scalacOptions`. Use `tpolecatDefaultOptionsMode := CiMode` in CI
  so **warnings are errors**; local dev may use `DevMode`.
- Additionally enable `-Wunused:all`, `-Wvalue-discard` and `-Wnonunit-statement`.
- `-Yexplicit-nulls` is **not** used (Java interop cost); instead, never produce `null` (see §8).
- Do not silence warnings with `@nowarn` without a comment explaining why.

## 7. Formatting and lint

`.scalafmt.conf`:

```hocon
version = "3.11.5"
runner.dialect = scala3
maxColumn = 110
align.preset = more
indent.main = 2
newlines.source = keep
rewrite.scala3.convertToNewSyntax = true
rewrite.scala3.removeOptionalBraces = true
rewrite.scala3.insertEndMarkerMinLines = 30
rewrite.rules = [Imports, RedundantBraces, RedundantParens, SortModifiers]
rewrite.imports.sort = scalastyle
rewrite.imports.groups = [
  ["yams\\..*"],
  ["cats\\..*", "fs2\\..*", "org\\.http4s\\..*", "io\\.circe\\..*"],
  [".*"]
]
docstrings.style = Asterisk
trailingCommas = multiple

# The sbt meta-build is Scala 2.12: keep braces and the old syntax there.
fileOverride {
  "glob:**/project/**.scala" {
    runner.dialect = scala212
    rewrite.scala3.convertToNewSyntax = false
    rewrite.scala3.removeOptionalBraces = false
    rewrite.scala3.insertEndMarkerMinLines = 0
  }
  "glob:**/*.sbt" {
    runner.dialect = sbt1
    rewrite.scala3.convertToNewSyntax = false
    rewrite.scala3.removeOptionalBraces = false
    rewrite.scala3.insertEndMarkerMinLines = 0
  }
}
```

`.scalafix.conf`:

```hocon
rules = [OrganizeImports, RemoveUnused, DisableSyntax, LeakingImplicitClassVal, NoValInForComprehension]
DisableSyntax.noNulls = true
DisableSyntax.noReturns = true
DisableSyntax.noWhileLoops = true
DisableSyntax.noVars = true
DisableSyntax.noThrows = true
DisableSyntax.noAsInstanceOf = true
DisableSyntax.noIsInstanceOf = true
DisableSyntax.noFinalize = true
OrganizeImports.removeUnused = true
OrganizeImports.targetDialect = Scala3
# Same groups and layout as scalafmt (rewrite.imports.groups), so the two tools agree.
OrganizeImports.groups = ["re:yams\\.", "re:(cats|fs2|org\\.http4s|io\\.circe)\\.", "*"]
OrganizeImports.groupedImports = Explode
OrganizeImports.importsOrder = Ascii
```

The sbt meta-build (`project/*.scala`, `*.sbt`) is Scala 2.12 syntax, hence the `fileOverride`.
The build sets `tpolecatDefaultOptionsMode := CiMode` for everyone, so warnings are errors locally too.
Never hand-format; run the formatter. Formatting-only changes go in their own commit.

## 8. Scala 3 style

- **Syntax:** significant indentation (braceless), `end` markers on blocks ≥ 30 lines, `then` in
  `if`. New `import a.*` / `given` syntax only.
- **Data:** model with `enum` and `case class`. Make illegal states unrepresentable: a filled box
  and an empty box are different types/cases, not an `Option[Int]` plus a flag.
- **Primitives:** wrap domain values in `opaque type` with a smart constructor returning
  `Either[DomainError, A]` (e.g. `DieValue`, `PlayerName`, `GameId`). Raw `Int`/`String` must not
  cross a module boundary for domain concepts.
- **Totality:** every function is total. No `null`, `throw`, `return`, `var`, `while`,
  `asInstanceOf`, `isInstanceOf`, `.get` on `Option`/`Either`/`Try`, `.head` on possibly-empty
  collections. Use `NonEmptyList`/`NonEmptyChain` when non-emptiness is a rule.
- **Pattern matching:** exhaustive; no wildcard `case _` on sealed/enum types (it hides new cases).
- **Immutability:** all state is immutable values; change produces a new value. The only mutable
  state lives in cats-effect `Ref`/`AtomicCell` in `server`.
- **Givens:** derive type-class instances with `derives` where available (`Eq`, `Show`,
  circe `Codec`); keep explicit `given`s in the companion object. No orphan instances except
  circe codecs, which live in `server` (keep `core` free of JSON).
- **Visibility:** default to `private`/`private[yams]`; public surface is deliberate.
- **Naming:** types `UpperCamel`, values/methods `lowerCamel`, constants `UpperCamel`. Methods
  returning `Boolean` read as questions (`isComplete`, `canScore`). No abbreviations except `id`.
- **Size:** methods ≲ 20 lines, files ≲ 300 lines. Split by responsibility, not by layer.
- **Comments:** explain *why*, not *what*. Scaladoc on every public type and method in `core`.

## 9. Effects and concurrency (server)

- `IO` is used directly in `server`; do not introduce tagless-final (`F[_]`) abstractions unless
  a second effect type is actually needed. Keep algebras as plain traits returning `IO`.
- Pure logic never runs inside `IO`. Call `core` functions, then lift results.
- Acquire everything (server, clients, topics, files) as `Resource`; compose in one `Resource`
  in `Main` and `useForever`. `Main` extends `IOApp.Simple`.
- Shared mutable state: `Ref` for simple updates, `AtomicCell` when the update itself is
  effectful. Per-game state is a `Ref[Map[GameId, AtomicCell[IO, StoredGame]]]`. Never
  `synchronized`, Java locks, or `var`.
- Concurrent updates to one game must be serialized per game (one `AtomicCell` per game) so two
  phones scoring at once cannot corrupt state.
- Live updates: one `fs2.concurrent.SignallingRef` per game holding the latest full snapshot;
  WebSocket connections subscribe and receive it after each change. A slow client skips
  intermediate snapshots and gets the newest, so it never blocks the game (a `Topic` would block
  publishers once a subscriber's queue fills). Any queue or topic you add must be bounded.
- Never block a compute thread. Wrap unavoidable blocking calls in `IO.blocking`.
- No `unsafeRunSync` outside tests' harness code.

## 10. Errors

- `core` returns `Either[DomainError, A]` (or `ValidatedNec` when collecting several errors).
  `DomainError` is a sealed `enum` with one case per business-rule violation
  (e.g. `CategoryAlreadyFilled`, `StaleTurn`, `StalePlayers`, `CorrectionNotAllowed`).
- `server` maps each `DomainError` case to an HTTP status and a stable machine code
  (`"CATEGORY_ALREADY_FILLED"`) that the frontend (Portuguese and English) translates. Never send exception
  messages or stack traces to clients.
- Unexpected failures (bugs, infra) stay in `IO`'s error channel, are logged once at the edge,
  and become `500` with a generic body.
- Do not use exceptions for control flow; do not catch `Throwable` except at the edge.

## 11. HTTP API conventions

- JSON over HTTP for commands and queries; WebSocket for live game updates.
- Paths are kebab-case, with plural nouns for collections (`/games`, `/games/{gameId}/players`,
  `/games/{gameId}/scores`) and a sub-path for an action or setting of a game (`/start`, `/rewind`,
  `/order`). Version prefix `/api/v1`.
- The API changes only additively: phones cache the app, so an old one meets a newer server.
- JSON fields `camelCase`. Enums serialize as `UPPER_SNAKE_CASE` strings (`"THREE_OF_A_KIND"`).
- Request/response DTOs are separate from domain types and live in `server`; map explicitly.
  Never expose domain types directly as JSON.
- Validate at the boundary: decode DTO → smart constructors → domain. Decoding failures are `400`
  with field-level errors.
- Error body shape: `{ "code": "CATEGORY_ALREADY_FILLED", "details": { ... } }`.
- Every route has at least one test run in memory through `Edge(routes)` (the same `HttpApp` `Main`
  serves), with no real network.

## 12. Configuration and logging

- Configuration via **ciris** from environment variables with safe local defaults
  (`YAMS_HTTP_PORT`, `YAMS_HTTP_HOST`, …). Load once in `Main`; pass typed config down.
- Log via `log4cats` (`Logger[IO]`), backed by logback. Structured, single-line messages with
  context (`gameId`, `playerId`). Log levels: `error` = needs attention, `warn` = unexpected but
  handled, `info` = lifecycle (startup, game created/finished), `debug` = everything else.
- Never log secrets or full request bodies.

## 13. Testing

- **Test-first** for business rules: write the failing test, then the code.
- `core`: munit + **scalacheck properties** for scoring (e.g. every valid points value for a
  category is accepted and every other value rejected; upper bonus applies iff upper total ≥ 63;
  grand total = sum of its parts). Add
  example-based tests for every rule in the rules spec, named after the rule.
- `server`: `munit-cats-effect` (`CatsEffectSuite`); test routes in-memory, test WebSocket
  broadcast with two subscribers and concurrent writes.
- Tests are deterministic: no `Thread.sleep`, no wall clock (inject `Clock`/use `TestControl`),
  no random without a fixed seed.
- A bug fix starts with a test that reproduces it.
- Coverage is not a target; every business rule and every `DomainError` case being exercised is.

## 14. Git

- Branch from `main`: `feature/<short-name>`, `fix/<short-name>`.
- Small commits, imperative subject ≤ 72 chars (`Add scoring for FullHouse`), body explains why.
- Each commit compiles and passes `sbt check` (and, under `frontend/`, `npm test`, `npm run lint` and
  `npm run build`).
- Never commit secrets, `.env`, IDE folders, `target/`, `.bsp/`, `.metals/`, `.bloop/`.

## 15. Definition of done

A change is done when:
1. `sbt check` passes with zero warnings; for `frontend/` changes, `npm test`, `npm run lint` and
   `npm run build` pass too.
2. New/changed business rules have tests, including at least one property where it makes sense.
3. Public `core` API has Scaladoc; the rules spec and this file still match the code.
4. New error cases have a stable code and an HTTP mapping.
5. No `TODO` without an owner and a reason.

## 16. Don'ts (quick list)

- No `null`, `throw`, `var`, `return`, `Any`, `asInstanceOf`, `.get`, `Await`, `Thread.sleep`.
- No framework or JSON types in `core`.
- No user-facing Portuguese strings in the backend.
- No blocking in `IO` without `IO.blocking`.
- No unbounded queues or topics.
- No wildcard `case _` over enums.
- No new dependency without a stated reason.
