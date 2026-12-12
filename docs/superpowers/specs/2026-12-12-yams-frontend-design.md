# Yams frontend — design

Status: draft for approval · 2026-12-12

## Intent

Players at a table roll real dice and today keep score on a paper sheet. The backend in this repo
already holds the shared game, checks the rules and pushes every change live. This frontend is the
phone screen each player uses instead of the paper: create or join a game, wait in the lobby, fill in
scores, see everyone's sheet update live, and see the final ranking. All text on screen is in
**Portuguese**; code, identifiers and docs stay in English (AGENTS.md §1).

Success: a group sits down, one person creates a game, the others join from their own phones through a
link or the code, and they play a full game to the ranking without touching paper, with every phone
showing the same sheet.

## Goals

- Create a game, join a game (code typed or via a share link), lobby with live player list, host starts.
- Score sheet for all players on one screen, the current player's column highlighted.
- Enter a score by typing it; cross out (Riscar); Yams extra; undo (Anular) the most recent action.
- Live updates from the other phones; survive a page reload and a dropped connection.
- Final ranking, ties sharing a place.
- Every backend error code shown as a Portuguese message.

## Non-goals

- Hosting on the internet, HTTPS, installing as an app (PWA), offline play.
- Accounts, game history, statistics, rolling dice in the app.
- Languages other than Portuguese.
- QR codes (the user chose code + share link).
- Backend changes beyond the rule fix already made (commit `da2756c`).

## Anti-goals (failures even if it "works")

- Two phones showing different scores for the same game.
- A score landing on the wrong player's sheet because a screen was out of date.
- A layout that needs pinch-zoom on a phone, or white glare at the table (the user rejected the
  all-white mockup).
- English words on screen.

## Constraints

- Backend: `/api/v1` on `localhost:8080`, REST + one WebSocket per player, **no CORS**. The API,
  DTOs and error codes are in `README.md` and `modules/server/.../json/Dtos.scala`; the rules are in
  `docs/superpowers/specs/2026-12-06-yams-backend-design.md`.
- Node.js 26.14.0 (LTS) is installed in `~/.local/node` (not on the default `PATH` yet).
- Adding a dependency needs a stated reason in the commit (AGENTS.md §3).
- Phones reach the app over the home Wi-Fi; no backend change to serve the frontend.

## Decisions made with the user

| Topic | Decision |
|---|---|
| Stack | TypeScript + React, built with Vite |
| Score sheet | Option A: full grid like paper — boxes in rows, players in columns, current player's column highlighted |
| Entering points | Tap an empty box in the current player's column → a bottom sheet with an empty number field (numeric keypad) → **Marcar**; a separate **Riscar (0)** button |
| Invalid values | Checked on the phone before sending; message lists the allowed values; Marcar disabled until valid |
| Triângulo / Quadrado | Sum of all five dice: 0 or 5–30 (backend fixed in `da2756c`) |
| Box names | AGENTS.md §2 Portuguese column; straights are **Pequena sequência** / **Grande sequência** |
| Colours | "Game table": felt green `#0f3d2e` background, cream paper `#f6efdf` sheet, gold `#e8b84a` for whose turn it is and Marcar, dice red `#c0392b` for Riscar and errors |
| Joining | Code shown large in the lobby + a share link (`?codigo=XXXXXX`) via the phone's share sheet; no QR |
| Sync | The server snapshot is the only truth: send a command, redraw from the snapshot that comes back / is pushed. No optimistic updates |
| How phones reach it | Vite dev server bound to the LAN, proxying `/api` (HTTP and WebSocket) to `localhost:8080` |

## Approaches considered (sync)

1. **Server snapshot is the only truth (chosen).** Every command is a REST call; the screen redraws from
   the snapshot (the REST response, then every WebSocket push). Phones can never drift apart, undo and
   concurrent entries need no special code. Cost: one round-trip before the number appears.
2. Optimistic update with rollback: instant feel, but rollback logic for refused values, stale turns and
   undo, for little gain since values are validated locally first.
3. Polling: late updates and battery use; against the "everyone sees it live" goal.

## Design

### Where it lives

A `frontend/` folder at the repo root, its own `package.json`; sbt ignores it. `.gitignore` gains
`frontend/node_modules/` and `frontend/dist/`.

