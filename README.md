# yams-app

A digital score sheet for **Yams**, the five-dice game. Players still roll real dice at the table. The app
records scores, enforces the rules and computes totals. Every player joins a shared game from their own
phone and sees each score update live.

This repository holds the **backend**, a Scala 3 HTTP + WebSocket service, and the **frontend** in
[`frontend/`](frontend/), a phone web app in Portuguese and English. The backend only returns stable
machine codes, which the frontend translates.

## Quick start

With Docker:

```bash
docker compose up --build
```

With sbt (JDK 21 and sbt 1.13.1, see below), the API only:

```bash
sbt server/run
```

With sbt, the whole app (also needs Node.js, see [Frontend](#frontend)): build the web app once, then
point the server at it:

```bash
cd frontend && npm install && npm run build && cd ..
YAMS_STATIC_DIR="$PWD/frontend/dist" sbt server/run
```

With Docker, or with sbt and `YAMS_STATIC_DIR`, the whole app is at `http://localhost:8080` (phones on
the same Wi-Fi: `http://<mac-ip>:8080`). Either way, the API is at `http://localhost:8080/api/v1`. **[docs/getting-started.md](docs/getting-started.md)**
has the full setup, configuration, a walkthrough of a two-player game with `curl`, and troubleshooting.

## Features

- Create a game, share its six-character join code, and let others join from their phones.
- Score each category with rule checks: allowed points per box, no box filled twice, turn order, crossing
  a box out with 0.
- Play in seat order: anyone can reorder players, before and during the game, and add players who have
  no phone.
- Upper-section bonus, extra Yams (+50, another box set to 0), totals and ranking computed for you.
- Correct or empty any filled box, refill owed boxes out of turn, and rewind any number of moves, all
  guarded so a stale screen cannot change the wrong thing.
- The host can cancel a game for everyone; any player can leave the screen and come back later.
- Live updates over WebSocket: every player receives the full game snapshot after each change.
- Printable final result (`Accept: text/plain`).
- Phone web app in Portuguese and English, with a language switch.
- The screen stays on while a game is in progress, where the phone and browser allow it.
- Offline play on one phone: everyone shares a single phone and no server is needed.
- Once loaded, the app opens without internet (service worker); online games need a connection.
- Idle games are evicted automatically. State is in memory, so nothing survives a restart.

## Tech stack

Scala 3.9 · sbt 1.13 · JDK 21 (Azul Zulu) · cats-effect 3 · fs2 · http4s 0.23 (Ember) · circe ·
ciris · log4cats + logback · munit + ScalaCheck. Exact versions are pinned in
[`project/Dependencies.scala`](project/Dependencies.scala) and listed in [`AGENTS.md`](AGENTS.md).

Frontend: Node 26.14.0 · Vite · React · TypeScript · Vitest · oxlint.

## Frontend

The phone web app lives in `frontend/` (Vite, React, TypeScript). It talks to the backend through the
`/api` proxy, so start the backend first (`sbt server/run` or `docker compose up --build`). It needs
Node.js, see [docs/getting-started.md](docs/getting-started.md#4-run-the-frontend).

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
npm test         # unit and component tests
```

To use it from phones, put them on the same Wi-Fi as your computer and open `http://<mac-ip>:5173`.

## Deploy to Render

[Render](https://render.com) can host the whole app for free, with HTTPS. [`render.yaml`](render.yaml)
describes one free Docker web service built from the `Dockerfile`. These steps are yours to do:

1. Push this repository to GitHub.
2. Create a Render account.
3. In the Render dashboard choose **New → Blueprint** and pick the repository. Render builds the image
   and gives you an address ending in `.onrender.com`. Open it on any phone.
4. Later pushes to the default branch redeploy automatically.

Caveats of the free plan: the service sleeps after about 15 minutes without traffic, and the first load
after that takes about a minute. Games are kept in memory, so they are lost whenever the service sleeps
or restarts.

## Project layout

```
modules/
  core/     pure domain: rules, scoring, game state machine (depends on cats-core only)
  server/   http4s routes, WebSocket, JSON codecs, config, wiring
frontend/   phone web app (Vite, React, TypeScript), Portuguese and English
docs/
  getting-started.md        local setup
  superpowers/specs/        design spec, including the game rules (source of truth for scoring)
  superpowers/plans/        implementation plan
Dockerfile, compose.yaml    container build (server + frontend) and local run
render.yaml                 Render blueprint
```

## Configuration

Read from environment variables at startup. All are optional:

| Variable                 | Default   | Meaning                                         |
|--------------------------|-----------|-------------------------------------------------|
| `YAMS_HTTP_HOST`         | `0.0.0.0` | Interface to bind                               |
| `YAMS_HTTP_PORT`         | `8080`    | Port to listen on                               |
| `YAMS_GAME_IDLE_TIMEOUT` | `24h`     | A game nobody wrote to for this long is evicted |
| `YAMS_EVICTION_INTERVAL` | `1h`      | How often idle games are looked for             |
| `YAMS_STATIC_DIR`        | unset     | Directory of the built frontend to serve; unset serves only the API |

Durations are a number and a unit, e.g. `90s`, `30m`, `24h`, and must be positive. The server refuses to
start otherwise. Under Docker Compose, `YAMS_HTTP_PORT` is the published host port, and `JAVA_OPTS` passes
extra JVM flags.

## API

All paths are under `/api/v1`. JSON fields are `camelCase`. Categories are `UPPER_SNAKE_CASE`: `ONES` …
`SIXES`, `THREE_OF_A_KIND`, `FOUR_OF_A_KIND`, `FULL_HOUSE`, `SMALL_STRAIGHT`, `LARGE_STRAIGHT`, `YAMS`,
`CHANCE`.

| Method | Path                         | Body                                  | Returns                          |
|--------|------------------------------|---------------------------------------|----------------------------------|
| POST   | `/games`                     | `{playerName}`                        | `201` ids + `playerToken`        |
| POST   | `/games/join`                | `{joinCode, playerName}`              | `200` ids + `playerToken`        |
| POST   | `/games/{gameId}/start`      | none (host only)                      | game snapshot                    |
| POST   | `/games/{gameId}/cancel`     | none (host only)                      | game snapshot, status `CANCELLED` |
| GET    | `/games/{gameId}`            | none                                  | game snapshot                    |
| POST   | `/games/{gameId}/scores`     | `{playerId, category, points, catchUp?, round?, owed?}` | game snapshot  |
| POST   | `/games/{gameId}/extra-yams` | `{playerId, crossOut, catchUp?, round?, owed?}` | game snapshot          |
| POST   | `/games/{gameId}/corrections` | `{playerId, category, seen, points}` | game snapshot                    |
| POST   | `/games/{gameId}/rewind`     | `{to, latest}`                        | game snapshot                    |
| POST   | `/games/{gameId}/undo`       | `{playerId}`                          | game snapshot                    |
| PUT    | `/games/{gameId}/order`      | `{playerIds, seen}`                   | game snapshot                    |
| POST   | `/games/{gameId}/players`    | `{playerName}`                        | game snapshot                    |
| DELETE | `/games/{gameId}/players/{playerId}` | none                          | game snapshot                    |
| GET    | `/games/{gameId}/result`     | none (finished games)                 | ranking + sheets, or plain text  |
| GET    | `/games/{gameId}/live`       | WebSocket, `?token=<playerToken>`     | a snapshot after every change    |

**Authentication.** Creating or joining returns a `playerToken`. Every other REST call must send it in the
`X-Player-Token` header, or it is refused with `401 UNAUTHORIZED`. The WebSocket takes it as the `token`
query parameter, because browsers cannot set headers on WebSocket requests.

**Catching up.** A player owes boxes (`owed` on their sheet) after one of theirs is emptied, or when they
join late. With `catchUp: true` a score or extra Yams fills an owed box, in or out of turn, and passes no
turn. Without it, `playerId` must be the player whose turn it is.

**Corrections and rewind.** Any player may correct any filled box: `seen` is its current value and `points`
the new one, or `null` to empty it. `points` must always be present. `rewind` reverts the move numbered
`to` and every later one; `latest` is the number of the most recent move. `undo` reverts only the latest
move, and not a correction.

**Seats and players without a phone.** Any player may, before the game is finished or cancelled, reorder
the seats (`playerIds` is the new full order; the turn and the sheets stay as they are), add a player by name
and remove one. An added player has `hasPhone: false` and no token, so the others enter their scores. Only a
player without a phone, with no move in the history and not the last one left, can be removed.

**Stale screens.** `scores` and `extra-yams` say what the sender saw: `round` for a turn, `owed` for a
catch-up (both optional, unchecked when absent). `corrections` sends `seen`, `rewind` sends `latest`, and
`undo` names the player of the most recent move. If the game moved on in the meantime, the request is
refused with `409 STALE_TURN` instead of changing someone else's sheet. `order` sends the order `seen`; if
the seats changed, or a request is about a player who is not in the game, it is `409 STALE_PLAYERS`.

**Snapshot.** Besides the sheets and `currentPlayerId`, it carries `hasPhone` on each player, `owed` on each
sheet, the `round` (`null` outside a started game) and `moves`, oldest first:
`{number, type, playerId, enteredBy, category, points?, before?}` with `type` `SCORED`, `EXTRA_YAMS` (its
`category` is the crossed-out box) or `CORRECTED` (no `points` when the box was emptied). `lastAction` is
kept for older apps and is `null` while the latest move is a correction.

```bash
curl -X POST localhost:8080/api/v1/games/$GAME_ID/scores \
  -H "X-Player-Token: $TOKEN" -H 'Content-Type: application/json' \
  -d '{"playerId":"'$CURRENT_PLAYER_ID'","category":"FULL_HOUSE","points":25}'
```

### Errors

Every error has the body `{"code": "...", "details": {...}}`. Request bodies are limited to 16 KiB.

| Status | Codes |
|--------|-------|
| 400 | `INVALID_REQUEST` (malformed JSON or field, with `details.reason`), `INVALID_PLAYER_NAME`, `INVALID_JOIN_CODE` |
| 401 | `UNAUTHORIZED`, `UNKNOWN_PLAYER` |
| 403 | `NOT_HOST` |
| 404 | `UNKNOWN_GAME`, `NOT_FOUND` |
| 409 | `STALE_TURN`, `CATEGORY_ALREADY_FILLED` (with `details.category`), `NAME_TAKEN`, `GAME_FULL`, `GAME_ALREADY_STARTED`, `GAME_NOT_STARTED`, `GAME_FINISHED`, `GAME_NOT_FINISHED`, `GAME_CANCELLED`, `NOTHING_TO_UNDO`, `STALE_PLAYERS`, `PLAYER_NOT_REMOVABLE` |
| 413 | `PAYLOAD_TOO_LARGE` (with `details.maxBytes`) |
| 422 | `INVALID_POINTS` (with `details.category` and `details.value`), `EXTRA_YAMS_NOT_ALLOWED`, `CORRECTION_NOT_ALLOWED` (with `details.category`) |
| 500 | `INTERNAL_ERROR` (logged on the server; no internals in the body) |

## Development

```bash
sbt test                    # all tests
sbt core/test               # domain tests only (fast)
sbt "~server/reStart"       # restart the server on every change
sbt scalafmtAll scalafmtSbt # format code and build files
sbt scalafixAll             # apply lint rewrites
sbt check                   # CI gate: format check + scalafix --check + tests
```

Warnings are errors. Run `sbt check` before every commit. Coding conventions, the domain vocabulary,
error handling and the definition of done are in **[AGENTS.md](AGENTS.md)**. Read it before contributing.

Branches are `feature/<name>` or `fix/<name>`, cut from `main`. Use small commits with an imperative
subject.
