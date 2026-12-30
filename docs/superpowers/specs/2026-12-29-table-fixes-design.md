# Table fixes: corrections, rewind, seating, players without a phone, screen on

Changes asked for after playing a real game with the app. Builds on
[the backend design](2026-12-06-yams-backend-design.md) and
[the frontend design](2026-12-12-yams-frontend-design.md); where they disagree, this document wins, and
both are updated in the same change.

Items marked **(call)** are the author's decisions, not something the user asked for.

## Intent

At a real table four things got in the way: a wrong score noticed a few plays later could not be fixed;
the turn order was the join order, not the seating; people who did not want to use a phone could not
play; and phones locked between turns. The app must keep up with the table instead of interrupting it.

## Goals

1. **Correct any box** of any player, at any time: replace the score, or delete it.
2. **Refill a deleted box at any time**: the player does not have to wait for their turn, and never ends up
   with fewer scores than the others.
3. **Rewind** as many moves as wanted, not only the last one.
4. **Reorder players** in the waiting room and during the game, between any two turns: one seat at a time, or
   any player straight to any seat.
5. **Add players without a phone** in the waiting room and during the game. Anyone enters their scores.
6. **Keep the screen on** while the score sheet is open.
7. 1 to 6 also work in the offline game (one phone keeps the sheet), with the same rules.

The host's only special powers stay the ones they have today: starting the game and cancelling it.

## Non-goals

- Redo after a rewind.
- Joining by code from another phone once the game has started.
- Moving a player added by name onto their own phone later.
- Removing a player who has already scored.
- An audit screen of who changed what. The last-move line names who entered it, as today.
- A workaround (hidden video) for phones or addresses that refuse to stay awake.

## Anti-goals (failures even if it "works")

- A score entered as a turn landing as a catch-up score, or the other way round, because a screen was
  out of date.
- Someone who is not behind being able to score outside their turn.
- A game that can never finish, or that waits for a player whose sheet is full.
- Changing the seats or adding a player losing a score, or changing whose turn it is.
- An old copy of the app, still cached on a phone, crashing against the new server.

**Known limit (call):** an old cached app that is showing the final ranking does not refresh it when a score
is corrected afterwards, until it is reloaded. The server cannot fix that for it.

## Approaches

How corrections work was the one real choice:

| Approach | Trade-off |
|----------|-----------|
| **A. Fix the box** (picked) | Edits one box, touches nothing else. Needs a rule for the box left empty. |
| B. Rewind only | Simplest, but fixing an old score means re-entering every good score since. |
| C. Editable history of moves | A plus a record of who changed what. Most work, little gain at the table. |

The user picked **A**, and asked for **B's rewind as well**, as a separate tool.

## Rules

### Rounds and turns

Today the turn is an index that goes round the players, and undo restores the whole previous game. Both
break once boxes can be emptied, seats can change and players can arrive late. The game in progress keeps:

- `players`, in seat order;
- the current player, **by id**, so reordering never changes whose turn it is;
- the `round`, starting at 1;
- which players have already **taken their turn** in this round.

A finished game keeps the same turn state (with its last current player), so it can be reopened.

**Passing the turn.** From the current seat, go round the table to the next player who has not taken
their turn this round and whose sheet is not full. If there is none, a new round starts: the set is
cleared, and the same search runs from the same seat (so it can come back to the same player). With no
corrections, reordering or late players this is exactly today's rotation.

**Finish.** The game is finished when every sheet is full. A player whose sheet is full is skipped, so
players with empty boxes go on taking turns until none are left.

**After every change** (score, catch-up, correction, rewind, adding or removing a player) the same two
steps run, in this order:

1. If every sheet of the players now in the game is full, the game is finished.
2. Otherwise it is in progress. If the current player is no longer in the game or their sheet is full, the
   turn passes from their seat.

### Owed boxes and catching up

A player **owes** boxes when their sheet has fewer filled boxes than turns that have gone by for them:

```
turnsGone(p) = min(13, round - 1 + (1 if p has taken their turn this round, else 0))
owed(p)      = max(0, turnsGone(p) - filled boxes of p)
```

