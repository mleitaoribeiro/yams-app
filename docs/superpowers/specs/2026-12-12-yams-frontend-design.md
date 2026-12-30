# Yams frontend — design

Status: draft for approval · 2026-12-12

## Intent

Players at a table roll real dice and today keep score on a paper sheet. The backend in this repo
already holds the shared game, checks the rules and pushes every change live. This frontend is the
phone screen each player uses instead of the paper: create or join a game, wait in the lobby, fill in
scores, see everyone's sheet update live, and see the final ranking. It is a **web app used in the
phone's browser**, not an Android or iOS app. Text on screen is in **Portuguese or English**, chosen
per phone; code, identifiers and docs stay in English (AGENTS.md §1).

[The table fixes design](2026-12-29-table-fixes-design.md) gives the detail of turns, catching up,
corrections, rewind, seat order, players without a phone and keeping the screen on.

Success: a group sits down, one person opens the public https address and creates a game, the others
join from their own phones through a link or the code, and they play a full game to the ranking without
touching paper, with every phone showing the same sheet. With no internet, one phone keeps the sheet for
everyone instead.

## Goals

- Create a game, join a game (code typed or via a share link), lobby with live player list, host starts.
- Score sheet for all players on one screen, the current player's column highlighted.
- Enter a score by typing it; cross out (Riscar); Yams extra.
- Correct or delete any filled box, catch up owed boxes, and undo (Anular) as many moves as wanted.
- Reorder players, and add players without a phone, before and during a game.
- Keep the screen on while a game is being played.
- Leave a game's screen at any time and come back to it later without affecting anyone else.
- The host can cancel the game for everyone.
- Live updates from the other phones; survive a page reload and a dropped connection.
- Final ranking, ties sharing a place.
- Every backend error code shown as a message in the phone's language.
- A web app for phone browsers (Safari on iPhone, Chrome on Android), also usable on a computer.
- Portuguese and English: each phone picks its language (default from the phone's language, switch on
  the start screen).
- Hosted on the internet, free, over **HTTPS**: Render's free plan, one Docker container serving both
  the app and the backend from one address.
- **Offline play**: with no internet, one phone keeps the sheet for every player (pass the phone around).
  The app opens with no signal once it has been visited (service worker cache).

## Non-goals

- Native Android or iOS apps, app-store releases.
- Accounts, game history, statistics, rolling dice in the app.
- Languages other than Portuguese and English.
- QR codes (the user chose code + share link).
- Turning an online game into an offline one (or back) midway; offline mode is chosen at the start.
- Keeping games alive through long idle breaks: Render's free plan sleeps after about 15 minutes
  without requests and in-memory games are lost (accepted for now; moving to an always-on host later
  is only a deploy change).
- A custom domain; the `…onrender.com` address is enough.

## Anti-goals (failures even if it "works")

- Two phones showing different scores for the same game.
- A score landing on the wrong player's sheet because a screen was out of date.
- A layout that needs pinch-zoom on a phone, or white glare at the table (the user rejected the
  all-white mockup).
- Two languages mixed on one screen.
- An offline game whose totals or rules differ from what the backend would compute.

## Constraints

- Backend: `/api/v1` on `localhost:8080`, REST + one WebSocket per player, **no CORS**. The API,
  DTOs and error codes are in `README.md` and `modules/server/.../json/Dtos.scala`; the rules are in
  `docs/superpowers/specs/2026-12-06-yams-backend-design.md`.
- Node.js 26.14.0 (LTS) is installed in `~/.local/node` and on the `PATH`.
- Adding a dependency needs a stated reason in the commit (AGENTS.md §3).
- Free hosting must run the existing JVM backend as is: Cloudflare Pages/Workers cannot, so Render.
  Render's free instance has 512 MB of memory, so the JVM gets a heap cap (e.g. `-Xmx300m`).

## Decisions made with the user

