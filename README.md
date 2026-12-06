# yams-app
A simple application to register and track your scores while you play Yams.

## Running

Tooling is installed with [SDKMAN!](https://sdkman.io):

```bash
sdk install java 21.0.13.0+9-zulu
sdk install sbt 1.13.1
```

Start the server (in-memory, everything is lost on restart):

```bash
sbt server/run
```

Configuration comes from environment variables; all are optional:

| Variable                 | Default   | Meaning                                                    |
|--------------------------|-----------|------------------------------------------------------------|
| `YAMS_HTTP_HOST`         | `0.0.0.0` | Interface to bind                                          |
| `YAMS_HTTP_PORT`         | `8080`    | Port to listen on                                          |
| `YAMS_GAME_IDLE_TIMEOUT` | `24h`     | A game nobody wrote to for this long is evicted            |
| `YAMS_EVICTION_INTERVAL` | `1h`      | How often idle games are looked for                        |

Durations are a number and a unit, e.g. `90s`, `30m`, `24h`, and must be positive; the server refuses to
start otherwise.

The API lives under `/api/v1`. Creating (`POST /games`) or joining (`POST /games/join`) a game returns a
`playerToken`; every other REST call must send it in the `X-Player-Token` header, otherwise it is refused
with `401 UNAUTHORIZED`:

```bash
curl -X POST localhost:8080/api/v1/games/$GAME_ID/scores \
  -H "X-Player-Token: $TOKEN" -H 'Content-Type: application/json' \
  -d '{"playerId":"'$CURRENT_PLAYER_ID'","category":"FULL_HOUSE","points":25}'
```

`scores` and `extra-yams` name the player whose turn the sender sees, and `POST /games/{gameId}/undo` names
the player of the most recent action the sender sees, e.g. `{"playerId":"..."}`. If the game moved on in the
meantime the request is refused with `409 STALE_TURN` instead of changing someone else's sheet. Errors
always have the body `{"code":"...","details":{...}}`; request bodies are limited to 16 KiB.

When a game is finished, `GET /api/v1/games/{gameId}/result` returns the ranking and every sheet as JSON,
or a printable table when called with `Accept: text/plain`. Live updates are served over WebSocket at
`/api/v1/games/{gameId}/live?token=<playerToken>` (a query parameter, because browsers cannot set headers on
WebSocket requests).
