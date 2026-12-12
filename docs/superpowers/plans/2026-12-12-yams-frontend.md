# Yams Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Portuguese/English phone web app for Yams: online games against the existing backend,
offline games on one phone, and a free HTTPS deployment on Render.

**Architecture:** A Vite + React + TypeScript app in `frontend/`. Screens render a `GameView` (the
backend's snapshot shape) and call a `GameActions` interface; online, a reducer fed by REST responses
and the WebSocket implements it; offline, a TypeScript port of the `core` rules does. In production the
Scala backend serves the built app from the same origin.

**Tech Stack:** React, TypeScript (strict), Vite, Vitest, React Testing Library, jsdom, ESLint,
vite-plugin-pwa, fast-check; backend Scala 3 / http4s 0.23 (existing).

**Spec:** `docs/superpowers/specs/2026-12-12-yams-frontend-design.md` (read it first; it holds the
screen texts, colours and rules this plan refers to).

## Global Constraints

- Node 26.14.0 in `~/.local/node/bin`; if a shell does not find `node`, run
  `export PATH="$HOME/.local/node/bin:$PATH"` first. All `npm` commands run in `frontend/`.
- Install every npm package with `npm install --save-exact` (no `^`/`~`), stable releases only; each
  commit that adds a package says why in its body (AGENTS.md §3).
- Code, identifiers, comments, docs: English. Every on-screen string comes from the `pt`/`en`
  dictionaries; no literal UI text in components.
- Box names: PT from AGENTS.md §2 (straights: "Pequena sequência", "Grande sequência"); EN: "1"…"6",
  "Bonus", "Three of a kind", "Four of a kind", "Full house", "Small straight", "Large straight",
  "Yams", "Chance", "Extra Yams".
- Allowed points: Ones…Sixes `{0, f, 2f, …, 5f}`; Three of a kind, Four of a kind, Chance `{0} ∪
  5..30`; Full house `{0, 25}`; Small straight `{0, 30}`; Large straight `{0, 40}`; Yams `{0, 50}`.
  Bonus 35 when upper total ≥ 63. Extra Yams +50, once per player, only with Yams = 50 and another
  empty box. Names 1–20 chars after trim, unique; 1–20 players; join code 6 chars from
  `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- Palette (CSS custom properties): felt `#0f3d2e`, felt-2 `#165140`, paper `#f6efdf`, paper-2
  `#ede3cc`, ink `#2b2620`, muted `#7a6f5f`, rule `#dccfb2`, gold `#e8b84a`, gold-soft `#fbe9b7`, red
  `#c0392b`, red-soft `#f6d5cf`.
- Online: the server snapshot is the only truth; no optimistic updates.
- Backend tasks follow AGENTS.md (Scala style, `sbt check` with zero warnings before each commit).
- Commits: imperative subject ≤ 72 chars, body says why, ends with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

- Two phones press Marcar for the same turn at once: the loser gets `STALE_TURN`; it must show the
  message once, close the sheet and show the fresh sheet — never loop or leave the sheet open (Task 12).
- Odd typed points: `""`, `" 17 "`, `"017"`, `"17.5"`, `"-5"`, `"1e1"`: only a plain non-negative
  integer in the allowed set enables Marcar; `"017"` counts as 17 (Task 11).
- A phone that slept with the screen off: its socket died silently. When the page becomes visible
  again it must re-fetch `GET /games/{id}` and reconnect, not show a stale sheet (Task 5).
- The game vanished (24 h eviction or Render's free instance slept and restarted): reload or reconnect
  must clear the session and show "Esse jogo já não existe." instead of retrying forever (Task 7).
- Names typed with surrounding spaces, 21 characters, or duplicates in the offline setup are refused
  with a message before starting (Tasks 8 and 16).

---

## File structure

```
frontend/
  package.json, vite.config.ts, tsconfig.json, eslint.config.js, index.html
  public/icons/…                       app icons (Task 17)
  src/
    main.tsx                           mounts <App/>
    App.tsx                            picks the screen from state (Task 14)
    theme.css                          palette + layout
    game/types.ts                      wire types: GameView, SheetView, LastAction, Result, Category
    game/rules.ts                      allowed points, bonus state, extra-Yams eligibility
    game/actions.ts                    GameActions interface shared by online and offline
    i18n/pt.ts, i18n/en.ts             dictionaries
    i18n/I18n.tsx                      provider, useT(), language choice
    i18n/errors.ts                     error code → message key
    api/client.ts                      REST calls + ApiError
    api/live.ts                        WebSocket with reconnect
    session.ts                         localStorage session, share link, code input filter
    online/onlineReducer.ts            online state transitions
    online/useOnlineGame.ts            hook wiring client + live + reducer → GameActions
    offline/engine.ts                  local rules engine producing GameView
    offline/useOfflineGame.ts          hook: engine + localStorage → GameActions
    screens/Home.tsx, Lobby.tsx, Game.tsx, Result.tsx, OfflineSetup.tsx
    components/ScoreGrid.tsx, ScoreEntrySheet.tsx, ExtraYamsSheet.tsx, ConfirmDialog.tsx,
      Toast.tsx, ConnectionBanner.tsx
    test/fakeSocket.ts, test/fixtures.ts
modules/server/src/main/scala/yams/server/routes/StaticRoutes.scala   (Task 18)
Dockerfile, compose.yaml, render.yaml                                  (Task 19)
```

Tests sit next to their file as `*.test.ts(x)`.

---

# Phase 1 — Online game

### Task 1: Scaffold the frontend

**Files:**
- Create: `frontend/` (Vite React-TS template), `frontend/vite.config.ts`, `frontend/src/theme.css`,
  `frontend/src/App.test.tsx`
- Modify: `.gitignore` (add `frontend/node_modules/`, `frontend/dist/`)

**Interfaces:**
- Produces: `npm test`, `npm run build` (runs `tsc -b && vite build`), `npm run lint`, `npm run dev`.

- [ ] **Step 1:** `npm create vite@latest frontend -- --template react-ts`, then `npm install` and
  `npm install --save-exact -D vitest @testing-library/react @testing-library/user-event
  @testing-library/jest-dom jsdom`. Pin the template's packages to exact versions in `package.json`.
  Delete the template's demo content and assets.
- [ ] **Step 2:** `vite.config.ts`: `server: { host: '0.0.0.0', port: 5173, proxy: { '/api': { target:
  'http://localhost:8080', ws: true } } }`; `test: { environment: 'jsdom', setupFiles:
  './src/test/setup.ts', globals: true }` (setup imports `@testing-library/jest-dom/vitest`).
  `tsconfig` keeps `strict: true`. Scripts: `"test": "vitest run"`, `"lint": "eslint ."`.
- [ ] **Step 3: Write the failing test** `App.test.tsx`: `render(<App/>)` and
  `expect(screen.getByRole('heading', { name: 'Yams' })).toBeInTheDocument()`.
- [ ] **Step 4:** `npm test` → FAIL (no heading).
- [ ] **Step 5:** `App.tsx` renders `<h1>Yams</h1>`; `theme.css` defines the palette variables from
  Global Constraints on `:root`, `body { background: var(--felt) }`, imported in `main.tsx`.
- [ ] **Step 6:** `npm test && npm run lint && npm run build` → all pass.
- [ ] **Step 7: Commit** "Scaffold the Vite React frontend" (body: why Vite/Vitest/Testing Library).

### Task 2: Wire types and game rules

**Files:**
- Create: `frontend/src/game/types.ts`, `frontend/src/game/rules.ts`, `frontend/src/game/rules.test.ts`,
  `frontend/src/test/fixtures.ts`

**Interfaces:**
- Produces (types.ts):
  - `type Category = 'ONES'|'TWOS'|'THREES'|'FOURS'|'FIVES'|'SIXES'|'THREE_OF_A_KIND'|'FOUR_OF_A_KIND'|'FULL_HOUSE'|'SMALL_STRAIGHT'|'LARGE_STRAIGHT'|'YAMS'|'CHANCE'`
  - `const CATEGORIES: readonly Category[]` (sheet order), `UPPER: readonly Category[]` (ONES…SIXES)
  - `type GameStatus = 'LOBBY'|'IN_PROGRESS'|'FINISHED'`
  - `interface SheetView { playerId: string; boxes: Partial<Record<Category, number>>; extraYams: { crossOut: Category } | null; upperTotal: number; bonus: number; lowerTotal: number; total: number }`
  - `type LastAction = { type: 'SCORED'; playerId: string; enteredBy: string; category: Category; points: number } | { type: 'EXTRA_YAMS'; playerId: string; enteredBy: string; crossOut: Category }`
  - `interface GameView { id: string; joinCode: string; status: GameStatus; hostId: string; players: { id: string; name: string }[]; currentPlayerId?: string | null; sheets: SheetView[]; lastAction?: LastAction | null }`
  - `interface Standing { place: number; playerId: string; name: string; total: number }`, `interface GameResult { standings: Standing[]; sheets: SheetView[] }`
  - `interface Joined { gameId: string; joinCode: string; playerId: string; playerToken: string }`
- Produces (rules.ts):
  - `allowedPoints(c: Category): number[]` (ascending)
  - `isAllowed(c: Category, points: number): boolean`
  - `parsePoints(raw: string): number | null` — trims; accepts only `/^\d+$/`; `"017"` → 17
  - `bonusState(sheet: SheetView): 'reached' | 'pending' | 'missed'`
  - `canExtraYams(sheet: SheetView): boolean`
  - `emptyCategories(sheet: SheetView): Category[]`
- Produces (fixtures.ts): `lobbyView()`, `inProgressView(overrides?)`, `finishedView()`,
  `resultWithTie()` — Ana (host), Bruno, Carla; ids `'p-ana'`, `'p-bruno'`, `'p-carla'`; game id `'g-1'`,
  code `'K7Q2MX'`.

- [ ] **Step 1: Write the failing tests** in `rules.test.ts`:
  - `allowedPoints('FOURS')` equals `[0,4,8,12,16,20]`; `THREE_OF_A_KIND`, `FOUR_OF_A_KIND`, `CHANCE`
    equal `[0, 5..30]`; `FULL_HOUSE` `[0,25]`; `SMALL_STRAIGHT` `[0,30]`; `LARGE_STRAIGHT` `[0,40]`;
    `YAMS` `[0,50]`.
  - `isAllowed('FOUR_OF_A_KIND', 17)` true; `isAllowed('FOUR_OF_A_KIND', 4)` false; 0 allowed for
    every category.
  - `parsePoints`: `''`→null, `' 17 '`→17, `'017'`→17, `'17.5'`→null, `'-5'`→null, `'1e1'`→null.
  - `bonusState`: upperTotal 63 → `'reached'`; upper boxes not all filled and 40 → `'pending'`; all six
    filled and 40 → `'missed'`.
  - `canExtraYams`: Yams 50, extraYams null, another box empty → true; Yams 0 → false; extraYams set →
    false; only Yams filled… all 13 filled → false.
- [ ] **Step 2:** `npm test -- rules` → FAIL (module missing).
- [ ] **Step 3:** Implement `types.ts`, `rules.ts`, `fixtures.ts` with the signatures above.
- [ ] **Step 4:** `npm test -- rules` → PASS.
- [ ] **Step 5: Commit** "Add wire types and score rules to the frontend".

### Task 3: Languages and error messages

**Files:**
- Create: `frontend/src/i18n/pt.ts`, `en.ts`, `I18n.tsx`, `errors.ts`, `i18n.test.tsx`

**Interfaces:**
- Produces:
  - `pt` is `as const` object of message keys → strings; `en: Messages` where
    `type Messages = { [K in keyof typeof pt]: string }` (a missing key fails `tsc`).
    Messages with parameters use `{name}` placeholders.
  - `type Lang = 'pt' | 'en'`; `initialLang(stored: string | null, navigatorLanguage: string): Lang`
  - `<I18nProvider>`; `useT(): { t(key: keyof Messages, params?: Record<string, string|number>): string; lang: Lang; setLang(l: Lang): void; categoryName(c: Category): string; hint(c: Category): string }`
    — `setLang` stores `yams.lang` and sets `document.documentElement.lang`.
  - `errorKey(code: string): keyof Messages` (unknown → `'error.unknown'`)

- [ ] **Step 1: Write the failing tests:**
  - `initialLang(null, 'pt-PT')` → `'pt'`; `initialLang(null, 'en-GB')` → `'en'`;
    `initialLang('en', 'pt-PT')` → `'en'`; `initialLang('xx', 'fr')` → `'en'`.
  - every code in `['INVALID_REQUEST','INVALID_PLAYER_NAME','INVALID_JOIN_CODE','UNAUTHORIZED','UNKNOWN_PLAYER','NOT_HOST','UNKNOWN_GAME','NOT_FOUND','STALE_TURN','CATEGORY_ALREADY_FILLED','NAME_TAKEN','GAME_FULL','GAME_ALREADY_STARTED','GAME_NOT_STARTED','GAME_FINISHED','GAME_NOT_FINISHED','NOTHING_TO_UNDO','PAYLOAD_TOO_LARGE','INVALID_POINTS','EXTRA_YAMS_NOT_ALLOWED','INTERNAL_ERROR','NETWORK']`
    maps to a key other than `'error.unknown'`, and both `pt[key]` and `en[key]` are non-empty.
  - `errorKey('SOMETHING_NEW')` → `'error.unknown'`.
  - rendering a probe component in `<I18nProvider>` with `localStorage['yams.lang']='en'` shows
    `categoryName('SMALL_STRAIGHT')` = "Small straight"; after `setLang('pt')` it shows
    "Pequena sequência" and `document.documentElement.lang === 'pt'`.
  - `hint('FOUR_OF_A_KIND')` is "0 ou 5 a 30" in pt and "0 or 5 to 30" in en; `hint('FOURS')` is
    "0, 4, 8 … 20".
- [ ] **Step 2:** `npm test -- i18n` → FAIL.
- [ ] **Step 3:** Write both dictionaries with every screen string the spec lists (Home, Lobby, Game,
  Result, entry sheet, extra Yams, Anular confirm, last-action lines, banner, errors, offline setup) and
  the error texts given in the spec; implement `I18n.tsx` and `errors.ts`.
- [ ] **Step 4:** `npm test -- i18n && npm run build` → PASS.
- [ ] **Step 5: Commit** "Add Portuguese and English dictionaries".

### Task 4: REST client

**Files:**
- Create: `frontend/src/api/client.ts`, `client.test.ts`

**Interfaces:**
- Produces:
  - `class ApiError extends Error { code: string; status: number; details: Record<string, unknown> }`
    (network failure → `code: 'NETWORK', status: 0`)
  - `createGame(playerName: string): Promise<Joined>`
  - `joinGame(joinCode: string, playerName: string): Promise<Joined>`
  - `getGame(gameId: string, token: string): Promise<GameView>`
  - `startGame(gameId, token): Promise<GameView>`
  - `scoreBox(gameId, token, playerId: string, category: Category, points: number): Promise<GameView>`
  - `extraYams(gameId, token, playerId: string, crossOut: Category): Promise<GameView>`
  - `undo(gameId, token, playerId: string): Promise<GameView>`
  - `getResult(gameId, token): Promise<GameResult>`
  All paths under `/api/v1`, header `X-Player-Token` on every call except create/join, JSON bodies
  exactly as in the README.

- [ ] **Step 1: Write the failing tests** with `vi.stubGlobal('fetch', vi.fn())`:
  - `scoreBox('g-1','tok','p-ana','FULL_HOUSE',25)` calls `/api/v1/games/g-1/scores`, method POST,
    header `X-Player-Token: tok`, body `{"playerId":"p-ana","category":"FULL_HOUSE","points":25}`, and
    resolves to the parsed JSON.
  - a 409 response `{"code":"STALE_TURN","details":{}}` rejects with `ApiError` `code==='STALE_TURN'`,
    `status===409`.
  - a non-JSON 502 rejects with `code==='INTERNAL_ERROR'`; a thrown `TypeError` rejects with
    `code==='NETWORK'`.
  - `createGame('Ana')` posts `{"playerName":"Ana"}` to `/api/v1/games` without the token header.
- [ ] **Step 2:** `npm test -- client` → FAIL.
- [ ] **Step 3:** Implement one private `request<T>(method, path, token?, body?)` and the wrappers.
- [ ] **Step 4:** `npm test -- client` → PASS.
- [ ] **Step 5: Commit** "Add the REST client for the game API".

### Task 5: Live connection with reconnect

**Files:**
- Create: `frontend/src/api/live.ts`, `live.test.ts`, `frontend/src/test/fakeSocket.ts`

**Interfaces:**
- Produces:
  - `type LiveStatus = 'connecting' | 'open' | 'down'`
  - `connectLive(opts: { gameId: string; token: string; onView(v: GameView): void; onStatus(s: LiveStatus): void; onGiveUpCheck(): void; makeSocket?: (url: string) => WebSocket; location?: Pick<Location,'protocol'|'host'> }): { close(): void }`
    URL: `${protocol==='https:'?'wss':'ws'}://${host}/api/v1/games/${gameId}/live?token=${encodeURIComponent(token)}`.
    Reconnect delays 1000, 2000, 4000, 8000, 10000, 10000… ms; after each failed reconnect it calls
    `onGiveUpCheck()` (the caller checks whether the game still exists). On `document`
    `visibilitychange` to visible while not open: reconnect immediately and call `onGiveUpCheck()`.
  - `FakeSocket` test double with `open()`, `message(data: string)`, `close()`, and a static `instances`.

- [ ] **Step 1: Write the failing tests** (fake timers):
  - URL is `wss://yams.example/api/v1/games/g-1/live?token=a%2Bb` for `https:` and token `a+b`.
  - `message(JSON.stringify(inProgressView()))` calls `onView` with the parsed view; status goes
    `connecting` → `open`.
  - after `close()` status is `down`; a new socket appears after 1000 ms, then 2000 ms after it closes
    again; `onGiveUpCheck` is called once per failed attempt.
  - **Review focus:** with the socket closed, dispatching `visibilitychange` with
    `document.visibilityState='visible'` creates a new socket at once and calls `onGiveUpCheck`.
  - `close()` from the handle stops reconnecting (no new socket after 20 s).
- [ ] **Step 2:** `npm test -- live` → FAIL.
- [ ] **Step 3:** Implement `connectLive`.
- [ ] **Step 4:** `npm test -- live` → PASS.
- [ ] **Step 5: Commit** "Add the live game connection with reconnect".

### Task 6: Session storage, share link and code input

**Files:**
- Create: `frontend/src/session.ts`, `session.test.ts`

**Interfaces:**
- Produces:
  - `interface Session { gameId: string; playerId: string; playerToken: string }`
  - `loadSession(): Session | null` (bad JSON → null), `saveSession(s: Session): void`,
    `clearSession(): void` — key `yams.session`
  - `codeFromUrl(search: string): string | null` — reads `codigo`, normalised, valid 6 chars only
  - `shareLink(origin: string, code: string): string` → `${origin}/?codigo=${code}`
  - `normalizeCodeInput(raw: string): string` — upper-case, drops chars outside the alphabet, max 6
  - `isLocalhost(hostname: string): boolean` (`localhost`, `127.0.0.1`, `::1`)

- [ ] **Step 1: Write the failing tests:** save/load round-trip; `localStorage['yams.session']='{'` →
  `loadSession()` null; `codeFromUrl('?codigo=k7q2mx')` → `'K7Q2MX'`; `codeFromUrl('?codigo=K7Q')` →
  null; `normalizeCodeInput('k0o1i-7q2mxz')` → `'K7Q2MX'`; `shareLink('https://y.onrender.com','K7Q2MX')`
  → `'https://y.onrender.com/?codigo=K7Q2MX'`.
- [ ] **Step 2:** `npm test -- session` → FAIL.  **Step 3:** implement.  **Step 4:** PASS.
- [ ] **Step 5: Commit** "Add session storage and share links".

### Task 7: Online game state

**Files:**
- Create: `frontend/src/game/actions.ts`, `frontend/src/online/onlineReducer.ts`,
  `onlineReducer.test.ts`, `frontend/src/online/useOnlineGame.ts`, `useOnlineGame.test.tsx`

**Interfaces:**
- Produces (actions.ts):
  `interface GameActions { score(category: Category, points: number): Promise<void>; extraYams(crossOut: Category): Promise<void>; undo(): Promise<void>; pending: boolean }`
- Produces (onlineReducer.ts):
  - `interface OnlineState { session: Session | null; view: GameView | null; result: GameResult | null; pending: boolean; error: { key: keyof Messages; params?: Record<string,string|number> } | null; live: LiveStatus; gone: boolean }`
  - `type OnlineEvent = {type:'joined'; session} | {type:'view'; view} | {type:'result'; result} | {type:'pending'} | {type:'failed'; error: ApiError} | {type:'live'; status} | {type:'gone'} | {type:'dismissError'} | {type:'leave'}`
  - `onlineReducer(s: OnlineState, e: OnlineEvent): OnlineState`
- Produces (useOnlineGame.ts):
  `useOnlineGame(): { state: OnlineState; create(name: string): Promise<void>; join(code: string, name: string): Promise<void>; start(): Promise<void>; actions: GameActions; leave(): void; dismissError(): void }`
  — on mount with a stored session: `getGame` then `connectLive`; `score` sends
  `view.currentPlayerId`; `undo` sends `view.lastAction.playerId`; when `view.status` turns
  `FINISHED`, calls `getResult` (and again after any later finish); `STALE_TURN` → `failed` then
  `getGame` and `view`; `UNKNOWN_GAME`/`UNKNOWN_PLAYER`/`UNAUTHORIZED` on `getGame` → `clearSession`
  and `gone`.

- [ ] **Step 1: Write the failing reducer tests:**
  - `view` replaces `view` and clears `pending`.
  - a `view` with status `IN_PROGRESS` after a `result` was stored drops `result` (undo out of
    finished).
  - `failed` with `INVALID_POINTS` sets `error.key` to the invalid-points key with
    `params.category`/`params.value` from `details`.
  - `gone` sets `session: null`, `view: null`, `gone: true`.
- [ ] **Step 2: Write the failing hook tests** (`vi.mock('../api/client')`, `FakeSocket`):
  - **Review focus:** stored session + `getGame` rejecting `UNKNOWN_GAME` → `state.gone` true and
    `localStorage['yams.session']` removed.
  - `actions.score('FULL_HOUSE', 25)` calls `scoreBox('g-1', tok, 'p-ana', 'FULL_HOUSE', 25)` when
    the current player is Ana.
  - a pushed view with status `FINISHED` triggers exactly one `getResult`.
  - `scoreBox` rejecting `STALE_TURN` → `state.error.key` is the stale key and `getGame` is called
    once, its view stored.
- [ ] **Step 3:** `npm test -- online` → FAIL.  **Step 4:** implement.  **Step 5:** PASS.
- [ ] **Step 6: Commit** "Add the online game state and actions".

### Task 8: Home screen

**Files:**
- Create: `frontend/src/screens/Home.tsx`, `Home.test.tsx`, `frontend/src/components/Toast.tsx`

**Interfaces:**
- Consumes: `useT`, `codeFromUrl`, `normalizeCodeInput`.
- Produces: `Home(props: { onCreate(name: string): void; onJoin(code: string, name: string): void; onOffline(): void; offlineSaved: boolean; online: boolean; initialCode: string | null; message?: string })`

- [ ] **Step 1: Write the failing tests:**
  - typing "  Ana  " and pressing "Criar jogo" calls `onCreate('Ana')`.
  - **Review focus:** an empty or whitespace name, or 21 characters, disables Criar/Entrar and shows
    the name hint.
  - `initialCode='K7Q2MX'` shows the join form with the code filled.
  - the code field turns "k0o7" into "K7".
  - `online=false` disables Criar and Entrar and shows "Sem internet — joga neste telemóvel.";
    "Jogar neste telemóvel" stays enabled; `offlineSaved` shows "Continuar jogo neste telemóvel".
  - clicking "EN" switches the button to "Create game".
- [ ] **Step 2:** FAIL.  **Step 3:** implement with the theme.  **Step 4:** PASS.
- [ ] **Step 5: Commit** "Add the home screen".

### Task 9: Lobby screen

**Files:**
- Create: `frontend/src/screens/Lobby.tsx`, `Lobby.test.tsx`

**Interfaces:**
- Produces: `Lobby(props: { view: GameView; me: string; onStart(): void; pending: boolean; origin: string; hostname: string; share?: (data: ShareData) => Promise<void>; copy?: (text: string) => boolean })`
  (`share` defaults to `navigator.share` if present; `copy` defaults to a hidden-textarea
  `document.execCommand('copy')`).

- [ ] **Step 1: Write the failing tests** (`lobbyView()` fixture):
  - shows the code "K7Q2MX", the link `https://y.onrender.com/?codigo=K7Q2MX` as text, the players in
    join order, "(anfitrião)" next to Ana.
  - host (`me='p-ana'`) sees "Começar"; Bruno sees "À espera que o anfitrião comece…".
  - "Partilhar" calls `share` with the link when provided; without `share` it calls `copy` and shows
    "Link copiado".
  - `hostname='localhost'` shows the network-address warning.
- [ ] **Step 2:** FAIL.  **Step 3:** implement.  **Step 4:** PASS.
- [ ] **Step 5: Commit** "Add the lobby screen".

### Task 10: Score grid

**Files:**
- Create: `frontend/src/components/ScoreGrid.tsx`, `ScoreGrid.test.tsx`

**Interfaces:**
- Produces: `ScoreGrid(props: { view: Pick<GameView,'players'|'sheets'|'currentPlayerId'|'lastAction'>; me?: string; onPick?(category: Category): void })`
  — rows in order 1–6, Soma, Bónus, the 7 lower boxes, Yams extra, Total; header row and first
  column `position: sticky`; current player's column has class `turn`; "＋" buttons only in the current
  player's empty boxes and only when `onPick` is given; zeros have class `crossed`.
- Produces: `lastActionText(t, view): string | null` exported from the same file (spec wording:
  "Bruno marcou 17 no Quadrado da Ana", "… riscou o Quadrado …", "Yams extra da Ana (riscou o Chance)";
  the `enteredBy` name is omitted when it equals the player).

- [ ] **Step 1: Write the failing tests:**
  - with Ana current and FOURS empty, the "＋" button labelled "Marcar 4 — Ana" exists and calls
    `onPick('FOURS')`; Bruno's empty boxes have no button.
  - Bónus cell shows "35" for upper 63, "—" for pending, "0" for missed.
  - Yams extra row shows "50" when `extraYams` is set, "—" otherwise.
  - `me='p-bruno'` puts "(tu)" next to Bruno.
  - the cell of `lastAction` (its player and category) has class `last` (brief highlight via CSS
    animation).
  - `lastActionText` returns the three wordings above for the matching `lastAction`s, in pt.
- [ ] **Step 2:** FAIL.  **Step 3:** implement.  **Step 4:** PASS.
- [ ] **Step 5: Commit** "Add the score grid".

### Task 11: Score entry sheet

**Files:**
- Create: `frontend/src/components/ScoreEntrySheet.tsx`, `ScoreEntrySheet.test.tsx`

**Interfaces:**
- Produces: `ScoreEntrySheet(props: { playerName: string; category: Category; pending: boolean; onSubmit(points: number): void; onClose(): void })`
  — input `inputMode="numeric"`, autofocus; hint from `useT().hint`.

- [ ] **Step 1: Write the failing tests:**
  - title "Ana · Quadrado", hint "0 ou 5 a 30".
  - **Review focus:** for `FOUR_OF_A_KIND`, typing each of `''`, `'17.5'`, `'-5'`, `'1e1'`, `'4'`,
    `'31'` leaves "Marcar" disabled; `'4'` and `'31'` show "Valor inválido. Quadrado aceita 0 ou 5 a
    30."; `'017'` enables "Marcar 17" and submitting calls `onSubmit(17)`.
  - "Riscar (0)" calls `onSubmit(0)`.
  - `pending` disables both buttons.
- [ ] **Step 2:** FAIL.  **Step 3:** implement (uses `parsePoints`, `isAllowed`).  **Step 4:** PASS.
- [ ] **Step 5: Commit** "Add the score entry sheet".

### Task 12: Game screen with Yams extra and Anular

**Files:**
- Create: `frontend/src/screens/Game.tsx`, `Game.test.tsx`, `frontend/src/components/ExtraYamsSheet.tsx`,
  `ConfirmDialog.tsx`, `ConnectionBanner.tsx`

**Interfaces:**
- Consumes: `ScoreGrid`, `ScoreEntrySheet`, `GameActions`, `canExtraYams`, `emptyCategories`,
  `lastActionText`.
- Produces: `Game(props: { view: GameView; actions: GameActions; me?: string; code?: string; live?: LiveStatus; error?: string | null; onDismissError?(): void })`
  — header pill "A tua vez" when `me === currentPlayerId`, else "Vez de {name}"; bottom bar Anular
  and Yams extra; `ConnectionBanner` shown when `live === 'down'`.

- [ ] **Step 1: Write the failing tests** (fake `GameActions` with `vi.fn().mockResolvedValue()`):
  - tapping "＋" on Quadrado, typing 17, "Marcar 17" → `actions.score('FOUR_OF_A_KIND', 17)` and the
    sheet closes.
  - Yams extra disabled unless `canExtraYams(current sheet)`; when enabled, choosing "Chance" then
    confirming → `actions.extraYams('CHANCE')`.
  - Anular disabled with no `lastAction`; with one, the dialog text is "Anular: Bruno marcou 17 no
    Quadrado da Ana?" and confirming → `actions.undo()`.
  - **Review focus:** `actions.score` rejecting while `error` becomes the stale message: the entry
    sheet closes, the toast shows "Alguém jogou entretanto — a folha foi atualizada." once, and no
    second `score` call happens.
  - `live='down'` shows "Sem ligação — a reconectar…".
- [ ] **Step 2:** FAIL.  **Step 3:** implement.  **Step 4:** PASS.
- [ ] **Step 5: Commit** "Add the game screen with extra Yams and undo".

### Task 13: Result screen

**Files:**
- Create: `frontend/src/screens/Result.tsx`, `Result.test.tsx`

**Interfaces:**
- Produces: `Result(props: { result: GameResult; view: GameView; actions: GameActions; onNewGame(): void })`

- [ ] **Step 1: Write the failing tests** (`resultWithTie()`): rows "1. Bruno 241", "2. Ana 230",
  "2. Carla 230" in that order; the read-only grid has no "＋" buttons; "Anular" opens the confirm and
  calls `actions.undo()`; "Novo jogo" calls `onNewGame`.
- [ ] **Step 2:** FAIL.  **Step 3:** implement.  **Step 4:** PASS.
- [ ] **Step 5: Commit** "Add the result screen".

### Task 14: App shell, manual end-to-end check, docs

**Files:**
- Modify: `frontend/src/App.tsx`, `App.test.tsx`, `README.md`, `docs/getting-started.md`, `AGENTS.md`

**Interfaces:**
- Consumes: `useOnlineGame`, all screens.
- Produces: `App` chooses: Home (no session / gone) → Lobby (`LOBBY`) → Game (`IN_PROGRESS`) →
  Result (`FINISHED` with `result`); listens to `online`/`offline` events for `Home.online`.
  (Offline routing is added in Task 16.)

- [ ] **Step 1: Write the failing tests** (mock client + `FakeSocket`): create "Ana" → lobby with the
  code; a pushed `IN_PROGRESS` view shows the grid; a pushed `FINISHED` view plus result shows the
  ranking; with `?codigo=K7Q2MX` in `location.search` the join form opens filled; a `gone` state shows
  "Esse jogo já não existe.".
- [ ] **Step 2:** FAIL.  **Step 3:** implement.  **Step 4:** `npm test && npm run lint && npm run build`
  → PASS.
- [ ] **Step 5: Manual check.** Start the backend (`sbt server/run`, or `docker compose up --build`
  once Docker Desktop is running) and `npm run dev`. In a normal window and a private window (one at
  375×812): create, share link, join, start, score in both windows, cross out, wrong value refused,
  extra Yams, Anular, `STALE_TURN` by scoring in both at once, reload mid-game resumes, stop and start
  the backend → "Esse jogo já não existe.", play to the end, ranking. Fix anything found with a test
  first.
- [ ] **Step 6:** Docs: README gains "Frontend" (what it is, `npm install`, `npm run dev`, phones on the
  LAN at `http://<mac-ip>:5173`, `npm test`); getting-started gains a "Run the frontend" section
  (Node install from nodejs.org, PATH line, both servers, phone access); AGENTS.md §1 says the frontend
  lives in `frontend/` and is in Portuguese and English, §2 gains the English column note, §4 layout
  lists `frontend/`.
- [ ] **Step 7: Commit** "Wire the frontend screens and document running it".

---

# Phase 2 — Offline play

### Task 15: Local rules engine

**Files:**
- Create: `frontend/src/offline/engine.ts`, `engine.test.ts`

**Interfaces:**
- Produces:
  - `interface LocalGame` (serialisable plain object: players, sheets, turn index, lastAction with the
    previous state for one-level undo)
  - `type EngineError = 'INVALID_PLAYER_NAME' | 'NAME_TAKEN' | 'GAME_FULL' | 'INVALID_POINTS' | 'CATEGORY_ALREADY_FILLED' | 'EXTRA_YAMS_NOT_ALLOWED' | 'GAME_FINISHED' | 'NOTHING_TO_UNDO'`
  - `type Outcome = { ok: true; game: LocalGame } | { ok: false; error: EngineError }`
  - `newLocalGame(names: string[]): Outcome` (trims; 1–20 names; each 1–20 chars; unique)
  - `scoreLocal(g, category, points): Outcome`, `extraYamsLocal(g, crossOut): Outcome`,
    `undoLocal(g): Outcome`
  - `toView(g: LocalGame): GameView` (status `IN_PROGRESS`/`FINISHED`, id `'local'`, joinCode `''`,
    totals computed exactly as `ScoreSheet`) and `localResult(g): GameResult | null` (ties share a
    place, as `Game.ranking`).

- [ ] **Step 1: Write the failing example tests,** one per rule, named after it, mirroring
  `modules/core/src/test/scala/yams/core/*Suite.scala`: turn passes after each action; 0 allowed in any
  box; filled box refused; invalid points refused; bonus 35 at upper 63 and not at 62; extra Yams
  needs Yams 50, works once, refused when no other box is empty, adds 50 and sets the chosen box to 0;
  undo restores the previous state and the turn, only one level, also after finishing; game finishes
  after 13×N actions; ranking 241/230/230 → places 1/2/2.
- [ ] **Step 2: Write the failing property test** (`npm install --save-exact -D fast-check`; commit
  body: "property tests mirror the backend's ScalaCheck suites"): for random players (1–4) and random
  sequences of valid moves until finished, each sheet's `total === upperTotal + bonus + lowerTotal`,
  `bonus === (upperTotal >= 63 ? 35 : 0)`, and the game is `FINISHED` after exactly 13×N actions.
- [ ] **Step 3:** `npm test -- engine` → FAIL.  **Step 4:** implement (reuse `rules.ts`).
  **Step 5:** PASS.
- [ ] **Step 6: Commit** "Add the offline rules engine".

### Task 16: Offline setup and play

**Files:**
- Create: `frontend/src/offline/useOfflineGame.ts`, `useOfflineGame.test.ts`,
  `frontend/src/screens/OfflineSetup.tsx`, `OfflineSetup.test.tsx`
- Modify: `frontend/src/App.tsx`, `App.test.tsx`

**Interfaces:**
- Produces:
  - `useOfflineGame(): { view: GameView | null; result: GameResult | null; actions: GameActions; error: string | null; start(names: string[]): EngineError | null; clear(): void; saved: boolean }`
    — saves to `localStorage['yams.offline']` after every change; loads it on mount.
  - `OfflineSetup(props: { onStart(names: string[]): EngineError | null; onBack(): void })` — add,
    remove, move up/down names; "Começar".
  - App: "Jogar neste telemóvel" → OfflineSetup (or straight to the saved game); offline Game has no
    `me`, no code; "Novo jogo" clears `yams.offline`.

- [ ] **Step 1: Write the failing tests:**
  - **Review focus:** OfflineSetup refuses "  " (empty), a 21-character name and a duplicate "Ana"
    with the matching message; "Começar" disabled with no names.
  - `start(['Ana','Bruno'])` then `actions.score('CHANCE', 20)` → `view.currentPlayerId` is Bruno and
    `localStorage['yams.offline']` holds the game; a fresh hook instance loads it.
  - App: an offline game played to the end shows the ranking; reload mid-game resumes.
- [ ] **Step 2:** FAIL.  **Step 3:** implement.  **Step 4:** `npm test && npm run build` → PASS.
- [ ] **Step 5: Commit** "Add offline play on one phone".

### Task 17: App available offline

**Files:**
- Modify: `frontend/vite.config.ts`, `frontend/index.html`
- Create: `frontend/public/icons/icon-192.png`, `icon-512.png`, `icon.svg`, `frontend/src/pwa.test.ts`

**Interfaces:**
- Produces: build output `dist/sw.js` and `dist/manifest.webmanifest` (name "Yams", `theme_color`
  `#0f3d2e`, `background_color` `#0f3d2e`, `display: standalone`, `start_url: '/'`).

- [ ] **Step 1:** `npm install --save-exact -D vite-plugin-pwa` (commit body: "generates the precache
  list from the build; a hand-written list would go stale").
- [ ] **Step 2: Write the failing test** `pwa.test.ts`: runs Vite's `build()` into a temp dir and
  asserts `sw.js` and `manifest.webmanifest` exist, the manifest has the values above, and `sw.js`
  does not contain `/api/`.
- [ ] **Step 3:** FAIL.  **Step 4:** configure `VitePWA({ registerType: 'prompt', workbox: {
  navigateFallbackDenylist: [/^\/api\//] }, manifest: {...} })`; register in `main.tsx` and apply an
  update only on the next load (never reload mid-game). Simple dice icons drawn as SVG and exported to
  PNG.  **Step 5:** PASS.
- [ ] **Step 6: Manual check:** `npm run build && npm run preview`, load once, set the browser offline,
  reload → the app opens and an offline game can be played.
- [ ] **Step 7: Commit** "Cache the app so it opens without internet".

---

# Phase 3 — Hosting

### Task 18: Backend serves the built app

**Files:**
- Create: `modules/server/src/main/scala/yams/server/routes/StaticRoutes.scala`,
  `modules/server/src/test/scala/yams/server/routes/StaticRoutesSuite.scala`
- Modify: `AppConfig.scala` (`staticDir: Option[java.nio.file.Path]` from `YAMS_STATIC_DIR`),
  `AppConfigSuite` (if present), `Main.scala` (`GameRoutes(service) <+> LiveRoutes(service, ws) <+>
  config.staticDir.fold(HttpRoutes.empty[IO])(StaticRoutes(_))` inside `Edge`), README config table.

**Interfaces:**
- Produces: `object StaticRoutes { def apply(dir: fs2.io.file.Path): HttpRoutes[IO] }` — GET only;
  never matches paths under `/api/`; serves a file under `dir` when it exists (no `..` escape), else
  `index.html`; `Cache-Control: no-cache` on `index.html`, `sw.js`, `manifest.webmanifest`;
  `Cache-Control: public, max-age=31536000, immutable` under `/assets/`. Uses http4s-server's
  `StaticFile` (already on the classpath, no new dependency).

- [ ] **Step 1: Write the failing tests** (`CatsEffectSuite`, temp dir with `index.html`,
  `assets/app-abc.js`, `sw.js`; run through `Edge(StaticRoutes(dir))`):
  - `GET /` → 200, body of `index.html`, `no-cache`.
  - `GET /lobby/whatever` → 200 `index.html`.
  - `GET /assets/app-abc.js` → 200, `immutable`.
  - `GET /api/v1/nope` → 404 `NOT_FOUND` (falls through to `Edge`).
  - `GET /../secret` → never a file outside `dir`.
  - `AppConfig`: unset `YAMS_STATIC_DIR` → `None`.
- [ ] **Step 2:** `sbt "server/testOnly yams.server.routes.StaticRoutesSuite"` → FAIL.
- [ ] **Step 3:** implement; wire in `Main`.
- [ ] **Step 4:** `sbt check` → passes, zero warnings.
- [ ] **Step 5: Commit** "Serve the built frontend from the backend".

### Task 19: Docker image and Render blueprint

**Files:**
- Modify: `Dockerfile`, `compose.yaml`, `README.md`, `docs/getting-started.md`, `.dockerignore`
  (create if missing: `frontend/node_modules`, `frontend/dist`, `**/target`)
- Create: `render.yaml`

**Interfaces:**
- Produces: one image serving app + API on `YAMS_HTTP_PORT`.

- [ ] **Step 1:** Dockerfile: new first stage `FROM node:26.14.0-slim AS web` → `WORKDIR /web`, copy
  `frontend/package.json` + `package-lock.json`, `npm ci`, copy `frontend/`, `npm run build`. Runtime
  stage: `COPY --from=web --chown=yams:yams /web/dist /opt/yams/static`, `ENV
  YAMS_STATIC_DIR=/opt/yams/static`.
- [ ] **Step 2:** `render.yaml`: one `type: web`, `runtime: docker`, `plan: free`, `envVars`:
  `YAMS_HTTP_PORT=10000`, `JAVA_OPTS=-Xmx300m`; `healthCheckPath: /`.
- [ ] **Step 3: Verify:** Docker Desktop running, then `docker compose up --build`; open
  `http://localhost:8080` → the app loads; create and play a short game; `curl -s
  localhost:8080/api/v1/games/x` → `{"code":"UNKNOWN_GAME"…}` or `UNAUTHORIZED` (API untouched).
- [ ] **Step 4:** Re-check Render's current free-plan terms (sleep time, memory, WebSockets) on
  render.com and correct the docs if they changed.
- [ ] **Step 5:** Docs: README "Deploy to Render" (push to GitHub, New → Blueprint, pick the repo,
  the `…onrender.com` address, the sleep caveat: idle ~15 min loses games); getting-started gets the
  same steps. These are the user's steps; do not create accounts or push.
- [ ] **Step 6: Commit** "Build the frontend into the image and add a Render blueprint".