| Topic | Decision |
|---|---|
| Stack | TypeScript + React, built with Vite |
| Score sheet | Option A: full grid like paper — boxes in rows, players in columns, current player's column highlighted |
| Entering points | Tap an empty box in the column of the current player, or of one who owes boxes → a bottom sheet with an empty number field (numeric keypad) → **Marcar**; a separate **Riscar (0)** button. Fixed-score boxes (Full House, straights, Yams) have no field: **Riscar (0)** or **Marcar <score>** |
| Invalid values | Checked on the phone before sending; message lists the allowed values; Marcar disabled until valid |
| Triângulo / Quadrado | Sum of all five dice: 0 or 5–30 (backend fixed in `da2756c`) |
| Box names | AGENTS.md §2 Portuguese column; straights are **Pequena sequência** / **Grande sequência** |
| Colours | "Arcade" (dark): page `#10141F`, surfaces `#1B2232`, raised surfaces and header/sum rows `#232C40`, text `#E8ECF5`, muted `#7D8AA6`; lime `#B6F23E` (dark text `#1C2A00`) for the turn pill, "＋" and primary buttons; electric blue for the current player's column (cells `#16324A`, header `#3AA8FF` with dark text, as white on it is only 2.6:1); pink `#FF5C93` on a dark pink tint for Riscar, zeros, Cancelar jogo and errors. All are custom properties in `theme.css`, named by role. Body text is at least 4.5:1, large text and icons 3:1 |
| Joining | Code shown large in the lobby + a share link (`?codigo=XXXXXX`) via the phone's share sheet; no QR |
| Sync | The server snapshot is the only truth: send a command, redraw from the snapshot that comes back / is pushed. No optimistic updates |
| Platform | Web app in the phone's browser; no native apps |
| Languages | Portuguese and English, chosen per phone |
| Hosting | Render free plan, one Docker container: the backend also serves the built app; HTTPS from Render |
| Offline | "Jogar neste telemóvel": one phone keeps the sheet for everyone, chosen at the start |
| Development | Vite dev server bound to the LAN, proxying `/api` (HTTP and WebSocket) to `localhost:8080` |

## Approaches considered (sync)

1. **Server snapshot is the only truth (chosen).** Every command is a REST call; the screen redraws from
   the snapshot (the REST response, then every WebSocket push). Phones can never drift apart, and
   concurrent entries need no special code. Cost: one round-trip before the number appears.
2. Optimistic update with rollback: instant feel, but rollback logic for refused values, stale turns and
   undo, for little gain since values are validated locally first.
3. Polling: late updates and battery use; against the "everyone sees it live" goal.

## Approaches considered (hosting, free)

1. **Render free plan (chosen for now).** Builds the existing Dockerfile from the GitHub repo, https and
   an `…onrender.com` address. Sleeps after ~15 min without requests (games lost), ~1 min to wake.
2. Oracle Cloud Always Free VM: always on and free, but more setup (https via Caddy + a free
   subdomain) and a card at sign-up. The fallback if Render's sleeping hurts.
3. The user's Mac + Cloudflare Tunnel: free https, but the Mac must be on, and a stable address needs a
   paid domain.
Cloudflare Pages/Workers alone was rejected: it cannot run the JVM backend without a rewrite.

Serving: **one origin** (the backend serves the built app) was chosen over a separate static host for
the frontend, which would need CORS in the backend and a second address.

## Design

### Where it lives

A `frontend/` folder at the repo root, its own `package.json`; sbt ignores it. `.gitignore` gains
`frontend/node_modules/` and `frontend/dist/`.

### Stack (builder's call within these)

React + TypeScript (strict) + Vite. Tests: Vitest + React Testing Library + jsdom; a fake WebSocket in
tests. No router library (four screens chosen from state), no state library (a reducer + context), no
CSS framework (plain CSS with the palette as custom properties). Each added package gets a reason in its
commit.

### Screens (Portuguese shown; every string also has an English version)