A player who owes boxes can **catch up**: fill any of their empty boxes, whether or not it is their turn.
Catching up never passes the turn. Nobody else can score outside their turn. It happens in two cases:

- **After a delete.** Ana's 18 was entered in Quadrado instead of Triângulo. Delete Quadrado, and Ana owes
  one box: any of her empty boxes takes the 18.
- **After joining late.** Someone added in round 5 owes four boxes. They can roll those straight away, a
  few at a time, or leave them: at the end they simply have more turns than the others. **(call)**

On a player's own turn, a score always counts as the turn, and the turn passes; they still owe the same
number and can catch up after. **(call: earlier it was suggested that the owed box is settled first. The
sheet ends up the same, and this way a late player does not hold everyone up for several turns in a row.)**

A score request says which it is: `catchUp: false` (or absent) must be for the current player, else
`STALE_TURN`; `catchUp: true` must be for a player who owes a box, else `STALE_TURN`, and never passes the
turn because of the score itself, even if it has meanwhile become that player's turn. The app always sends
`false` for the current player. Extra Yams takes the same flag.

The player alone no longer identifies a turn: near the end, a late player can have several in a row, so two
phones entering the same roll could both be accepted. The request therefore also carries what the sender
saw: `round` for a turn, `owed` for a catch-up. A different value fails with `STALE_TURN`. An absent one
(old app) is not checked.

### Corrections

Any player in the game may correct any **filled** box of any player, in progress or finished.

- **Replace**: the new points must be allowed for that box. The turn does not change.
- **Delete**: the box becomes empty. The turn does not change.
- The request carries the value the sender saw (`seen`). If the box holds something else, or is empty,
  it fails with `STALE_TURN` and the phone reloads the game. So two phones cannot fix the same box twice.
- **Extra Yams**: the box it crossed out can only be deleted, which also takes away its +50 (the extra
  Yams can be entered again). The Yams box cannot be changed while the player has an extra Yams, since
  the extra Yams depends on it. Both refusals are `CORRECTION_NOT_ALLOWED`.
- **Checks, in order**: game started and not cancelled, sender in the game, target player in the game,
  `seen`, `CORRECTION_NOT_ALLOWED`, `INVALID_POINTS`.
- **Finished games**: replacing keeps the game finished and the ranking is recomputed. Deleting reopens
  the game, and it is that player's turn.

### Rewind

Every score, extra Yams, catch-up and correction is a **move**, with a number that is never reused in the
same game. The game keeps, for each move, the sheets and turn state from before it, back to the start.

- Rewinding to a move reverts it **and every move after it**. Any player may do it, in progress or
  finished. Whether the game is then finished follows from the sheets: rewinding the last score reopens
  it, while rewinding a replacement made after the end leaves it finished.
- The request names the move to rewind to and the latest move the sender sees. If the latest move is
  another one, or the move no longer exists, it fails with `STALE_TURN`.
- Seat order and the player list are **not** moves: a rewind changes scores and the turn only. **(call)**
  A player added after the point rewound to stays, with an empty sheet. A player removed after it stays
  removed, and if the restored turn was theirs it passes on.
- `NOTHING_TO_UNDO` when there are no moves.

### Seat order

- **Any player** can reorder, in the waiting room and in progress; not once finished.
- The first seat plays first when the game starts, even if it is not the host.
- During a game, moving someone changes only who comes next. The current turn stays where it is, and a
  player who has already played this round does not play again until the next.
- The request carries the full new order and the order the sender saw. If the order seen is not the current
  one, or the new one does not hold exactly the same players, it fails with `STALE_PLAYERS` and the phone
  reloads the game. So two people moving players at once cannot silently undo each other.

### Players without a phone

- **Any player** can add one, by name, in the waiting room and in progress; not once finished. The
  name rules (1–20 characters, unique ignoring case) and the 20-player limit apply.
- They take the last seat; the arrows move them. They have no token, so nobody can act *as* them; anyone
  enters scores *for* them, as is already the case for every player.
