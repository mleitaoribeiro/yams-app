# Getting started

This guide takes you from a fresh clone to a running Yams backend on your machine, then walks through a
short game with `curl` so you can see it working. There are two ways to run it:

- **Docker:** you only need Docker. Best if you just want the server running, for example to build the frontend
  against it.
- **sbt:** you need a JDK and sbt. Best if you are changing the backend; required to run the tests.

Game state lives in memory: stopping or restarting the server clears every game.

## 1. Get the code

```bash
git clone https://github.com/mleitaoribeiro/yams-app.git
cd yams-app
```

## 2a. Run with Docker

### Prerequisites

- Docker with Compose v2, for example [Docker Desktop](https://www.docker.com/products/docker-desktop/),
  [OrbStack](https://orbstack.dev) or [Colima](https://github.com/abiosoft/colima). Check it with
  `docker compose version`.

### Start

```bash
docker compose up --build
```

The first build downloads sbt, the JDK image and every dependency, so it takes a few minutes. Later
builds reuse the BuildKit cache and only recompile. When you see `Server started host=0.0.0.0 port=8080`,
the whole app is at `http://localhost:8080` and the API at `http://localhost:8080/api/v1`. To play from
phones on the same Wi-Fi, open `http://<mac-ip>:8080` (find the address with `ipconfig getifaddr en0`).

Useful variants:

```bash
docker compose up --build -d      # run in the background
docker compose logs -f            # follow the logs
docker compose down               # stop and remove the container
```

### Configure

Compose reads overrides from your shell or from a `.env` file next to `compose.yaml` (git-ignored):

```dotenv
# Host port the server is published on (inside the container it always listens on 8080)
YAMS_HTTP_PORT=8080
# A game nobody wrote to for this long is evicted
YAMS_GAME_IDLE_TIMEOUT=24h
# How often idle games are looked for
YAMS_EVICTION_INTERVAL=1h
# Extra JVM flags
JAVA_OPTS=-Xmx256m
```

For a one-off change: `YAMS_HTTP_PORT=9090 docker compose up --build`.

### What is in the image

`Dockerfile` has three stages. The web stage uses Node 26.14.0 to run `npm ci` and `npm run build` in
`frontend/` (tests and lint are left to CI). The build stage uses Zulu JDK 21 and sbt 1.13.1 to run
`sbt server/stage`, which lays out the app as `bin/yams-server` plus `lib/*.jar`. The runtime stage copies
both onto a Zulu JRE 21 image, puts the built frontend in `/opt/yams/static` (`YAMS_STATIC_DIR`), and runs
the server as an unprivileged `yams` user. To build the image without Compose:

```bash
docker build -t yams-server:local .
docker run --rm -p 8080:8080 yams-server:local
```

## 2b. Run with sbt

### Prerequisites

The toolchain is installed with [SDKMAN!](https://sdkman.io):

```bash
curl -s "https://get.sdkman.io" | bash
```

Open a new terminal (or run `source "$HOME/.sdkman/bin/sdkman-init.sh"`), then:

```bash
sdk install java 21.0.13.0+9-zulu
sdk install sbt 1.13.1
```

Scala itself is downloaded by sbt; you do not install it separately. Check with `java -version` (Zulu 21)
and `sbt --script-version` (1.13.1).

### Build and test

```bash
sbt compile        # compile everything
sbt test           # run all tests
sbt check          # what CI runs: format check + scalafix --check + tests
```

The first run downloads dependencies and takes a while. Warnings are errors, so a clean `sbt check` means
zero warnings.

### Start

```bash
sbt server/run
```

Or restart automatically whenever you save a file:

```bash
sbt "~server/reStart"
```

Configuration comes from the same environment variables as in Docker, with `YAMS_HTTP_HOST`
(default `0.0.0.0`) also available. `YAMS_STATIC_DIR` (unset by default) points at the built frontend
(`frontend/dist`); the server then serves it, with `index.html` for any non-`/api` path:

```bash
YAMS_HTTP_PORT=9090 sbt server/run
```

#### The whole app without Docker

To serve the phone web app and the API together from sbt, as the Docker image does, build the web app
once (this needs Node.js, see [section 4](#4-run-the-frontend)) and point the server at the build:

```bash
cd frontend && npm install && npm run build && cd ..
YAMS_STATIC_DIR="$PWD/frontend/dist" sbt server/run
```

The whole app is then at `http://localhost:8080`, and phones on the same Wi-Fi open
`http://<mac-ip>:8080`. The server refuses to start if the folder is missing or has no `index.html`, so
build first. Run `npm run build` again after changing the frontend; for day-to-day frontend work the
dev server in section 4 reloads by itself.

To run the packaged app without sbt keeping it alive, which is what the Docker image does:

```bash
sbt server/stage
modules/server/target/universal/stage/bin/yams-server
```

## 3. Try it: a two-player game with curl

These steps work against either setup. They use [`jq`](https://jqlang.github.io/jq/) to pick values out of
responses (`brew install jq`).

```bash
API=http://localhost:8080/api/v1
```

**Ana creates a game.** Creating or joining returns a `playerToken`. Every later call sends it in the
`X-Player-Token` header.

```bash
ANA=$(curl -s -X POST $API/games -H 'Content-Type: application/json' -d '{"playerName":"Ana"}')
GAME=$(echo "$ANA" | jq -r .gameId)
CODE=$(echo "$ANA" | jq -r .joinCode)
ANA_ID=$(echo "$ANA" | jq -r .playerId)
ANA_TOKEN=$(echo "$ANA" | jq -r .playerToken)
```

**Rui joins with the join code**, which Ana would show on her phone:

```bash
RUI=$(curl -s -X POST $API/games/join -H 'Content-Type: application/json' \
  -d "{\"joinCode\":\"$CODE\",\"playerName\":\"Rui\"}")
RUI_TOKEN=$(echo "$RUI" | jq -r .playerToken)
```

**Ana, the host, starts the game:**

```bash
curl -s -X POST $API/games/$GAME/start -H "X-Player-Token: $ANA_TOKEN" | jq .status
# "IN_PROGRESS"
```

(Ana can instead end the game for everyone with `POST $API/games/$GAME/cancel` and the same header: the
snapshot's `status` becomes `"CANCELLED"` and every other command answers `409 GAME_CANCELLED`.)

**Ana scores a Full House.** `playerId` names the player scored for, here the one whose turn it is:

```bash
curl -s -X POST $API/games/$GAME/scores -H "X-Player-Token: $ANA_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"playerId\":\"$ANA_ID\",\"category\":\"FULL_HOUSE\",\"points\":25}" | jq .currentPlayerId
```

Sending the same request again is refused, because it is now Rui's turn:

```json
{ "code": "STALE_TURN", "details": {} }
```

**Rewind it.** Every score is a numbered move; `to` is the oldest move to revert and `latest` the most
recent one the sender sees. This is the game's first move:

```bash
curl -s -X POST $API/games/$GAME/rewind -H "X-Player-Token: $ANA_TOKEN" \
  -H 'Content-Type: application/json' -d '{"to":1,"latest":1}' | jq .moves
# []
```

It is Ana's turn again. Rui can add someone who has no phone, and then enter their scores for them:

```bash
curl -s -X POST $API/games/$GAME/players -H "X-Player-Token: $RUI_TOKEN" \
  -H 'Content-Type: application/json' -d '{"playerName":"Avó"}' | jq '.players[] | {name, hasPhone}'
```

**See the game as any player sees it:**

```bash
curl -s $API/games/$GAME -H "X-Player-Token: $RUI_TOKEN" | jq
```

**Watch live updates.** In a second terminal, connect with [`websocat`](https://github.com/vi/websocat)
(`brew install websocat`). Every change sends the full game snapshot. Browsers cannot set headers on
WebSocket requests, so the token goes in the query string:

```bash
websocat "ws://localhost:8080/api/v1/games/$GAME/live?token=$RUI_TOKEN"
```

When every box is filled, the game is `FINISHED` and you can fetch the result. Add `Accept: text/plain` to
get a printable table instead of JSON:

```bash
curl -s $API/games/$GAME/result -H "X-Player-Token: $ANA_TOKEN" -H 'Accept: text/plain'
```

## 4. Run the frontend

The phone web app is in `frontend/`. It needs Node.js 26.14.0 and a running backend.

1. Install Node. Download the archive and `SHASUMS256.txt` from <https://nodejs.org/dist/v26.14.0/>,
   check the archive against the checksum list, unpack it, and point `~/.local/node` at the unpacked
   folder. Set `ARCH` to `x64` on Intel Macs or `arm64` on Apple silicon:

   ```bash
   cd ~/Downloads
   ARCH=x64
   curl -O https://nodejs.org/dist/v26.14.0/node-v26.14.0-darwin-$ARCH.tar.gz
   curl -O https://nodejs.org/dist/v26.14.0/SHASUMS256.txt
   shasum -a 256 -c SHASUMS256.txt --ignore-missing
   mkdir -p ~/.local
   tar -xzf node-v26.14.0-darwin-$ARCH.tar.gz -C ~/.local
   ln -sfn ~/.local/node-v26.14.0-darwin-$ARCH ~/.local/node
   echo 'export PATH="$HOME/.local/node/bin:$PATH"' >> ~/.zshrc
   ```

   Open a new terminal (or run `source ~/.zshrc`), then check `node --version` prints `v26.14.0`.

2. Start the backend in one terminal, with either `sbt server/run` or `docker compose up --build`. It
   listens on port 8080.
3. Start the frontend in another terminal:

   ```bash
   cd frontend && npm install && npm run dev
   ```

   Open `http://localhost:5173`. The dev server forwards `/api` (including the WebSocket) to the backend.
4. To play from phones, connect them to the same Wi-Fi as your computer and open
   `http://<mac-ip>:5173`, where `<mac-ip>` is your computer's local address. Find it in System Settings
   → Wi-Fi → Details, or run `ipconfig getifaddr en0`.

The dev server forwards `/api` to `localhost:8080` (set in `frontend/vite.config.ts`), so keep the
backend on its default port 8080 while developing.

Other commands, all run inside `frontend/`:

```bash
npm test         # unit and component tests
npm run lint     # lint
npm run build    # type-check and build for production
```

## 5. Deploy to Render

[Render](https://render.com) can host the whole app for free, with HTTPS (and `wss://` for live updates).
The blueprint [`render.yaml`](../render.yaml) sets up one free Docker web service. These steps are yours:

1. Push the repository to GitHub.
2. Create a Render account.
3. Choose **New → Blueprint** and pick the repository. Render builds the image from the `Dockerfile` and
   gives you an address ending in `.onrender.com`. Open it on any phone.
4. Pushes to the default branch redeploy automatically.

The free service sleeps after about 15 minutes without traffic, and the first load after that takes about
a minute. Games are kept in memory, so they are lost when the service sleeps or restarts.

## 6. Troubleshooting

| Symptom | Fix |
|---------|-----|
| `command not found: sbt` / `java` | SDKMAN is not loaded in this shell: `source "$HOME/.sdkman/bin/sdkman-init.sh"`, or open a new terminal. |
| `Address already in use` / port 8080 busy | Pick another port: `YAMS_HTTP_PORT=9090`. |
| Server exits at startup naming a `YAMS_…` variable | That variable is invalid. Durations are a positive number plus a unit (`90s`, `30m`, `24h`); the port must be 1–65535. |
| Every call returns `401 UNAUTHORIZED` | The `X-Player-Token` header is missing, or the token belongs to another game. |
| `404 UNKNOWN_GAME` after a restart | Expected: games are kept in memory only. |
| `docker compose` build fails downloading | Check your network or proxy. The build stage fetches sbt from GitHub and dependencies from Maven Central. |
| `sbt check` fails on formatting | Run `sbt scalafmtAll scalafmtSbt` and `sbt scalafixAll`, then commit the result separately. |

## Next steps

- [`README.md`](../README.md): API overview, configuration and error codes.
- [`AGENTS.md`](../AGENTS.md): conventions every change must follow.
- [Design spec](superpowers/specs/2026-12-06-yams-backend-design.md): the game rules and scoring, the
  source of truth.