### Stack (builder's call within these)

React + TypeScript (strict) + Vite. Tests: Vitest + React Testing Library + jsdom; a fake WebSocket in
tests. No router library (four screens chosen from state), no state library (a reducer + context), no
CSS framework (plain CSS with the palette as custom properties). Each added package gets a reason in its
commit.

### Screens (all text Portuguese)

1. **Início** — field "O teu nome" (1–20 chars, trimmed), buttons **Criar jogo** and **Entrar num
   jogo** (the latter reveals a "Código" field, 6 chars, upper-cased as typed). Opening a share link
   `/?codigo=K7Q2MX` pre-fills the code and shows the join form.
2. **Sala de espera** (status `LOBBY`) — code shown large, **Partilhar** button (Web Share API with the
   link; falls back to copying the link), live list of players in join order with the host marked
   "(anfitrião)". Host sees **Começar**, enabled from one player on (solo play is allowed, as in the
   backend); others see "À espera que o anfitrião comece…".
   *Sharing over plain http (builder's call, from the review):* `navigator.share` and
   `navigator.clipboard` exist only on HTTPS or localhost, so on `http://<mac-ip>:5173` they are
   missing. **Partilhar** uses the Web Share API when present, else copies with a hidden-textarea
   `execCommand('copy')`, and the link is always shown as selectable text under the code. If the page
   was opened on `localhost`, the lobby shows "Abre a app pelo endereço da rede (ex.: 192.168.…) para
   o link funcionar noutros telemóveis."
3. **Jogo** (status `IN_PROGRESS`) — header: "Yams", code, gold pill "Vez de <nome>" ("A tua vez" when
   it is this phone's player). The grid:
   - rows: 1–6, **Soma** (upper total), **Bónus** (35 once reached; "—" while the upper section has
     empty boxes and the total is under 63; 0 once all six are filled under 63 — the backend sends 0
     in both of the last two cases, so the frontend decides), Triângulo, Quadrado, Full House, Pequena
     sequência, Grande sequência, Yams, Chance, **Yams extra** (50 / — ), **Total**;
   - columns: one per player in turn order, this phone's player marked "(tu)"; the box-name column
     and header row stay fixed while scrolling (more than ~5 players scroll sideways);
   - empty boxes in the current player's column show a tappable "＋"; 0 is shown in red;
   - the last action is briefly highlighted, with a line under the header such as
     "Bruno marcou 17 no Quadrado da Ana" (from `lastAction`, naming `enteredBy` when it differs;
     a 0 reads "riscou o Quadrado"; an extra Yams reads "Yams extra da Ana (riscou o Chance)").
   Bottom bar: **Anular** and **Yams extra**.
4. **Resultado** (status `FINISHED`) — standings from `GET /result`: place, name, total; tied players
   share a place. The final grid below it (from the result's `sheets`), read-only. **Anular** stays
   available here, because the backend lets the last action be undone even after the game finished, so a
   typo in the final box can be fixed; undoing returns everyone to **Jogo**. Button **Novo jogo** clears
   the stored game.

### Entering points

Tap "＋" → bottom sheet "<nome> · <casa>", hint with the allowed range ("0 ou 5 a 30", "0 ou 25",
"0, 4, 8 … 20"), a number field with `inputmode="numeric"`, **Riscar (0)** (red) and **Marcar** (gold).
Marcar is disabled while the field is empty or invalid; an invalid value shows "Valor inválido. <Casa>
aceita …". Sends `POST /scores {playerId: currentPlayerId, category, points}`.

Allowed values mirror `Points.allowed` in `core` (a small TS table, tested against the same lists):
Ones…Sixes 0..5×face in steps of face; Triângulo, Quadrado, Chance 0 or 5–30; Full House 0/25;
Pequena 0/30; Grande 0/40; Yams 0/50.

### Yams extra

The button is enabled only when the current player's Yams box holds 50, their `extraYams` is null, and
another box is empty. It opens a sheet: "Yams extra para <nome>: +50. Escolhe a casa a riscar:" with
the current player's empty boxes as buttons, then a confirm. Sends `POST /extra-yams
{playerId: currentPlayerId, crossOut}`.

### Anular

Enabled when `lastAction` exists, in Jogo and Resultado. Confirm dialog: "Anular <descrição da última
jogada>?" Sends `POST /undo {playerId: lastAction.playerId}`. Only one level: after an undo,
`lastAction` is null until the next action. Undoing out of `FINISHED` takes the game back to
`IN_PROGRESS`; the stored result is dropped and fetched again at the next finish.

### Data flow

- `api.ts`: typed `fetch` wrappers for every endpoint, `X-Player-Token` header, parse `{code, details}`
  errors into a typed `ApiError`.
- `live.ts`: opens `ws(s)://<host>/api/v1/games/{id}/live?token=…`, parses each text frame as a
  `GameView`, reconnects with backoff (1 s, 2 s, 4 s … max 10 s) and shows a "Sem ligação — a
  reconectar…" banner while down. Each new snapshot replaces the old one.
- The reducer holds `{session, view, result, pendingAction, error}`; REST responses that return a
  snapshot also replace `view`, so the acting phone does not wait for the push.
- When `view.status` becomes `FINISHED`, fetch `GET /result` (again after every new finish).
- While a command is pending, its buttons are disabled (no double submit).
- If the socket fails to reconnect, `GET /games/{id}` is tried: on `UNKNOWN_GAME`, `UNKNOWN_PLAYER`
  or `UNAUTHORIZED` (game evicted after 24 h idle, or server restarted) the session is cleared and
  Início shows "Esse jogo já não existe."; otherwise the snapshot is shown and retries continue.
- In the lobby the snapshot has empty `sheets` and no `currentPlayerId`.

### Session and reload

After create/join, store `{gameId, playerId, playerToken}` in `localStorage` (key `yams.session`). On
load: if a session exists, `GET /games/{id}` and open the live socket; on `UNKNOWN_GAME`,
`UNKNOWN_PLAYER` or `UNAUTHORIZED`, clear it and show Início with "Esse jogo já não existe." A share
link for a different code than the stored game shows Início with the join form (the stored game is
kept until a new one is created or joined).

### Errors (Portuguese)

Every code from the README error table maps to a message, e.g. `NAME_TAKEN` "Já há um jogador com esse
nome.", `INVALID_JOIN_CODE` "O código tem 6 letras ou algarismos.", `UNKNOWN_GAME` "Não há
nenhum jogo com esse código.", `GAME_FULL` "O jogo já tem 20
jogadores.", `GAME_ALREADY_STARTED` "Esse jogo já começou.", `STALE_TURN` "Alguém jogou entretanto — a
folha foi atualizada.", `INVALID_POINTS` "Valor inválido para <casa>.", network failure "Sem ligação ao
servidor." Unknown codes fall back to "Ocorreu um erro." Every code in the README table gets a message. Errors show as a dismissible toast. Error bodies
carry no snapshot, so after `STALE_TURN` the entry sheet closes and the app calls `GET /games/{id}`
to show the latest state. The code field accepts only the backend's alphabet (no 0, O, 1 or I) and
upper-cases as typed.

### Dev setup

`npm run dev` starts Vite on `0.0.0.0:5173` with a proxy `/api → http://localhost:8080` (`ws: true`).
Phones open `http://<mac-ip>:5173`; the share link uses `window.location.origin`, so it carries the
LAN address when the host opened it that way. `npm test` runs Vitest; `npm run build` type-checks and
builds; `npm run lint` runs ESLint. README and `docs/getting-started.md` gain a frontend section.

### Testing

Test-first. Unit: allowed values per box, error-message mapping, reducer transitions, share-link parsing,
session storage. Component (Testing Library, fake API and socket): create → lobby → start; join via
link; typing a valid/invalid score; Riscar; Yams extra flow; Anular confirm; `STALE_TURN` handling;
live snapshot from another player updating the grid; reconnect banner; final ranking with a tie. An
end-to-end check by hand against the running backend with two browsers, or a normal and a
private window, one at phone size: `localStorage` is shared per origin, so two normal tabs would share
one session.

## Left to the builder

File layout inside `frontend/src`, component split, exact CSS, ESLint/Prettier config, exact wording of
messages beyond the examples above, and the backoff numbers.