1. **Início** — field "O teu nome" (1–20 chars, trimmed), buttons **Criar jogo** and **Entrar num
   jogo** (the latter reveals a "Código" field, 6 chars, upper-cased as typed). Opening a share link
   `/?codigo=K7Q2MX` pre-fills the code and shows the join form. A third button, **Jogar neste
   telemóvel**, starts an offline game (see Offline mode). A **PT | EN** switch sits in the corner.
   With no connection, the online buttons are disabled with "Sem internet — joga neste telemóvel.".
   While a stored game was left (see Leaving and coming back), a **Voltar ao jogo <código>** button
   at the top reconnects to it.
2. **Sala de espera** (status `LOBBY`) — code shown large, **Partilhar** button (Web Share API with the
   link; falls back to copying the link), live list of players in seat order with the host marked
   "(anfitrião)" and players without a phone "(sem telemóvel)". Everyone can move players (↑ ↓, or tap
   a name), add one without a phone (**Juntar jogador sem telemóvel**) and remove such a player (✕). Host sees **Começar**, enabled from one player on (solo play is allowed, as in the
   backend); others see "À espera que o anfitrião comece…". Everyone sees **Sair do jogo**; the host
   also sees **Cancelar jogo**.
   *Sharing:* on the hosted https address `navigator.share` works. During development over plain
   http on the LAN, `navigator.share` and `navigator.clipboard` are missing. **Partilhar** uses the Web Share API when present, else copies with a hidden-textarea
   `execCommand('copy')`, and the link is always shown as selectable text under the code. If the page
   was opened on `localhost`, the lobby shows "Abre a app pelo endereço da rede (ex.: 192.168.…) para
   o link funcionar noutros telemóveis."