- Added during the game, they have not taken their turn in the current round.
- Any player can **remove** a player without a phone, in case of a typo, in the waiting room or during the
  game as long as no move in the history is theirs. Otherwise `PLAYER_NOT_REMOVABLE`, as for any player
  with a phone. If it was their turn, the turn passes; if everyone else's sheet is full, the game finishes.
  The last remaining player cannot be removed. **(call)**
- When the player a request is *for* is no longer in the game, it fails with `STALE_PLAYERS`, not
  `UNKNOWN_PLAYER`: that one means the *sender* is not in the game, and makes the phone forget it.

## API

Everything is **additive**: the app is cached on phones and updates on the visit *after* a deploy, so an
old app will meet the new server.

| Method | Path | Who | Body |
|--------|------|-----|------|
| POST | `/games/{id}/scores` | any player | gains optional `catchUp`, `round`, `owed` |
| POST | `/games/{id}/extra-yams` | any player | gains optional `catchUp`, `round`, `owed` |
| POST | `/games/{id}/corrections` | any player | `{playerId, category, seen, points}`; `points: null` deletes |
| POST | `/games/{id}/rewind` | any player | `{to, latest}` (move numbers) |
| POST | `/games/{id}/undo` | any player | for old apps: reverts the latest move; `STALE_TURN` if that is a correction |
| PUT | `/games/{id}/order` | any player | `{playerIds, seen}` (both full orders) |
| POST | `/games/{id}/players` | any player | `{playerName}` |
| DELETE | `/games/{id}/players/{playerId}` | any player | none |

All return the game snapshot. `GameView` gains:

- on each player: `hasPhone`;
- on each sheet: `owed`;
- `round`;
- `moves`, oldest first: `{number, type, playerId, enteredBy, category, points, before}`, where `type` is
  `SCORED`, `EXTRA_YAMS` or `CORRECTED`. `before` is the replaced value of a correction, and `points` is
  absent when the correction was a delete. The builder may adjust the exact fields.

`lastAction` stays for old apps: the latest move when it is a score or an extra Yams, and null when it is
a correction, which old apps cannot describe. The new app uses `moves` only.

New error codes, each with an HTTP mapping and a message in both languages: `CORRECTION_NOT_ALLOWED`
(422), `STALE_PLAYERS` (409), `PLAYER_NOT_REMOVABLE` (409). The phone reloads the game after
`STALE_PLAYERS`, `PLAYER_NOT_REMOVABLE` and `CATEGORY_ALREADY_FILLED`, as it does after `STALE_TURN`.

## Screens

### Waiting room

Everyone has ↑ ↓ beside each name, as in the offline setup, and sees the list change live, with
"(sem telemóvel)" beside players without a phone. Those players also have ✕ and, below the
list, there is a name field with **Juntar jogador sem telemóvel**.

### Score sheet

> Since `2026-12-30-manage-players-design.md`, the arrows, ✕, the ＋ column and tapping a name are there only
> after **Gerir jogadores**, until **Concluído**; the scores are locked meanwhile.

```
             | Ana (tu) | Rui   | Avó   |
             |  ←  →    | ←  →  | ←  →  | ＋ |     for every player
 Triângulo   |   ＋     |  22   |  ＋   |
 Quadrado    |   18     |   ·   |  ＋   |
```

- **Arrows** sit under each name and move that column one seat. The first ← and last → are disabled.
  Every player has them. Columns are at least 64px wide, so each arrow is
  about 32px wide and 44px tall; the header stays fixed while scrolling, and the grid leaves room for it.
- **Moving straight to a seat**: tapping a player's name opens "Mover Ana", a list of the places they can go:
  "Primeiro lugar", "Depois de Rui", "Depois de Avó"…, with the current place marked. One tap moves them and
  closes the list. Every player can do it, as with the arrows, and the same rule applies: the current turn
  stays where it is. The list stays open when the turn passes, and closes if the players or their order
  change. The names in the waiting room and in the offline setup open the same list. **(call)**
- **＋ column** at the right end of the names opens a small sheet: a name field and **Juntar**. In the
  same place as the arrows, a player without a phone who can still be removed also has a ✕, with a
  confirmation. Every player can add and remove.
