# Manage players: design

Approved on 2026-12-30. Changes the names row of the game in progress described in
`2026-12-29-table-fixes-design.md`; everything else there still holds.

## Intent

While playing, the names at the top of the score sheet show only names. The controls that move, add and
remove players appear after pressing **Gerir jogadores** and go away with **Concluído**. They clutter the
sheet and are easy to press by accident (our reading of the request).

## Goals

- **Playing:** each column is headed by the player's name alone, which is not a button. There are no
  arrows, no ✕ and no ＋ column. "falta 1" / "faltam 2" stays under the name of a player who owes boxes: it
  explains why that player has boxes to fill.
- **Managing:** ← → and ✕ under the names, the ＋ column, and tapping a name to pick a place, all as before
  and with the same rules for who can be moved or removed.
- **Scores are locked while managing:** boxes are plain text, and Anular and Yams extra are disabled.
- **The button** sits on the last-move line, on the right, and changes between "Gerir jogadores" and
  "Concluído" (English: "Manage players" and "Done"). Every player has it, online and in the game on one
  phone.
- **It belongs to one phone.** The others keep playing, and their changes still appear here live, without
  leaving the mode. Reloading or leaving the screen goes back to playing.

## Non-goals

- The waiting room and the setup of a game on one phone keep their arrows and ✕.
- No change to the server, the API or the offline rules.

## Constraints

Phone width 375px, touch targets of at least 44px high, Portuguese and English, no new dependency.

## Approaches

1. **Controls appear on the score sheet (chosen).** What was asked for; the seating and the scores stay in
   view while arranging.
2. **A separate screen or sheet with the list of players.** Bigger buttons, but it hides the score sheet
   and is not what was described.

## Left to the builder

Exact styling, and how the code is split.