3. **Jogo** (status `IN_PROGRESS`) — header: "Yams", code, lime pill "Vez de <nome>" ("A tua vez" when
   it is this phone's player). The grid:
   - rows: 1–6, **Soma** (upper total), **Bónus** (35 once reached; "—" while the upper section has
     empty boxes and the total is under 63; 0 once all six are filled under 63 — the backend sends 0
     in both of the last two cases, so the frontend decides), Triângulo, Quadrado, Full House, Pequena
     sequência, Grande sequência, Yams, Chance, **Yams extra** (50 / — ), **Total**;
   - columns: one per player in seat order, this phone's player marked "(tu)"; the box-name column
     and header row stay fixed while scrolling (more than ~5 players scroll sideways);
   - the names stand alone, except for the note "faltam 2" (or "falta 1") of a player who owes boxes;
   - **Gerir jogadores**, beside the last-move line, shows the player controls and locks the scores until
     **Concluído**: under each name, arrows that move the column one seat (and ✕ for a removable player
     without a phone); tapping the name lists every seat to move to; a **＋** column adds a player without
     a phone (`2026-12-30-manage-players-design.md`);
   - empty boxes show a tappable "＋" for the current player and for anyone who owes boxes; filled
     boxes are tappable to correct them; 0 is shown in red;
   - the box of the latest move is highlighted, with a line under the header such as
     "Ana · Quadrado: 17 — por Bruno" (from `moves`, naming `enteredBy` when it differs; a 0 reads
     "riscado"; a correction shows the old and new values; an extra Yams reads "Yams extra de Ana
     (riscou Chance)").
   Bottom bar: **Anular** and **Yams extra**. The header has **Sair do jogo** (online only; offline has
   **Início**), and the host has **Cancelar jogo** under the bottom bar.
4. **Resultado** (status `FINISHED`) — standings from `GET /result`: place, name, total; tied players
   share a place. The final grid below it is drawn from the live game, and its boxes can be corrected;
   **Anular** is available too. A change that empties a box returns everyone to **Jogo**. No seat
   controls here. Button **Novo jogo** clears the stored game.

### Leaving and coming back

**Sair do jogo** (Sala de espera and Jogo, online only) closes the live connection and shows Início. No
confirmation is asked, because nothing is lost: the server is not told, so the player stays in the game
and anyone can still enter their score on their turn. The stored session is kept and marked `left`
(with the join code), so Início shows **Voltar ao jogo <código>**, which reconnects and shows the game as
it is now. Reloading after leaving shows Início with that button (it does not jump back into the game);
reloading while in the game returns to the game. Creating or joining another game replaces the stored
session, and **Novo jogo** on the result forgets it. If the game no longer exists, going back shows
"Esse jogo já não existe.". A `?codigo=` link works as before: it pre-fills Início's join form.

### Cancelar jogo

Only the host sees **Cancelar jogo** (Sala de espera and Jogo, not on the result). It asks "Cancelar o
jogo para todos?" (**Cancelar jogo** / **Manter o jogo**), then sends `POST /cancel`. The backend
publishes the `CANCELLED` snapshot to every phone. A phone that gets a `CANCELLED` view, from its own
request, from the live socket, or from **Voltar ao jogo** after leaving, forgets the session and shows
Início with a notice: "O anfitrião cancelou o jogo." (the host's own phone reads "Jogo cancelado.").
A command refused with `GAME_CANCELLED` ("O jogo foi cancelado.") makes the phone fetch the game, so one
whose socket is down still learns of the cancel. The offline game has no host and no cancel.

### Entering points

Tap "＋" → bottom sheet "<nome> · <casa>", hint with the allowed range ("0 ou 5 a 30",
"0, 4, 8 … 20"), a number field with `inputmode="numeric"`, **Riscar (0)** (pink) and **Marcar** (lime).
Marcar is disabled while the field is empty or invalid; an invalid value shows "Valor inválido. <Casa>
aceita …". Boxes with one fixed score (Full House 25, Pequena sequência 30, Grande sequência 40,
Yams 50) have no field and no hint: just **Riscar (0)** and **Marcar 25/30/40/50**. Either way it sends
`POST /scores {playerId, category, points, catchUp, round | owed}`: `catchUp` is false with the round
seen for the current player, true with the owed count seen for anyone else.

A filled box opens **Corrigir · <nome> · <casa>** with the current value, **Guardar** (a box with one
fixed score has a single button for its other value instead) and **Apagar**; it sends
`POST /corrections`. An open sheet closes by itself when what it was opened for changes.

Allowed values mirror `Points.allowed` in `core` (a small TS table, tested against the same lists):
Ones…Sixes 0..5×face in steps of face; Triângulo, Quadrado, Chance 0 or 5–30; Full House 0/25;
Pequena 0/30; Grande 0/40; Yams 0/50.

### Yams extra

The button is enabled only when the current player's Yams box holds 50, their `extraYams` is null, and
another box is empty. It opens a sheet: "Yams extra para <nome>: +50. Escolhe a casa a riscar:" with
the current player's empty boxes as buttons, then a confirm. Sends `POST /extra-yams
{playerId, crossOut, catchUp, round | owed}`: `catchUp` false with the `round` seen for a turn, true with
the count `owed` seen for a catch-up, as for a score.

When a player who owes boxes may have an extra Yams, the entry sheet of their empty box also offers
**Yams extra (+50, risca esta casa)**.

### Anular

Enabled when there are moves, in Jogo and Resultado. It lists them newest first, with the newest
selected; selecting an older one marks every move above it too (**Anular 3 jogadas**). Sends
`POST /rewind {to, latest}`. The list closes if a new move arrives while it is open.

### Screen on

While a game is in progress on screen, online or offline, the app holds a Screen Wake Lock, and asks
for it again when the app becomes visible. Where it is missing or refused, the phone locks as usual.

### Data flow

- `api/client.ts`: typed `fetch` wrappers for every endpoint, `X-Player-Token` header, parse `{code, details}`
  errors into a typed `ApiError`.
- `api/live.ts`: opens `ws(s)://<host>/api/v1/games/{id}/live?token=…`, parses each text frame as a
  `GameView`, reconnects with backoff (1 s, 2 s, 4 s … max 10 s) and shows a "Sem ligação — a
  reconectar…" banner while down. Each new snapshot replaces the old one.
- The online reducer holds, among others, `{session, view, result, pending, error}`; REST responses that return a
  snapshot also replace `view`, so the acting phone does not wait for the push.
- While `view.status` is `FINISHED`, fetch `GET /result`, again whenever the latest move changes; the
  previous ranking stays on screen until the new one arrives.
- While a command is pending, its buttons are disabled (no double submit).
- If the socket fails to reconnect, `GET /games/{id}` is tried: on `UNKNOWN_GAME`, `UNKNOWN_PLAYER`
  or `UNAUTHORIZED` (game evicted after 24 h idle, or server restarted) the session is cleared and
  Início shows "Esse jogo já não existe."; otherwise the snapshot is shown and retries continue.
- In the lobby the snapshot has empty `sheets` and no `currentPlayerId`.

### Session and reload

After create/join, store `{gameId, playerId, playerToken}` in `localStorage` (key `yams.session`); when
the player leaves the screen, `joinCode` and `left: true` are added (ignored without a code). On
load: if a session exists, `GET /games/{id}` and open the live socket; on `UNKNOWN_GAME`,
`UNKNOWN_PLAYER` or `UNAUTHORIZED`, clear it and show Início with "Esse jogo já não existe." A share
link for a different code than the stored game shows Início with the join form (the stored game is
kept until a new one is created or joined).

### Errors (in the phone's language)

Every code from the README error table maps to a message, e.g. `NAME_TAKEN` "Já há um jogador com esse
nome.", `INVALID_JOIN_CODE` "O código tem 6 letras ou algarismos.", `UNKNOWN_GAME` "Não há
nenhum jogo com esse código.", `GAME_FULL` "O jogo já tem 20
jogadores.", `GAME_ALREADY_STARTED` "Esse jogo já começou.", `STALE_TURN` "Alguém jogou entretanto — a
folha foi atualizada.", `INVALID_POINTS` "Valor inválido para <casa>.", network failure "Sem ligação ao
servidor." Unknown codes fall back to "Ocorreu um erro." Every code in the README table gets a message. Errors show as a dismissible toast. Error bodies
carry no snapshot, so after `STALE_TURN`, `STALE_PLAYERS`, `PLAYER_NOT_REMOVABLE` or
`CATEGORY_ALREADY_FILLED` the app calls `GET /games/{id}` to show the latest state. The code field accepts only the backend's alphabet (no 0, O, 1 or I) and
upper-cases as typed.

### Languages

Two dictionaries, `pt` and `en`, with the same keys (a type check fails if a key is missing in either);
no i18n library. The language is stored per phone in `localStorage` (`yams.lang`); the first visit picks
`pt` when `navigator.language` starts with `pt`, else `en`. Box names in English follow AGENTS.md §2
code names in plain words: 1–6, Bonus, Three of a kind, Four of a kind, Full house, Small straight,
Large straight, Yams, Chance, Extra Yams; actions Cross out, Correct, Delete, Undo, Code, Start, Share. Error messages,
hints ("0 or 5 to 30") and the last-action line are translated too. `<html lang>` follows the choice.
AGENTS.md §1 and §2 change to say the frontend is Portuguese and English.

### Offline mode ("Jogar neste telemóvel")

- Setup screen: add 1–20 player names (same rules as the backend: trimmed, 1–20 characters, unique),
  reorder them (↑ ↓, or tap a name) to set the turn order, **Começar**.
- Then the same **Jogo** and **Resultado** screens, fed by a local game engine instead of the server:
  typing box, Riscar, Yams extra, corrections, catching up, Anular, seat changes, adding and removing
  players, live totals, ranking with shared places. No code, no Partilhar, no "(tu)" column, no host and
  no "(sem telemóvel)" mark; the pill reads "Vez de <nome>".
- The local engine is a TypeScript port of the `core` rules (`Points`, `ScoreSheet`, `Board`, `Play`):
  allowed points, rounds and turns, owed boxes, bonus at 63, extra Yams once per player only with 50 in
  Yams and another empty box, corrections, rewind, seats, finish when every box is filled, ranking with
  ties. It produces the same
  `GameView` shape as the server, so the screens do not know which one they talk to.
- Parity with the backend is tested: the same example cases as the `core` suites, plus a property test
  (fast-check) that random valid move sequences give the same totals as a reference table.
- The game is saved in `localStorage` (`yams.offline`) after every change, so a reload or a closed tab
  resumes it. A save from before the move history is converted, with its one undoable move. **Novo jogo** clears it. An online session and an offline game can exist side by side;
  the start screen offers "Continuar jogo neste telemóvel" when one is saved.

### App available offline (service worker)

A service worker caches the built app (HTML, JS, CSS, icons) on first visit, so the page opens with no
signal; `/api` is never cached. A web manifest gives the name, colours and icons, so "Add to home
screen" works, but installing is optional. Built with `vite-plugin-pwa` (reason: generates the
precache list from the Vite build; hand-written would go stale). An update is applied on the next
visit, never mid-game.

### Hosting and deployment (backend change, agreed with the user)

- **Backend serves the app.** The server gets a static route for the built frontend: files from a
  directory set by `YAMS_STATIC_DIR` (unset = no static route, as today), `index.html` for any other
  non-`/api` path, `Cache-Control: no-cache` on `index.html` and the service worker, long cache on
  hashed assets. A missing file under `/assets/` is a plain 404, not `index.html`: after a deploy an old
  page asking for a removed chunk would otherwise get HTML and fail with a confusing MIME error. The
  server refuses to start if `YAMS_STATIC_DIR` is set but is not a directory with `index.html`. Tested in memory through `Edge` like the other routes (AGENTS.md §11).
- **Dockerfile** gains a Node stage that runs `npm ci && npm run build` in `frontend/`; the runtime
  stage copies `dist/` to `/opt/yams/static` and sets `YAMS_STATIC_DIR`. `compose.yaml` then serves the
  whole app on `localhost:8080`.
- **Render:** a `render.yaml` blueprint for one free Docker web service, `YAMS_HTTP_PORT` set to the
  port Render routes to, `JAVA_OPTS=-Xmx300m`, health check on `GET /` (the server has no health
  endpoint; `/` is served by the same JVM and the static directory is checked at startup, so a 200 proves
  the server is listening). HTTPS and WebSockets (`wss://`) come from Render. Free-plan terms are re-checked before
  deploying. Deploying needs a Render account and the repo pushed to GitHub — both the user's steps.
- README and getting-started gain "Deploy to Render".

### Dev setup

`npm run dev` starts Vite on `0.0.0.0:5173` with a proxy `/api → http://localhost:8080` (`ws: true`).
Phones open `http://<mac-ip>:5173`; the share link uses `window.location.origin`, so it carries the
LAN address when the host opened it that way. `npm test` runs Vitest; `npm run build` type-checks and
builds; `npm run lint` runs oxlint. README and `docs/getting-started.md` gain a frontend section.

### Testing

Test-first. Unit: allowed values per box, error-message mapping, reducer transitions, share-link parsing,
session storage. Component (Testing Library, fake API and socket): create → lobby → start; join via
link; typing a valid/invalid score; Riscar; Yams extra flow; corrections; the Anular list; seat changes;
`STALE_TURN` handling; stale sheets closing; the wake lock;
live snapshot from another player updating the grid; reconnect banner; final ranking with a tie;
language switch and missing-key check; offline game from setup to ranking, reload mid-game, rewind after
the end; offline buttons disabled with no network. Backend: static route tests (`index.html` fallback,
`/api` untouched, cache headers). An
end-to-end check by hand against the running backend with two browsers, or a normal and a
private window, one at phone size: `localStorage` is shared per origin, so two normal tabs would share
one session.

## Delivery in phases

1. **Online game** (everything up to Resultado) in Portuguese and English, run locally.
2. **Offline mode** and the service worker.
3. **Hosting**: static route in the backend, Dockerfile, `render.yaml`, docs; the user deploys.
Each phase ends working, tested and committed.

## Left to the builder

File layout inside `frontend/src`, component split, exact CSS, oxlint config, exact wording of
messages beyond the examples above, and the backoff numbers.