- **Empty boxes** show ＋ for the current player, as today, and for any player who owes boxes. Under the
  name of a player who owes, a short note: "faltam 2".
- **Filled boxes** are tappable. They open the entry sheet titled "Corrigir · Ana · Quadrado", showing the
  current score, with the usual field or fixed buttons, **Guardar** and **Apagar**. Saving an unchanged
  value is disabled. Apagar asks for no second confirmation, since Anular reverts it. **(call)**
- **Boxes tied to an extra Yams**: the crossed-out box offers only **Apagar**, with a note that the +50 goes
  too. The Yams box shows why it cannot be changed, and no buttons.
- **Extra Yams while catching up**: the bottom button is still for the current player. When a player who
  owes boxes may have an extra Yams, the entry sheet of their empty box also offers **Yams extra (+50,
  risca esta casa)**.
- An open sheet closes when what it was opened for changes: the player or the round, for a turn score; how
  many boxes that player owes, for a catch-up; the box's value, for any of them; or the player leaving the
  game.

### Anular

Opens a list of moves, newest first, each in the words of the last-move line ("Ana · Quadrado: 18",
"Quadrado da Ana corrigido: 18 → 17"). The newest is selected, so undoing one move still takes two taps.
Selecting an older one marks every move above it too, and the button reads **Anular 3 jogadas**. If a new
move arrives while the list is open, the list closes. The same list opens from the ranking screen.

### Ranking

Boxes in the final sheet can be corrected as in the game. The ranking is fetched again whenever the
finished game changes, not only when it becomes finished; until it arrives the previous one stays on
screen. The final sheet is drawn from the live game, not from the fetched ranking, so a box never shows an
old value. No arrows and no ＋ column.

### Screen on

While the score sheet is open, online or offline, the app holds a Screen Wake Lock. The phone releases it
whenever the app goes to the background, so it is asked for again when the app is visible again. Leaving
the sheet, or the end of the game, releases it. If it is missing or refused (plain http, battery saver, old
browser), nothing is shown and the phone locks as usual. It works on the hosted https address. On an iPhone
it needs iOS 16.4, or 18.4 when opened from the home screen icon.

## Offline game

The offline engine is a port of `core` and gets the same rules, tested with the same examples. There is no
host and no cancel, as today. The setup screen already adds and orders players; arrows, ＋ and ✕ appear
in the game too, after **Gerir jogadores**. Nobody is marked "(sem telemóvel)", since there is only one phone. Player ids are never
reused after a removal.

A game saved by the current version (`yams.offline`) must still open after the update: it is converted, with
its one undoable move, instead of being discarded.

## Constraints

- `AGENTS.md` applies: rules in `core`, pure and total, test-first; server state per game in one
  `AtomicCell`; no Portuguese in the backend; every text in Portuguese and English.
- Games live in memory. Deploying restarts the server and ends games in progress, so no server-side
  migration is needed.
- No new dependency is expected.

## Testing

- **core**, with properties: with no corrections, reordering or late players, turns are the old rotation;
  any mix of moves, corrections, rewinds, reorders, additions and removals can always be played to the end; only
  players who owe can score outside their turn; rewinding to move n gives the sheets and turn from before
  it; reordering never changes sheets or the current player.
- **core**, by example: every rule above, including the Ana case, a late player, an extra Yams deleted, a
  finished game corrected, reopened and rewound, removing the player whose turn it is, removing the only
  player with empty boxes, and rewinding to a turn of a removed player.
- **server**: each route through `Edge`, every new code, and two phones correcting the same box,
  entering the same roll, or moving players, at once.
- **frontend**: each screen change, stale sheets closing, the ranking refetched after a correction, a saved
  offline game from the current version, and the wake lock asked for again on return and absent support.
- **By hand**: a full game in the browser with two windows and one player without a phone; the screen
  staying on, on a real iPhone and a real Android on the hosted address.

## Left to the builder

Names of types, how `core` stores the history, file splits, exact wording and styling within the existing
theme, and how the shared TypeScript types for moves are shaped.
